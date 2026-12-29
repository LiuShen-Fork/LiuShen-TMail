// Cap（tiagozip/cap）自建人机验证的前端接入。
// 资源地址优先使用管理后台配置；留空时回退到 jsDelivr 上的官方发行版。
export const CAP_DEFAULTS = {
  widgetUrl: 'https://cdn.jsdelivr.net/npm/cap-widget@0.1.71',
  wasmUrl: 'https://cdn.jsdelivr.net/npm/@cap.js/wasm@0.0.8/browser/cap_wasm_bg.wasm',
  hashwxUrl: 'https://cdn.jsdelivr.net/npm/@cap.js/wasm@0.0.8/browser/hashwx.wasm'
}

const WIDGET_SRC_ATTR = 'data-cap-widget-src'
const WIDGET_WASM_SRC_ATTR = 'data-cap-wasm-src'
const WIDGET_HASHWX_SRC_ATTR = 'data-cap-hashwx-src'

let loadPromise = null

function trim(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function withQuery(url, query) {
  return url + (url.includes('?') ? '&' : '?') + query
}

function waitForWidget(timeout) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now()
    const check = () => {
      if (typeof window.Cap === 'function' && window.customElements.get('cap-widget')) {
        resolve(window.Cap)
        return
      }
      if (Date.now() - startedAt > timeout) {
        reject(new Error('Cap widget is unavailable after loading'))
        return
      }
      setTimeout(check, 80)
    }
    check()
  })
}

/**
 * 按后台配置写入求解器地址，并按需加载 widget 脚本。
 * @param {object} options
 * @param {string} options.widgetUrl  widget 脚本地址（可为空，默认 jsDelivr）
 * @param {string} options.wasmUrl    WASM 求解器地址（可为空）
 * @param {string} options.hashwxUrl  HashWX 求解器地址（可为空）
 * @param {boolean} options.force     强制重新加载脚本（用于故障恢复）
 */
export function loadCapWidget(options = {}) {
  const src = trim(options.widgetUrl) || CAP_DEFAULTS.widgetUrl
  const wasmUrl = trim(options.wasmUrl) || CAP_DEFAULTS.wasmUrl
  const hashwxUrl = trim(options.hashwxUrl) || CAP_DEFAULTS.hashwxUrl

  // widget 在加载时读取这些全局变量，必须在脚本执行前写入。
  window.CAP_CUSTOM_WASM_URL = wasmUrl
  window.CAP_CUSTOM_HASHWX_URL = hashwxUrl

  if (loadPromise) return loadPromise

  const loaded = document.querySelector(`script[${WIDGET_SRC_ATTR}]`)
  const sameSource = loaded?.getAttribute(WIDGET_SRC_ATTR) === src
  const sameSolvers = loaded?.getAttribute(WIDGET_WASM_SRC_ATTR) === wasmUrl
    && loaded?.getAttribute(WIDGET_HASHWX_SRC_ATTR) === hashwxUrl

  if (!options.force && sameSource && sameSolvers) {
    loadPromise = waitForWidget(5000).finally(() => {
      loadPromise = null
    })
    return loadPromise
  }

  loadPromise = new Promise((resolve, reject) => {
    document.querySelectorAll(`script[${WIDGET_SRC_ATTR}]`).forEach(script => script.remove())

    const script = document.createElement('script')
    const timeout = setTimeout(() => {
      script.remove()
      reject(new Error('Cap widget script timed out'))
    }, 15000)

    script.src = withQuery(src, `retry=${Date.now()}`)
    script.async = true
    script.setAttribute(WIDGET_SRC_ATTR, src)
    script.setAttribute(WIDGET_WASM_SRC_ATTR, wasmUrl)
    script.setAttribute(WIDGET_HASHWX_SRC_ATTR, hashwxUrl)
    script.onload = () => {
      clearTimeout(timeout)
      waitForWidget(5000).then(resolve, error => {
        script.remove()
        reject(error)
      })
    }
    script.onerror = () => {
      clearTimeout(timeout)
      script.remove()
      reject(new Error('Cap widget script failed to load'))
    }
    document.head.appendChild(script)
  }).finally(() => {
    loadPromise = null
  })

  return loadPromise
}

/**
 * 把 <cap-widget> 挂到容器中，并把求解结果写回调用方。
 * @returns {HTMLElement|null} 挂载后的 cap-widget，失败返回 null
 */
export function mountCapWidget(container, options = {}) {
  const endpoint = trim(options.endpoint)
  if (!container || !endpoint) return null
  if (!window.customElements.get('cap-widget')) return null

  const widget = document.createElement('cap-widget')
  widget.setAttribute('data-cap-api-endpoint', endpoint.endsWith('/') ? endpoint : `${endpoint}/`)
  widget.setAttribute('data-cap-theme', options.theme === 'dark' ? 'dark' : 'light')
  if (options.lang) widget.setAttribute('data-cap-lang', options.lang)

  widget.addEventListener('solve', event => {
    options.onSolve?.(event?.detail?.token || '')
  })
  widget.addEventListener('error', event => {
    options.onError?.(event?.detail || {})
  })
  widget.addEventListener('reset', () => {
    options.onReset?.()
  })

  container.replaceChildren(widget)
  return widget
}

export function resetCapWidget(widget) {
  try {
    widget?.reset?.()
  } catch (error) {
    console.warn('Cap widget reset failed', error)
  }
}
