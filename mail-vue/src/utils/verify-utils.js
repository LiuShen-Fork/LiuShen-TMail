export function isEmail(email) {
    const reg = /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]+@([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/;
    return reg.test(email);
}

export function matchReservedPrefix(email, reservedPrefixes) {
    if (!email || !Array.isArray(reservedPrefixes)) return ''
    const name = String(email).split('@')[0].trim().toLowerCase()
    if (!name) return ''
    for (const raw of reservedPrefixes) {
        const prefix = String(raw || '').trim().toLowerCase().replace(/^@+/, '')
        if (!prefix) continue
        if (prefix.endsWith('*')) {
            const head = prefix.slice(0, -1)
            if (head && name.startsWith(head)) return raw
        } else if (name.startsWith(prefix)) {
            return raw
        }
    }
    return ''
}

export function isDomain(str) {
    return /^(?!:\/\/)([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(str);
}

export function isIpUrl(url) {
    if (!url) return false
    try {
        const { hostname } = new URL(url.startsWith('http') ? url : 'https://' + url)
        if (/^(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)$/.test(hostname)) {
            return true
        }
        return hostname.includes(':')
    } catch {
        return false
    }
}