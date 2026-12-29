const constant = {
	TOKEN_HEADER: 'Authorization',
	JWT_UID: 'user_id:',
	JWT_TOKEN: 'token:',
	TOKEN_EXPIRE: 60 * 60 * 24 * 15,
	// Bump this number to invalidate every existing login token.
	AUTH_GEN: 1,
	SETTING_VERSION: 311,
	ATTACHMENT_PREFIX: 'attachments/',
	DEFAULT_RESERVED_PREFIXES: [
		'admin', 'administrator', 'root', 'superadmin', 'sysadmin', 'system', 'sys',
		'master', 'manager', 'owner', 'official', 'staff', 'service', 'support',
		'security', 'abuse', 'postmaster', 'hostmaster', 'webmaster', 'mailer-daemon',
		'no-reply', 'noreply', 'info', 'contact', 'help', 'api', 'www', 'mail',
		'smtp', 'imap', 'pop', 'dns', 'ftp', 'test', 'demo', 'guest',
		'01', '001', '0001', '02', '03', '04', '05', '06', '07', '08', '09',
		'10086', '10010', '95588', '95533', '400', '800'
	],
	BACKGROUND_PREFIX: 'static/background/',
	ADMIN_ROLE: {
		name: 'admin',
		sendCount: 0,
		sendType: 'count',
		accountCount: 0,
		folderCount: 0
	}
}

export default constant
