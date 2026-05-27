/**
 * pdf.js 字体与 CMap（微信小程序）
 * - 资源放在项目根 static/，编译后可通过 /static/... 读取
 * - 始终 disableFontFace + 禁用系统字体，避免乱码/emoji
 */
const PDFJS_VERSION = '3.11.174'

export const PDF_CMAP_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/cmaps/`
export const PDF_STANDARD_FONT_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/standard_fonts/`

const cmapCache = new Map()
const fontCache = new Map()
let assetsVerified = false

function localCmapPaths(name) {
  const file = `${name}.bcmap`
  return [
    `/static/pdf-cmaps/${file}`,
    `static/pdf-cmaps/${file}`,
    `/subpackage/convert/static/pdf-cmaps/${file}`,
    `subpackage/convert/static/pdf-cmaps/${file}`
  ]
}

function localStandardFontPaths(filename) {
  return [
    `/static/pdf-standard-fonts/${filename}`,
    `static/pdf-standard-fonts/${filename}`,
    `/subpackage/convert/static/pdf-standard-fonts/${filename}`,
    `subpackage/convert/static/pdf-standard-fonts/${filename}`
  ]
}

function readLocalBinary(paths) {
  const fs = uni.getFileSystemManager()
  return new Promise((resolve, reject) => {
    let index = 0
    const tryNext = () => {
      if (index >= paths.length) {
        reject(new Error('本地字体资源不存在'))
        return
      }
      const filePath = paths[index++]
      fs.readFile({
        filePath,
        success: (res) => resolve(res.data),
        fail: () => tryNext()
      })
    }
    tryNext()
  })
}

function requestArrayBuffer(url) {
  return new Promise((resolve, reject) => {
    uni.request({
      url,
      method: 'GET',
      responseType: 'arraybuffer',
      timeout: 60000,
      success: (res) => {
        if (res.statusCode === 200 && res.data) {
          resolve(res.data)
          return
        }
        reject(new Error(`资源下载失败(${res.statusCode})`))
      },
      fail: (err) => {
        reject(new Error((err && err.errMsg) || '资源下载失败'))
      }
    })
  })
}

async function loadCmapBytes(name) {
  if (cmapCache.has(name)) return cmapCache.get(name)

  let buf = null
  let localError = null
  try {
    buf = await readLocalBinary(localCmapPaths(name))
  } catch (e) {
    localError = e
  }

  if (!buf) {
    try {
      buf = await requestArrayBuffer(`${PDF_CMAP_BASE}${name}.bcmap`)
    } catch (cdnError) {
      throw new Error(
        `CMap「${name}」加载失败，请重新编译小程序（${localError?.message || cdnError.message}）`
      )
    }
  }

  const bytes = new Uint8Array(buf)
  cmapCache.set(name, bytes)
  return bytes
}

async function loadStandardFontBytes(filename) {
  if (fontCache.has(filename)) return fontCache.get(filename)

  let buf = null
  try {
    buf = await readLocalBinary(localStandardFontPaths(filename))
  } catch {
    buf = await requestArrayBuffer(`${PDF_STANDARD_FONT_BASE}${filename}`)
  }

  fontCache.set(filename, buf)
  return buf
}

export function clearPdfFontAssetCache() {
  cmapCache.clear()
  fontCache.clear()
  assetsVerified = false
}

const COMMON_CMAPS = [
  'UniGB-UCS2-H',
  'GBK-EUC-H',
  'GB-EUC-H',
  'GBpc-EUC-H',
  'GBT-EUC-H',
  'Adobe-GB1-UCS2',
  'Adobe-GB1-5',
  'UniCNS-UCS2-H',
  'CNS1-V',
  'UCS2-UTF16-H',
  'UCS2-UTF8-H',
  '90ms-RKSJ-H',
  'Add-RKSJ-H'
]

/** 预热常用中文 CMap */
export function preloadCommonPdfCmaps() {
  COMMON_CMAPS.forEach((name) => {
    loadCmapBytes(name).catch(() => {})
  })
}

/** 转换前校验关键 CMap 是否可读（本地 static 未打包时会立刻报错） */
export async function ensurePdfFontAssetsReady() {
  if (assetsVerified) return
  await loadCmapBytes('UniGB-UCS2-H')
  await loadCmapBytes('GBK-EUC-H')
  assetsVerified = true
}

/** 微信小程序：路径绘制 + 内嵌字体，禁止系统字体替换 */
export function getPdfFontDocumentOptions(profile = 'default') {
  if (profile === 'embedded') {
    return {
      disableFontFace: false,
      useSystemFonts: false,
      fontExtraProperties: true,
      useWorkerFetch: false,
      cMapUrl: PDF_CMAP_BASE,
      cMapPacked: true,
      standardFontDataUrl: PDF_STANDARD_FONT_BASE
    }
  }
  if (profile === 'system') {
    return {
      disableFontFace: false,
      useSystemFonts: true,
      fontExtraProperties: true,
      useWorkerFetch: false,
      cMapUrl: PDF_CMAP_BASE,
      cMapPacked: true,
      standardFontDataUrl: PDF_STANDARD_FONT_BASE
    }
  }
  return {
    disableFontFace: true,
    useSystemFonts: false,
    fontExtraProperties: true,
    useWorkerFetch: false,
    cMapUrl: PDF_CMAP_BASE,
    cMapPacked: true,
    standardFontDataUrl: PDF_STANDARD_FONT_BASE
  }
}

export class WeixinCMapReaderFactory {
  constructor() {}

  async fetch({ name }) {
    const cMapData = await loadCmapBytes(name)
    return {
      cMapData,
      compressionType: 1
    }
  }
}

export class WeixinStandardFontDataFactory {
  constructor() {}

  async fetch(filename) {
    return loadStandardFontBytes(filename)
  }
}
