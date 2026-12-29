import BizError from '../error/biz-error';
import settingService from './setting-service';
import { t } from '../i18n/i18n'

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const turnstileService = {

	async verify(c, token) {

		if (!token) {
			throw new BizError(t('emptyBotToken'),400);
		}

		const settingRow = await settingService.query(c)

		const passed = Number(settingRow.botProvider) === 1
			? await this.verifyCap(c, settingRow, token)
			: await this.verifyTurnstile(c, settingRow, token);

		if (!passed) {
			throw new BizError(t('botVerifyFail'),400)
		}
	},

	// Cloudflare Turnstile：表单提交到 siteverify。
	async verifyTurnstile(c, settingRow, token) {

		const res = await fetch(TURNSTILE_VERIFY_URL, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/x-www-form-urlencoded'
			},
			body: new URLSearchParams({
				secret: settingRow.secretKey,
				response: token,
				remoteip: c.req.header('cf-connecting-ip')
			})
		});

		const result = await res.json();
		return !!result.success;
	},

	// 自建 Cap（capd / cap.js）：提交 JSON 到 {endpoint}/siteverify，secret 为站点密钥的 sk- 私钥。
	async verifyCap(c, settingRow, token) {

		const endpoint = String(settingRow.capEndpoint || '').trim();
		const secret = String(settingRow.capSecret || '').trim();

		if (!endpoint || !secret) {
			throw new BizError(t('capNotConfigured'), 400);
		}

		const base = endpoint.endsWith('/') ? endpoint : `${endpoint}/`;

		const res = await fetch(`${base}siteverify`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				secret,
				response: token,
				...(c.req.header('cf-connecting-ip') ? { remoteip: c.req.header('cf-connecting-ip') } : {})
			})
		});

		let result;
		try {
			result = await res.json();
		} catch (error) {
			return false;
		}

		return !!result?.success;
	}
};

export default turnstileService;
