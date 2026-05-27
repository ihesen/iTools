/**
 * 微信小程序 JS 运行环境缺少部分 Web API，pdf.js 等库依赖时需先补齐
 */
function getGlobal() {
  if (typeof globalThis !== 'undefined') return globalThis
  if (typeof global !== 'undefined') return global
  return {}
}

export function ensureUrlSearchParams() {
  if (typeof URLSearchParams !== 'undefined') return

  const globalObj = getGlobal()

  function URLSearchParamsPolyfill(init) {
    this._params = Object.create(null)
    if (typeof init === 'string') {
      let s = init
      if (s.charCodeAt(0) === 63) s = s.slice(1)
      if (s) {
        s.split('&').forEach((pair) => {
          if (!pair) return
          const eq = pair.indexOf('=')
          const rawKey = eq >= 0 ? pair.slice(0, eq) : pair
          const rawVal = eq >= 0 ? pair.slice(eq + 1) : ''
          const key = decodeURIComponent(rawKey.replace(/\+/g, ' '))
          const val = decodeURIComponent(rawVal.replace(/\+/g, ' '))
          this.append(key, val)
        })
      }
    } else if (Array.isArray(init)) {
      init.forEach((item) => {
        if (item && item.length >= 2) this.append(item[0], item[1])
      })
    } else if (init && typeof init === 'object') {
      Object.keys(init).forEach((k) => this.append(k, init[k]))
    }
  }

  URLSearchParamsPolyfill.prototype.append = function (name, value) {
    const key = String(name)
    if (!this._params[key]) this._params[key] = []
    this._params[key].push(String(value))
  }

  URLSearchParamsPolyfill.prototype.delete = function (name) {
    delete this._params[String(name)]
  }

  URLSearchParamsPolyfill.prototype.get = function (name) {
    const vals = this._params[String(name)]
    return vals && vals.length ? vals[0] : null
  }

  URLSearchParamsPolyfill.prototype.getAll = function (name) {
    const vals = this._params[String(name)]
    return vals ? vals.slice() : []
  }

  URLSearchParamsPolyfill.prototype.has = function (name) {
    return Object.prototype.hasOwnProperty.call(this._params, String(name))
  }

  URLSearchParamsPolyfill.prototype.set = function (name, value) {
    this._params[String(name)] = [String(value)]
  }

  URLSearchParamsPolyfill.prototype.forEach = function (callback, thisArg) {
    const self = this
    Object.keys(self._params).forEach((key) => {
      self._params[key].forEach((val) => {
        callback.call(thisArg, val, key, self)
      })
    })
  }

  URLSearchParamsPolyfill.prototype.toString = function () {
    const parts = []
    Object.keys(this._params).forEach((key) => {
      this._params[key].forEach((val) => {
        parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(val)}`)
      })
    })
    return parts.join('&')
  }

  globalObj.URLSearchParams = URLSearchParamsPolyfill
}

function normalizePath(path) {
  const parts = path.split('/')
  const stack = []
  parts.forEach((part) => {
    if (!part || part === '.') return
    if (part === '..') stack.pop()
    else stack.push(part)
  })
  return '/' + stack.join('/')
}

function parseHref(href) {
  const full = String(href)
  const hashIdx = full.indexOf('#')
  const hash = hashIdx >= 0 ? full.slice(hashIdx) : ''
  const withoutHash = hashIdx >= 0 ? full.slice(0, hashIdx) : full
  const searchIdx = withoutHash.indexOf('?')
  const search = searchIdx >= 0 ? withoutHash.slice(searchIdx) : ''
  const beforeSearch = searchIdx >= 0 ? withoutHash.slice(0, searchIdx) : withoutHash

  const protocolMatch = /^([a-zA-Z][a-zA-Z\d+\-.]*:)/.exec(beforeSearch)
  const protocol = protocolMatch ? protocolMatch[1] : ''
  let rest = protocol ? beforeSearch.slice(protocol.length) : beforeSearch

  let host = ''
  let pathname = rest || '/'
  if (rest.startsWith('//')) {
    const slash = rest.indexOf('/', 2)
    if (slash === -1) {
      host = rest.slice(2)
      pathname = '/'
    } else {
      host = rest.slice(2, slash)
      pathname = rest.slice(slash) || '/'
    }
  } else if (!protocol && !rest.startsWith('/')) {
    pathname = '/' + rest
  }

  const colon = host.indexOf(':')
  const hostname = colon >= 0 ? host.slice(0, colon) : host
  const port = colon >= 0 ? host.slice(colon + 1) : ''
  const origin =
    protocol && host ? `${protocol}//${host}` : protocol || 'null'

  return {
    href: full,
    protocol,
    host,
    hostname,
    port,
    pathname: pathname || '/',
    search,
    hash,
    origin
  }
}

function resolveHref(base, relative) {
  const rel = String(relative)
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(rel)) return rel
  const baseParsed = parseHref(base)
  if (rel.startsWith('//')) return `${baseParsed.protocol}${rel}`
  if (rel.startsWith('/')) return `${baseParsed.origin}${rel}`
  if (rel.startsWith('?')) return `${baseParsed.origin}${baseParsed.pathname}${rel}`
  if (rel.startsWith('#')) {
    const baseNoHash = baseParsed.href.split('#')[0]
    return `${baseNoHash}${rel}`
  }
  const dir = baseParsed.pathname.replace(/[^/]*$/, '')
  return `${baseParsed.origin}${normalizePath(`${dir}${rel}`)}`
}

/** iOS 微信小程序无 URL，pdf.js 解析链接时需要 */
export function ensureURL() {
  if (typeof URL !== 'undefined') return

  ensureUrlSearchParams()
  const globalObj = getGlobal()
  const URLSearchParamsCtor = globalObj.URLSearchParams

  function URLPolyfill(url, base) {
    const href = base !== undefined ? resolveHref(String(base), String(url)) : String(url)
    const parsed = parseHref(href)
    this.href = parsed.href
    this.protocol = parsed.protocol
    this.username = ''
    this.password = ''
    this.host = parsed.host
    this.hostname = parsed.hostname
    this.port = parsed.port
    this.pathname = parsed.pathname
    this.search = parsed.search
    this.hash = parsed.hash
    this.origin = parsed.origin
    this.searchParams = new URLSearchParamsCtor(
      parsed.search ? parsed.search.slice(1) : ''
    )
  }

  URLPolyfill.prototype.toString = function toString() {
    return this.href
  }
  URLPolyfill.prototype.toJSON = function toJSON() {
    return this.href
  }

  globalObj.URL = URLPolyfill
}

/** pdf.js Worker 同源判断会读 window.location */
export function ensureLocation() {
  const globalObj = getGlobal()
  const win = globalObj.window || (globalObj.window = {})
  if (win.location && win.location.href) return
  const href = 'https://servicewechat.com/'
  win.location = {
    href,
    origin: 'https://servicewechat.com',
    protocol: 'https:',
    host: 'servicewechat.com',
    hostname: 'servicewechat.com',
    pathname: '/',
    search: '',
    hash: ''
  }
}

/** pdf.js 内嵌 core-js 初始化 DOMException 补丁时需要 */
export function ensureDOMException() {
  if (typeof DOMException !== 'undefined') return

  const globalObj = getGlobal()

  function DOMExceptionPolyfill(message, name) {
    const err = new Error(message === undefined ? '' : String(message))
    err.name = name === undefined ? 'Error' : String(name)
    Object.setPrototypeOf(err, DOMExceptionPolyfill.prototype)
    return err
  }

  DOMExceptionPolyfill.prototype = Object.create(Error.prototype, {
    constructor: { value: DOMExceptionPolyfill, writable: true, configurable: true }
  })

  globalObj.DOMException = DOMExceptionPolyfill
}

/** pdf.js 渲染用 rAF 分帧；小程序里原生 rAF 常缺失或不触发，统一用 setTimeout */
export function ensureRequestAnimationFrame() {
  const globalObj = getGlobal()
  const win = globalObj.window || globalObj
  win.requestAnimationFrame = function (cb) {
    return setTimeout(() => cb(Date.now()), 16)
  }
  win.cancelAnimationFrame = function (id) {
    clearTimeout(id)
  }
}

/**
 * LoopbackPort.postMessage 依赖 structuredClone。
 * 不可用 JSON 克隆（会破坏 Uint8Array），否则 getPage/render 会一直卡住。
 */
function cloneForWorkerMessage(value, seen) {
  if (value === null || typeof value !== 'object') return value
  if (!seen) seen = new WeakMap()
  if (seen.has(value)) return seen.get(value)

  if (value instanceof ArrayBuffer) {
    const copy = value.slice(0)
    seen.set(value, copy)
    return copy
  }

  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(value.byteLength)
    bytes.set(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))
    const Ctor = value.constructor
    const copy = new Ctor(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    seen.set(value, copy)
    return copy
  }

  if (Array.isArray(value)) {
    const copy = []
    seen.set(value, copy)
    for (let i = 0; i < value.length; i++) copy[i] = cloneForWorkerMessage(value[i], seen)
    return copy
  }

  if (value instanceof Date) return new Date(value.getTime())

  if (value instanceof Map) {
    const copy = new Map()
    seen.set(value, copy)
    value.forEach((v, k) => copy.set(k, cloneForWorkerMessage(v, seen)))
    return copy
  }

  if (value instanceof Set) {
    const copy = new Set()
    seen.set(value, copy)
    value.forEach((v) => copy.add(cloneForWorkerMessage(v, seen)))
    return copy
  }

  const copy = {}
  seen.set(value, copy)
  Object.keys(value).forEach((key) => {
    copy[key] = cloneForWorkerMessage(value[key], seen)
  })
  return copy
}

export function ensureStructuredClone() {
  const globalObj = getGlobal()
  globalObj.structuredClone = function structuredClonePolyfill(value, _transfer) {
    try {
      return cloneForWorkerMessage(value, null)
    } catch (err) {
      console.error('[pdf] structuredClone failed', err)
      throw err
    }
  }
}

/** pdf.js 偶发走 DOMCanvasFactory / DOM 滤镜时的兜底 */
/**
 * pdf.js GetOperatorList 走 MessageHandler.sendWithStream，依赖 ReadableStream。
 * 小程序常无此 API 或实现残缺，会导致「解析第 X 页」一直卡住。
 */
function ReadableStreamDefaultReaderPolyfill(stream) {
  this._stream = stream
}

ReadableStreamDefaultReaderPolyfill.prototype.read = function read() {
  const stream = this._stream
  return stream._startPromise.then(() => {
    if (stream._state === 'errored') {
      return Promise.reject(stream._error)
    }
    if (stream._queue.length > 0) {
      return Promise.resolve(stream._queue.shift())
    }
    if (stream._state === 'closed') {
      return Promise.resolve({ value: undefined, done: true })
    }
    return new Promise((resolve, reject) => {
      stream._pendingRead = { resolve, reject }
      stream._callPull()
    })
  })
}

ReadableStreamDefaultReaderPolyfill.prototype.cancel = function cancel(reason) {
  const stream = this._stream
  const src = stream._underlyingSource
  if (typeof src.cancel === 'function') {
    return Promise.resolve(src.cancel(reason))
  }
  stream._state = 'closed'
  return Promise.resolve()
}

ReadableStreamDefaultReaderPolyfill.prototype.releaseLock = function releaseLock() {}

function ReadableStreamPolyfill(underlyingSource, _strategy) {
  this._underlyingSource = underlyingSource || {}
  this._queue = []
  this._state = 'readable'
  this._error = null
  this._pendingRead = null
  this._pulling = false
  this._started = false

  const stream = this
  this._controller = {
    _desiredSize: 1,
    get desiredSize() {
      return stream._state === 'readable' ? stream._controller._desiredSize : null
    },
    enqueue(chunk) {
      if (stream._state !== 'readable') return
      const item = { value: chunk, done: false }
      if (stream._pendingRead) {
        const { resolve } = stream._pendingRead
        stream._pendingRead = null
        resolve(item)
      } else {
        stream._queue.push(item)
      }
    },
    close() {
      if (stream._state !== 'readable') return
      stream._state = 'closed'
      const item = { value: undefined, done: true }
      if (stream._pendingRead) {
        const { resolve } = stream._pendingRead
        stream._pendingRead = null
        resolve(item)
      } else {
        stream._queue.push(item)
      }
    },
    error(err) {
      if (stream._state !== 'readable') return
      stream._state = 'errored'
      stream._error = err
      if (stream._pendingRead) {
        const { reject } = stream._pendingRead
        stream._pendingRead = null
        reject(err)
      }
    }
  }

  let startResult
  try {
    if (typeof this._underlyingSource.start === 'function') {
      startResult = this._underlyingSource.start(this._controller)
    }
  } catch (err) {
    this._controller.error(err)
    startResult = Promise.reject(err)
  }
  this._startPromise = Promise.resolve(startResult).then(() => {
    this._started = true
  })
}

ReadableStreamPolyfill.prototype._callPull = function _callPull() {
  const src = this._underlyingSource
  if (typeof src.pull !== 'function' || this._pulling || this._state !== 'readable') return
  this._pulling = true
  const stream = this
  Promise.resolve(src.pull(stream._controller))
    .then(() => {
      stream._pulling = false
    })
    .catch((err) => {
      stream._pulling = false
      stream._controller.error(err)
    })
}

ReadableStreamPolyfill.prototype.getReader = function getReader() {
  return new ReadableStreamDefaultReaderPolyfill(this)
}

export function ensureReadableStream() {
  const globalObj = getGlobal()
  globalObj.ReadableStream = ReadableStreamPolyfill
}

export function ensureDocument() {
  const globalObj = getGlobal()
  if (globalObj.document && typeof globalObj.document.createElement === 'function') return

  function createCanvasElement() {
    if (typeof wx !== 'undefined' && wx.createOffscreenCanvas) {
      return wx.createOffscreenCanvas({ type: '2d', width: 1, height: 1 })
    }
    return { width: 1, height: 1, getContext: () => null }
  }

  globalObj.document = {
    createElement(tag) {
      if (tag === 'canvas') return createCanvasElement()
      return {
        style: {},
        setAttribute() {},
        appendChild() {},
        remove() {}
      }
    },
    createElementNS(_ns, tag) {
      return this.createElement(tag)
    },
    head: { appendChild() {} },
    body: { appendChild() {} },
    documentElement: { style: {} }
  }
}

export function ensureMiniProgramPolyfills() {
  ensureUrlSearchParams()
  ensureURL()
  ensureLocation()
  ensureDOMException()
  ensureDocument()
  ensureReadableStream()
  ensureStructuredClone()
  ensureRequestAnimationFrame()
}

ensureMiniProgramPolyfills()
