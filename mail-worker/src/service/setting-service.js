import KvConst from '../const/kv-const';
import setting from '../entity/setting';
import orm from '../entity/orm';
import {settingConst, verifyRecordType} from '../const/entity-const';
import fileUtils from '../utils/file-utils';
import r2Service from './r2-service';
import constant from '../const/constant';
import BizError from '../error/biz-error';
import {t} from '../i18n/i18n'
import verifyRecordService from './verify-record-service';
import userContext from '../security/user-context';
import domainUtils from '../utils/domain-uitls';
import userService from './user-service';
import { dbInit } from '../init/init';

const settingService = {

	async refresh(c) {
		const [settingRow, cached] = await Promise.all([
			orm(c).select().from(setting).get(),
			c.env.kv.get(KvConst.SETTING, { type: 'json' })
		]);
		settingRow.resendTokens = JSON.parse(settingRow.resendTokens);
		settingRow.r2Domain = '';
		settingRow.version = constant.SETTING_VERSION;
		settingRow.admin = cached?.admin;
		await this.syncAdmin(c, settingRow);
		await c.env.kv.put(KvConst.SETTING, JSON.stringify(settingRow));
		return this.load(c, settingRow);
	},

	async query(c) {

		const current = c.get?.('setting');
		if (current?.version === constant.SETTING_VERSION && this.adminCacheMatches(c.env, current)) {
			return current;
		}

		const setting = await c.env.kv.get(KvConst.SETTING, { type: 'json' });

		if (setting?.version !== constant.SETTING_VERSION) {
			await dbInit.init(c);
			return this.refresh(c);
		}

		if (await this.syncAdmin(c, setting)) {
			await c.env.kv.put(KvConst.SETTING, JSON.stringify(setting));
		}

		return this.load(c, setting);
	},

	async syncAdmin(c, setting) {
		if (this.adminCacheMatches(c.env, setting)) return false;
		setting.admin = c.env.admin && c.env.password ? await userService.initAdmin(c) : undefined;
		return true;
	},

	adminCacheMatches(env, cached) {
		if (cached?.admin) return cached.admin === env.admin;
		return !env.admin || !env.password;
	},

	load(c, setting) {
		let domainList = c.env.domain;

		if (typeof domainList === 'string') {
			try {
				domainList = JSON.parse(domainList)
			} catch (error) {
				throw new BizError(t('notJsonDomain'));
			}
		}

		if (!c.env.domain) {
			throw new BizError(t('noDomainVariable'));
		}

		domainList = domainList.map(item => '@' + item);
		setting.domainList = domainList;

		let projectLink = c.env.project_link;
		if (typeof projectLink === 'string' && projectLink === 'false') {
			projectLink = false
		} else if (projectLink === false) {
			projectLink = false
		} else {
			projectLink = true
		}

		setting.projectLink = projectLink;
		setting.loginVerify ??= settingConst.loginVerify.CLOSE;
		setting.loginVerifyCount ??= 1;

		setting.emailPrefixFilter = setting.emailPrefixFilter.split(",").filter(Boolean);
		setting.reservedPrefixes = String(setting.reservedPrefixes || '')
			.split(',')
			.map(item => item.trim().toLowerCase().replace(/^@+/, ''))
			.filter(Boolean);
		setting.autoRefresh = Number(setting.autoRefresh) === 1 ? 1 : 2; // 1 关闭，2 开启
		setting.botProvider = Number(setting.botProvider) === 1 ? 1 : 0; // 0 Turnstile，1 Cap

		const envCasdoorSwitch = c.env.casdoor_switch;
		let casdoorEnabled;
		if (envCasdoorSwitch !== undefined && envCasdoorSwitch !== null && envCasdoorSwitch !== '') {
			casdoorEnabled = envCasdoorSwitch === true || String(envCasdoorSwitch).toLowerCase() === 'true';
		} else {
			casdoorEnabled = Number(setting.casdoorSwitch) === 0;
		}
		setting.casdoorEndpoint = c.env.casdoor_endpoint || setting.casdoorEndpoint || '';
		setting.casdoorClientId = c.env.casdoor_client_id || setting.casdoorClientId || '';
		setting.casdoorClientSecret = c.env.casdoor_client_secret || setting.casdoorClientSecret || '';
		setting.casdoorCallbackUrl = c.env.casdoor_callback_url || setting.casdoorCallbackUrl || '';
		setting.casdoorSwitch = casdoorEnabled;

		c.set?.('setting', setting);
		return setting;
	},

	async get(c) {

		const [settingRow, recordList] = await Promise.all([
			await this.query(c),
			verifyRecordService.selectListByIP(c)
		]);

		settingRow.secretKey = settingRow.secretKey ? `${settingRow.secretKey.slice(0, 6)}******` : null;
		settingRow.capSecret = settingRow.capSecret ? `${settingRow.capSecret.slice(0, 6)}******` : null;

		Object.keys(settingRow.resendTokens).forEach(key => {
			settingRow.resendTokens[key] = `${settingRow.resendTokens[key].slice(0, 12)}******`;
		});

		settingRow.s3AccessKey = settingRow.s3AccessKey ? `${settingRow.s3AccessKey.slice(0, 12)}******` : null;
		settingRow.s3SecretKey = settingRow.s3SecretKey ? `${settingRow.s3SecretKey.slice(0, 12)}******` : null;
		settingRow.tgBotToken = settingRow.tgBotToken ? `${settingRow.tgBotToken.slice(0, 20)}******` : null;
		settingRow.hasR2 = !!c.env.r2
		settingRow.hasCfEmail = !!c.env.email

		let regVerifyOpen = false
		let addVerifyOpen = false
		let loginVerifyOpen = false

		recordList.forEach(row => {
			if (row.type === verifyRecordType.REG) {
				regVerifyOpen = row.count >= settingRow.regVerifyCount
			}
			if (row.type === verifyRecordType.ADD) {
				addVerifyOpen = row.count >= settingRow.addVerifyCount
			}
			if (row.type === verifyRecordType.LOGIN) {
				loginVerifyOpen = row.count >= settingRow.loginVerifyCount
			}
		})

		settingRow.regVerifyOpen = regVerifyOpen
		settingRow.addVerifyOpen = addVerifyOpen
		settingRow.loginVerifyOpen = loginVerifyOpen

		settingRow.storageType = await r2Service.storageType(c);
		settingRow.defaultReservedPrefixes = constant.DEFAULT_RESERVED_PREFIXES;

		return settingRow;
	},

	async set(c, params) {
		const days = params.trashCleanDays;
		if (days !== undefined && (!Number.isSafeInteger(days) || days < 0 || days > 3650)) {
			throw new BizError(t('invalidTrashCleanDays'));
		}
		const settingData = await this.query(c);
		let resendTokens = { ...settingData.resendTokens, ...params.resendTokens };
		Object.keys(resendTokens).forEach(domain => {
			if (!resendTokens[domain]) delete resendTokens[domain];
		});

		if (Array.isArray(params.emailPrefixFilter)) {
			params.emailPrefixFilter = params.emailPrefixFilter + '';
		}

		if (Array.isArray(params.aiCodeFilter)) {
			params.aiCodeFilter = params.aiCodeFilter + '';
		}

		if (params.reservedPrefixes !== undefined) {
			const list = Array.isArray(params.reservedPrefixes)
				? params.reservedPrefixes
				: String(params.reservedPrefixes || '').split(',');
			params.reservedPrefixes = Array.from(new Set(
				list.map(item => String(item || '').trim().toLowerCase().replace(/^@+/, '')).filter(Boolean)
			)).join(',');
		}

		if (typeof params.casdoorSwitch === 'boolean') {
			params.casdoorSwitch = params.casdoorSwitch ? 0 : 1;
		}
		if (typeof params.casdoorEndpoint === 'string') {
			params.casdoorEndpoint = params.casdoorEndpoint.trim().replace(/\/+$/, '');
		}
		if (typeof params.casdoorCallbackUrl === 'string') {
			params.casdoorCallbackUrl = params.casdoorCallbackUrl.trim();
		}
		if (typeof params.casdoorClientId === 'string') {
			params.casdoorClientId = params.casdoorClientId.trim();
		}
		if (typeof params.casdoorClientSecret === 'string') {
			params.casdoorClientSecret = params.casdoorClientSecret.trim();
		}

		if (params.botProvider !== undefined) {
			params.botProvider = Number(params.botProvider) === 1 ? 1 : 0;
		}
		if (typeof params.capEndpoint === 'string') {
			let endpoint = params.capEndpoint.trim();
			if (endpoint) {
				if (!/^https?:\/\//i.test(endpoint)) {
					if (/^[a-z][a-z0-9+.-]*:\/\//i.test(endpoint) || endpoint.startsWith('/')) {
						throw new BizError(t('capEndpointInvalid'));
					}
					endpoint = `https://${endpoint}`;
				}
				try {
					const parsed = new URL(endpoint);
					if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
						throw new Error('protocol');
					}
				} catch (error) {
					throw new BizError(t('capEndpointInvalid'));
				}
				if (!endpoint.endsWith('/')) endpoint += '/';
			}
			params.capEndpoint = endpoint;
		}
		if (typeof params.capSecret === 'string') {
			const capSecret = params.capSecret.trim();
			if (!capSecret || capSecret.includes('******')) {
				delete params.capSecret;
			} else {
				params.capSecret = capSecret;
			}
		}
		for (const key of ['capWidgetUrl', 'capWasmUrl', 'capHashwxUrl']) {
			if (typeof params[key] !== 'string') continue;
			const value = params[key].trim();
			if (value && !/^https?:\/\//i.test(value) && !/^\/(?!\/)/.test(value)) {
				throw new BizError(t('capUrlInvalid'));
			}
			params[key] = value;
		}

		if (params.webhookUrl !== undefined) {
			params.webhookUrl = domainUtils.toOssDomain(params.webhookUrl) || '';
		}

		params.resendTokens = JSON.stringify(resendTokens);

		if (params.autoRefresh !== undefined) {
			params.autoRefresh = Number(params.autoRefresh) === 1 ? 1 : 2;
		}

		if (params.loginVerifyCount !== undefined && (!Number.isSafeInteger(params.loginVerifyCount) || params.loginVerifyCount < 1)) {
			params.loginVerifyCount = 1;
		}

		await orm(c).update(setting).set({ ...params }).returning().get();
		await this.refresh(c);
	},

	async deleteBackground(c) {

		const { background } = await this.query(c);
		if (!background) return

		if (background.startsWith('http')) {
			await orm(c).update(setting).set({ background: '' }).run();
			await this.refresh(c)
			return;
		}

		if (background) {
			await r2Service.delete(c,background)
			await orm(c).update(setting).set({ background: '' }).run();
			await this.refresh(c)
		}
	},

	async setBackground(c, params) {

		let { background } = params

		await this.deleteBackground(c);

		if (background && !background.startsWith('http')) {

			const file = fileUtils.base64ToFile(background)

			const arrayBuffer = await file.arrayBuffer();
			background = constant.BACKGROUND_PREFIX + await fileUtils.getBuffHash(arrayBuffer) + fileUtils.getExtFileName(file.name);


			await r2Service.putObj(c, background, arrayBuffer, {
				contentType: file.type,
				cacheControl: `public, max-age=31536000, immutable`,
				contentDisposition: `inline; filename="${file.name}"`
			});

		}

		await orm(c).update(setting).set({ background }).run();
		await this.refresh(c);
		return background;
	},


	async setBlacklist(c, params) {
		const { blackSubject, blackContent, blackFrom  } = params
		await orm(c).update(setting).set({ blackSubject, blackContent, blackFrom }).run();
		await this.refresh(c);
		return this.get(c);
	},

	async websiteConfig(c) {

		const settingRow = await this.get(c);
		const token = await userContext.getToken(c);

		return {
			register: settingRow.register,
			title: settingRow.title,
			manyEmail: settingRow.manyEmail,
			addEmail: settingRow.addEmail,
			autoRefresh: settingRow.autoRefresh,
			trashCleanDays: settingRow.trashCleanDays,
			addEmailVerify: settingRow.addEmailVerify,
			registerVerify: settingRow.registerVerify,
			loginVerify: settingRow.loginVerify,
			send: settingRow.send,
			r2Domain: settingRow.r2Domain,
			siteKey: settingRow.siteKey,
			botProvider: settingRow.botProvider,
			capEndpoint: settingRow.capEndpoint,
			capWidgetUrl: settingRow.capWidgetUrl,
			capWasmUrl: settingRow.capWasmUrl,
			capHashwxUrl: settingRow.capHashwxUrl,
			background: settingRow.background,
			loginOpacity: settingRow.loginOpacity,
			domainList: settingRow.loginDomain === 1 && !token ? [] : settingRow.domainList,
			regKey: settingRow.regKey,
			regVerifyOpen: settingRow.regVerifyOpen,
			addVerifyOpen: settingRow.addVerifyOpen,
			loginVerifyOpen: settingRow.loginVerifyOpen,
			noticeTitle: settingRow.noticeTitle,
			noticeContent: settingRow.noticeContent,
			noticeType: settingRow.noticeType,
			noticeDuration: settingRow.noticeDuration,
			noticePosition: settingRow.noticePosition,
			noticeWidth: settingRow.noticeWidth,
			noticeOffset: settingRow.noticeOffset,
			notice: settingRow.notice,
			loginDomain: settingRow.loginDomain,
			linuxdoClientId: settingRow.linuxdoClientId,
			linuxdoSwitch: settingRow.linuxdoSwitch,
			githubClientId: settingRow.githubClientId,
			githubSwitch: settingRow.githubSwitch,
			googleClientId: settingRow.googleClientId,
			googleSwitch: settingRow.googleSwitch,
			casdoorEndpoint: settingRow.casdoorEndpoint,
			casdoorClientId: settingRow.casdoorClientId,
			casdoorCallbackUrl: settingRow.casdoorCallbackUrl,
			casdoorSwitch: settingRow.casdoorSwitch,
			reservedPrefixes: settingRow.reservedPrefixes,
			minEmailPrefix: settingRow.minEmailPrefix,
			projectLink: settingRow.projectLink
		};
	},

};

export default settingService;
