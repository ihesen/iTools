import { loadPdfjs } from './pdfLoader.js'
import { LIMITS } from '@/config/formatConstants.js'
import {
  WeixinCMapReaderFactory,
  WeixinStandardFontDataFactory,
  ensurePdfFontAssetsReady,
  getPdfFontDocumentOptions,
  preloadCommonPdfCmaps
} from './pdfFontConfig.js'

/** pdf.js AnnotationMode: 0=DISABLE 1=ENABLE(含公章) 2=FORMS 3=STORAGE */
const ANN = { DISABLE: 0, ENABLE: 1, FORMS: 2, STORAGE: 3 }

const PAGE_GET_TIMEOUT_MS = 12000
const PAGE_RENDER_TIMEOUT_MS = 18000
const STRATEGY_TIMEOUT_MS = 22000
const STAMP_OVERLAY_TIMEOUT_MS = 18000
const PAGE_TOTAL_BUDGET_MS = 48000
const DOC_LOAD_TIMEOUT_MS = 60000
const OC_CONFIG_TIMEOUT_MS = 4000
const CANVAS_SAMPLE_MAX = 48
const MAX_CANVAS_SIDE = LIMITS.PDF_MAX_CANVAS_SIDE || 3072
const MAX_CANVAS_HEIGHT = LIMITS.PDF_MAX_CANVAS_HEIGHT || 4096
const PORTRAIT_MIN_WIDTH = LIMITS.PDF_PORTRAIT_MIN_WIDTH || 1080
const MAX_CANVAS_PIXELS = LIMITS.PDF_MAX_CANVAS_PIXELS || 4194304
const HD_CANVAS_SIDE = LIMITS.PDF_HD_CANVAS_SIDE || 4096
const HD_CANVAS_HEIGHT = LIMITS.PDF_HD_CANVAS_HEIGHT || 4096
const HD_PORTRAIT_MIN_WIDTH = LIMITS.PDF_HD_PORTRAIT_MIN_WIDTH || 1400
const HD_CANVAS_PIXELS = LIMITS.PDF_HD_CANVAS_PIXELS || 8388608
let cachedPdf = null
let cachedPdfKey = ''
let cachedPdfWorker = null
const WORKER_INIT_TIMEOUT_MS = 30000

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), ms)
    })
  ])
}

function toUint8Array(arrayBuffer) {
  return arrayBuffer instanceof ArrayBuffer ? new Uint8Array(arrayBuffer) : arrayBuffer
}

/** 从 PDF 二进制中提取嵌入 PNG（部分扫描件/证明） */
function extractPngsFromPdfBuffer(arrayBuffer) {
  const data = toUint8Array(arrayBuffer)
  const sig = [0x89, 0x50, 0x4e, 0x47]
  const starts = []
  for (let i = 0; i < data.length - 4; i++) {
    if (data[i] === sig[0] && data[i + 1] === sig[1] && data[i + 2] === sig[2] && data[i + 3] === sig[3]) {
      starts.push(i)
    }
  }
  const pngs = []
  const minBytes = 1024
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i]
    const end = i + 1 < starts.length ? starts[i + 1] : data.length
    const slice = data.subarray(start, end)
    if (slice.length >= minBytes) {
      pngs.push(slice)
    }
  }
  return pngs
}

/** 从自研/图片型 PDF 中按顺序提取嵌入的 JPEG（图片转 PDF 等场景兜底） */
function extractJpegsFromPdfBuffer(arrayBuffer) {
  const data = toUint8Array(arrayBuffer)
  const starts = []
  for (let i = 0; i < data.length - 3; i++) {
    if (data[i] === 0xff && data[i + 1] === 0xd8 && data[i + 2] === 0xff) {
      starts.push(i)
    }
  }
  const jpegs = []
  const minBytes = 512
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i]
    let end = i + 1 < starts.length ? starts[i + 1] : data.length
    for (let j = Math.min(end - 2, data.length - 2); j >= start + 2; j--) {
      if (data[j] === 0xff && data[j + 1] === 0xd9) {
        end = j + 2
        break
      }
    }
    const slice = data.subarray(start, end)
    if (slice.length >= minBytes) {
      jpegs.push(slice)
    }
  }
  return jpegs
}

function pickLargestImage(chunks, pageNum, totalPages) {
  if (!chunks.length) return null
  if (chunks.length === totalPages) return chunks[pageNum - 1] || null
  if (totalPages === 1) {
    return chunks.reduce((best, cur) => (cur.length > best.length ? cur : best))
  }
  if (pageNum <= chunks.length) return chunks[pageNum - 1]
  return chunks.reduce((best, cur) => (cur.length > best.length ? cur : best))
}

function extractEmbeddedImages(arrayBuffer) {
  const jpegs = extractJpegsFromPdfBuffer(arrayBuffer)
  const pngs = extractPngsFromPdfBuffer(arrayBuffer)
  const all = [...jpegs, ...pngs].sort((a, b) => b.length - a.length)
  return { jpegs, pngs, all }
}

async function writeImageBytesToTemp(bytes, pageNumber, ext) {
  const fs = uni.getFileSystemManager()
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  let base64 = ''
  // #ifdef MP-WEIXIN
  base64 = wx.arrayBufferToBase64(buf)
  // #endif
  // #ifndef MP-WEIXIN
  const arr = new Uint8Array(buf)
  let binary = ''
  const chunk = 8192
  for (let i = 0; i < arr.length; i += chunk) {
    binary += String.fromCharCode.apply(null, arr.subarray(i, i + chunk))
  }
  base64 = btoa(binary)
  // #endif
  const filePath = `${wx.env.USER_DATA_PATH}/pdf_page_extract_${Date.now()}_${pageNumber}_${Math.random().toString(36).slice(2, 8)}.${ext}`
  await new Promise((resolve, reject) => {
    fs.writeFile({
      filePath,
      data: base64,
      encoding: 'base64',
      success: () => resolve(),
      fail: reject
    })
  })
  return filePath
}

function bufferCacheKey(data) {
  if (!data || !data.length) return '0'
  const len = data.length
  return `${len}-${data[0]}-${data[len - 1]}`
}

function getCanvasLimits(qualityTier, exportingPages) {
  const preferHigh = qualityTier === 'hd' || exportingPages === 1
  if (preferHigh) {
    return {
      maxSide: HD_CANVAS_SIDE,
      maxHeight: HD_CANVAS_HEIGHT,
      maxPixels: HD_CANVAS_PIXELS,
      minPortraitWidth: HD_PORTRAIT_MIN_WIDTH
    }
  }
  return {
    maxSide: MAX_CANVAS_SIDE,
    maxHeight: MAX_CANVAS_HEIGHT,
    maxPixels: MAX_CANVAS_PIXELS,
    minPortraitWidth: PORTRAIT_MIN_WIDTH
  }
}

function getSafeViewport(page, scale, limits) {
  const {
    maxSide,
    maxHeight,
    maxPixels,
    minPortraitWidth
  } = limits || getCanvasLimits('normal', 1)

  const base = page.getViewport({ scale: 1 })
  const pageW = base.width
  const pageH = base.height
  const isPortraitLong = pageH > pageW * 1.35

  let effectiveScale = scale

  if (isPortraitLong) {
    // 竖屏长图：优先保证宽度清晰，再按像素预算与高度上限收缩
    if (pageW > 0 && pageW * effectiveScale < minPortraitWidth) {
      effectiveScale = minPortraitWidth / pageW
    }
    let vp = page.getViewport({ scale: effectiveScale })
    let w = Math.max(1, Math.floor(vp.width))
    let h = Math.max(1, Math.floor(vp.height))

    if (w * h > maxPixels && w > 0) {
      const targetH = Math.floor(maxPixels / w)
      effectiveScale *= Math.min(1, targetH / h)
      vp = page.getViewport({ scale: effectiveScale })
      w = Math.max(1, Math.floor(vp.width))
      h = Math.max(1, Math.floor(vp.height))
    }

    if (h > maxHeight) {
      effectiveScale *= maxHeight / h
    } else if (w > maxSide) {
      effectiveScale *= maxSide / w
    }
    return page.getViewport({ scale: effectiveScale })
  }

  // 横屏 / 方图：按最长边与总像素限制
  let viewport = page.getViewport({ scale: effectiveScale })
  let width = Math.max(1, Math.floor(viewport.width))
  let height = Math.max(1, Math.floor(viewport.height))

  const longest = Math.max(width, height)
  if (longest > maxSide) {
    effectiveScale *= maxSide / longest
    viewport = page.getViewport({ scale: effectiveScale })
    width = Math.max(1, Math.floor(viewport.width))
    height = Math.max(1, Math.floor(viewport.height))
  }

  const pixels = width * height
  if (pixels > maxPixels) {
    effectiveScale *= Math.sqrt(maxPixels / pixels)
    viewport = page.getViewport({ scale: effectiveScale })
  }

  return viewport
}

function getViewportPixelSize(viewport) {
  return {
    width: Math.max(1, Math.floor(viewport.width)),
    height: Math.max(1, Math.floor(viewport.height))
  }
}

function assertSafeCanvasSize(width, height, pageNumber, limits) {
  const { maxPixels } = limits || getCanvasLimits('normal', 1)
  const pixels = width * height
  if (pixels > maxPixels) {
    throw new Error(
      `第 ${pageNumber} 页尺寸过大，请降低清晰度或只导出单页（当前约 ${width}×${height}）`
    )
  }
}

function releaseOffscreenCanvas(canvas) {
  if (!canvas) return
  try {
    canvas.width = 0
    canvas.height = 0
  } catch {
    /* ignore */
  }
}

function canvasToTempFile(canvas, pageNumber, quality = 0.88, preferPng = false) {
  let imageData = ''
  if (preferPng) {
    imageData = canvas.toDataURL('image/png')
  } else {
    try {
      imageData = canvas.toDataURL('image/jpeg', quality)
    } catch (e) {
      console.warn('jpeg export failed, fallback png', e)
      imageData = canvas.toDataURL('image/png')
    }
  }
  if (!imageData || imageData.length < 32) {
    throw new Error(`第 ${pageNumber} 页导出失败（画布为空）`)
  }
  const ext = imageData.indexOf('image/jpeg') >= 0 ? 'jpg' : 'png'
  const base64 = imageData.replace(/^data:image\/\w+;base64,/, '')
  return { base64, ext }
}

// #ifdef MP-WEIXIN
function wrapDomMatrixLike(m) {
  const matrix = {
    a: m.a,
    b: m.b,
    c: m.c,
    d: m.d,
    e: m.e,
    f: m.f,
    invertSelf() {
      const det = matrix.a * matrix.d - matrix.b * matrix.c
      if (Math.abs(det) < 1e-10) {
        matrix.a = 1
        matrix.b = 0
        matrix.c = 0
        matrix.d = 1
        matrix.e = 0
        matrix.f = 0
        return matrix
      }
      const a = matrix.a
      const b = matrix.b
      const c = matrix.c
      const d = matrix.d
      const e = matrix.e
      const f = matrix.f
      matrix.a = d / det
      matrix.b = -b / det
      matrix.c = -c / det
      matrix.d = a / det
      matrix.e = (c * f - d * e) / det
      matrix.f = (b * e - a * f) / det
      return matrix
    }
  }
  return matrix
}

/** pdf.js 字形路径会调用 moveTo/lineTo/quadraticCurveTo/transform 等，部分微信 canvas 实现不完整 */
function ensureCanvasPathMethods(ctx) {
  if (!ctx || ctx.__pathMethodsPatched) return
  ctx.__pathMethodsPatched = true

  let lastX = 0
  let lastY = 0

  const track = (fn) =>
    function tracked(...args) {
      const ret = fn.apply(this, args)
      if (args.length >= 2 && typeof args[0] === 'number' && typeof args[1] === 'number') {
        lastX = args[0]
        lastY = args[1]
      }
      return ret
    }

  if (typeof ctx.moveTo === 'function') {
    ctx.moveTo = track(ctx.moveTo.bind(ctx))
  }
  if (typeof ctx.lineTo === 'function') {
    ctx.lineTo = track(ctx.lineTo.bind(ctx))
  }

  if (typeof ctx.quadraticCurveTo !== 'function' && typeof ctx.bezierCurveTo === 'function') {
    ctx.quadraticCurveTo = function quadraticCurveTo(cp1x, cp1y, x, y) {
      const x0 = lastX
      const y0 = lastY
      this.bezierCurveTo(
        x0 + (2 / 3) * (cp1x - x0),
        y0 + (2 / 3) * (cp1y - y0),
        x + (2 / 3) * (cp1x - x),
        y + (2 / 3) * (cp1y - y),
        x,
        y
      )
      lastX = x
      lastY = y
    }
  }

  if (typeof ctx.transform !== 'function' && typeof ctx.setTransform === 'function') {
    ctx.transform = function transform(a, b, c, d, e, f) {
      if (typeof this.getTransform === 'function') {
        const m = this.getTransform()
        this.setTransform(
          a * m.a + b * m.c,
          a * m.b + b * m.d,
          c * m.a + d * m.c,
          c * m.b + d * m.d,
          e * m.a + f * m.c + m.e,
          e * m.b + f * m.d + m.f
        )
      } else {
        this.setTransform(a, b, c, d, e, f)
      }
    }
  }

  if (typeof ctx.resetTransform !== 'function' && typeof ctx.setTransform === 'function') {
    ctx.resetTransform = function resetTransform() {
      this.setTransform(1, 0, 0, 1, 0, 0)
    }
  }
}

/** pdf.js 渲染时会反复创建临时 canvas，须用 wx.createOffscreenCanvas 替代 DOM */
function patchCanvas2dContext(ctx, canvas) {
  if (!ctx) return ctx
  if (ctx.__pdfCtxPatched) return ctx
  ctx.__pdfCtxPatched = true

  if (!ctx.canvas) {
    try {
      ctx.canvas = canvas
    } catch {
      Object.defineProperty(ctx, 'canvas', { value: canvas, configurable: true })
    }
  }
  if (typeof ctx.createImageData !== 'function') {
    ctx.createImageData = function (w, h) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
    }
  }

  ensureCanvasPathMethods(ctx)

  const origGetTransform =
    typeof ctx.getTransform === 'function' ? ctx.getTransform.bind(ctx) : null
  ctx.getTransform = function getTransform() {
    if (origGetTransform) {
      const m = origGetTransform()
      if (m && typeof m.a === 'number') {
        return typeof m.invertSelf === 'function' ? m : wrapDomMatrixLike(m)
      }
    }
    return wrapDomMatrixLike({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
  }

  const origPutImageData =
    typeof ctx.putImageData === 'function' ? ctx.putImageData.bind(ctx) : null
  if (origPutImageData) {
    ctx.putImageData = function putImageDataPatched(imageData, dx, dy) {
      try {
        return origPutImageData(imageData, dx, dy)
      } catch (err) {
        try {
          const w = imageData.width
          const h = imageData.height
          const tmp = wx.createOffscreenCanvas({ type: '2d', width: w, height: h })
          const tctx = tmp.getContext('2d')
          if (tctx) {
            tctx.putImageData(imageData, 0, 0)
            ctx.drawImage(tmp, dx, dy)
            return
          }
        } catch {
          /* ignore */
        }
        throw err
      }
    }
  }

  return ctx
}

function bindPdfContextCanvas(canvas, ctx) {
  return patchCanvas2dContext(ctx, canvas)
}

function createWeixinCanvasFactory() {
  return {
    create(width, height) {
      const w = Math.max(1, Math.floor(width))
      const h = Math.max(1, Math.floor(height))
      const canvas = wx.createOffscreenCanvas({ type: '2d', width: w, height: h })
      const context = bindPdfContextCanvas(canvas, canvas.getContext('2d'))
      if (!context) throw new Error('无法创建 pdf 临时画布')
      return { canvas, context }
    },
    reset(target, width, height) {
      if (!target || !target.canvas) throw new Error('Canvas is not specified')
      target.canvas.width = Math.max(1, Math.floor(width))
      target.canvas.height = Math.max(1, Math.floor(height))
    },
    destroy(target) {
      if (!target) return
      target.canvas = null
      target.context = null
    }
  }
}

function createWeixinFilterFactory() {
  const none = () => 'none'
  return {
    addFilter: none,
    addHCMFilter: none,
    addHighlightHCMFilter: none,
    destroy() {}
  }
}
// #endif

export function clearPdfDocumentCache() {
  if (cachedPdf && typeof cachedPdf.destroy === 'function') {
    try {
      cachedPdf.destroy()
    } catch (e) {
      console.warn('destroy pdf cache', e)
    }
  }
  cachedPdf = null
  cachedPdfKey = ''
  if (cachedPdfWorker) {
    try {
      cachedPdfWorker.destroy()
    } catch (e) {
      console.warn('destroy pdf worker', e)
    }
    cachedPdfWorker = null
  }
}

async function getReadyPdfWorker(pdfjs) {
  if (cachedPdfWorker) {
    await withTimeout(
      cachedPdfWorker.promise,
      WORKER_INIT_TIMEOUT_MS,
      'PDF Worker 未就绪'
    )
    return cachedPdfWorker
  }
  cachedPdfWorker = new pdfjs.PDFWorker({ verbosity: 0 })
  await withTimeout(
    cachedPdfWorker.promise,
    WORKER_INIT_TIMEOUT_MS,
    'PDF Worker 初始化超时'
  )
  return cachedPdfWorker
}

export async function loadPdfDocument(arrayBuffer, options = {}) {
  const pdfjs = loadPdfjs()
  const data = toUint8Array(arrayBuffer)
  const fontProfile = options.fontProfile || 'default'
  const key = `${bufferCacheKey(data)}|${fontProfile}`

  if (!options.skipCache && cachedPdf && cachedPdfKey === key) {
    return cachedPdf
  }

  if (!options.skipCache) {
    clearPdfDocumentCache()
  }
  preloadCommonPdfCmaps()
  await ensurePdfFontAssetsReady()

  const docOptions = {
    data,
    useWorkerFetch: false,
    isEvalSupported: false,
    ...getPdfFontDocumentOptions(fontProfile),
    disableAutoFetch: false,
    disableStream: true,
    enableXfa: fontProfile === 'xfa',
    isOffscreenCanvasSupported: false,
    maxImageSize: 32 * 1024 * 1024,
    canvasMaxAreaInBytes: 16 * 1024 * 1024,
    stopAtErrors: false,
    verbosity: 0
  }

  // #ifdef MP-WEIXIN
  docOptions.canvasFactory = createWeixinCanvasFactory()
  docOptions.filterFactory = createWeixinFilterFactory()
  docOptions.CMapReaderFactory = WeixinCMapReaderFactory
  docOptions.StandardFontDataFactory = WeixinStandardFontDataFactory
  docOptions.worker = await getReadyPdfWorker(pdfjs)
  // #endif

  const loadingTask = pdfjs.getDocument(docOptions)

  const pdf = await withTimeout(
    loadingTask.promise,
    DOC_LOAD_TIMEOUT_MS,
    'PDF 解析超时，请尝试较小文件'
  )

  if (!options.skipCache) {
    cachedPdf = pdf
    cachedPdfKey = key
  }
  return pdf
}

async function analyzePageHints(page) {
  let textItems = 0
  let stampCount = 0
  let widgetCount = 0
  let sampleText = ''
  try {
    const tc = await withTimeout(page.getTextContent(), 8000, 'getTextContent timeout')
    const items = tc.items || []
    textItems = items.filter((item) => item.str && String(item.str).trim()).length
    sampleText = items
      .map((item) => (item.str ? String(item.str) : ''))
      .join('')
      .slice(0, 4000)
  } catch (e) {
    console.warn('getTextContent', e)
  }
  const isInvoiceLike =
    /发票|电子发票|增值税|纳税人识别号|价税合计|税额|密码区|开票日期|销方|购方|电子普票|专用发票/.test(
      sampleText
    )

  if (!isInvoiceLike) {
    for (const intent of ['display', 'print']) {
      try {
        const anns = await page.getAnnotations({ intent })
        for (const a of anns) {
          const subtype = String(a.subtype || '').toLowerCase()
          const typeNum = a.annotationType
          if (subtype.includes('stamp') || typeNum === 13) stampCount++
          if (subtype.includes('widget') || typeNum === 20) widgetCount++
          if (subtype.includes('freetext') || typeNum === 3) widgetCount++
        }
      } catch {
        /* ignore */
      }
    }
  }
  const isResignationCertLike =
    !isInvoiceLike &&
    /离职|解除劳动|辞职|工作证明|劳动关系|证明书/.test(sampleText) &&
    /证明|兹证明|员工/.test(sampleText)

  return {
    textItems,
    stampCount,
    widgetCount,
    isInvoiceLike,
    isResignationCertLike,
    sampleText
  }
}

async function compositeAnnotationLayers(ctx, page, viewport, annotationCanvasMap, intent = 'print', allowStampFallback = false) {
  if (!annotationCanvasMap || annotationCanvasMap.size === 0) return 0

  let annotations = []
  for (const tryIntent of [intent, 'display', 'print']) {
    try {
      const anns = await page.getAnnotations({ intent: tryIntent })
      if (anns.length >= annotations.length) annotations = anns
    } catch (e) {
      console.warn('getAnnotations failed', tryIntent, e)
    }
  }

  const drawn = new Set()

  const drawAtRect = (annCanvas, rect) => {
    if (!isAnnotationCanvasDrawable(annCanvas)) return false
    if (!annCanvas || !rect || rect.length < 4) return false
    const box = viewport.convertToViewportRectangle(rect)
    const left = Math.min(box[0], box[2])
    const top = Math.min(box[1], box[3])
    const width = Math.abs(box[2] - box[0])
    const height = Math.abs(box[3] - box[1])
    if (width <= 0 || height <= 0) return false
    ctx.drawImage(annCanvas, 0, 0, annCanvas.width, annCanvas.height, left, top, width, height)
    return true
  }

  for (const annot of annotations) {
    const keys = [annot.id, String(annot.id)]
    let annCanvas = null
    let matchedKey = null
    for (const key of keys) {
      if (annotationCanvasMap.has(key)) {
        annCanvas = annotationCanvasMap.get(key)
        matchedKey = key
        break
      }
    }
    if (!annCanvas) continue
    if (drawAtRect(annCanvas, annot.rect)) drawn.add(matchedKey)
  }

  for (const [key, annCanvas] of annotationCanvasMap.entries()) {
    if (drawn.has(key)) continue
    const annot = annotations.find((a) => a.id === key || String(a.id) === String(key))
    if (annot && drawAtRect(annCanvas, annot.rect)) {
      drawn.add(key)
      continue
    }
    // 正文已渲染、仅公章缺 rect 时，按适中尺寸叠加（不全屏）
    if (
      allowStampFallback &&
      isAnnotationCanvasDrawable(annCanvas) &&
      annCanvas.width > 0 &&
      annCanvas.height > 0
    ) {
      const targetW = Math.min(viewport.width * 0.28, annCanvas.width)
      const targetH = (annCanvas.height / annCanvas.width) * targetW
      const left = (viewport.width - targetW) * 0.5
      const top = viewport.height * 0.58
      ctx.drawImage(
        annCanvas,
        0,
        0,
        annCanvas.width,
        annCanvas.height,
        left,
        top,
        targetW,
        targetH
      )
      drawn.add(key)
    }
  }

  if (allowStampFallback) {
    const fallbackSlots = [
      [0.5, 0.62],
      [0.62, 0.58],
      [0.38, 0.68],
      [0.5, 0.72]
    ]
    for (const [key, annCanvas] of annotationCanvasMap.entries()) {
      if (drawn.has(key)) continue
      if (!isAnnotationCanvasDrawable(annCanvas)) {
        try {
          const tctx = annCanvas.getContext('2d')
          if (tctx && analyzeCanvas(tctx, annCanvas.width, annCanvas.height).nonWhite > 0.004) {
            /* 白底红章可能被 drawable 拒绝，仍尝试绘制 */
          } else {
            continue
          }
        } catch {
          continue
        }
      }
      for (const [rx, ry] of fallbackSlots) {
        const targetW = Math.min(viewport.width * 0.32, annCanvas.width)
        const targetH = (annCanvas.height / annCanvas.width) * targetW
        const left = viewport.width * rx - targetW / 2
        const top = viewport.height * ry - targetH / 2
        ctx.drawImage(
          annCanvas,
          0,
          0,
          annCanvas.width,
          annCanvas.height,
          left,
          top,
          targetW,
          targetH
        )
        drawn.add(key)
        break
      }
    }
  }

  return drawn.size
}

function hasMainBodyContent(ctx, width, height) {
  const sw = Math.min(80, width)
  const sh = Math.min(80, height)
  const points = [
    [width * 0.08, height * 0.06],
    [width * 0.35, height * 0.12],
    [width * 0.55, height * 0.08],
    [width * 0.15, height * 0.28],
    [width * 0.42, height * 0.32],
    [width * 0.28, height * 0.48],
    [width * 0.5, height * 0.22],
    [width * 0.62, height * 0.4]
  ]
  for (const [px, py] of points) {
    if (sampleRegionNonWhiteRatio(ctx, Math.floor(px), Math.floor(py), sw, sh) > 0.0015) {
      return true
    }
  }
  const full = analyzeCanvas(ctx, width, height)
  return full.nonWhite > 0.012 && full.bright > 0.35
}

function isStampOnlyLikely(ctx, width, height) {
  if (hasMainBodyContent(ctx, width, height)) return false
  const sw = Math.min(120, width)
  const sh = Math.min(120, height)
  const topRatio = sampleRegionNonWhiteRatio(ctx, Math.floor(width * 0.1), Math.floor(height * 0.06), sw, sh)
  const midRatio = sampleRegionNonWhiteRatio(
    ctx,
    Math.floor(width * 0.3),
    Math.floor(height * 0.38),
    sw,
    sh
  )
  const bottomRatio = sampleRegionNonWhiteRatio(
    ctx,
    Math.floor(width * 0.25),
    Math.max(0, height - sh - Math.floor(height * 0.05)),
    sw,
    sh
  )
  return topRatio < 0.002 && midRatio < 0.003 && bottomRatio > 0.01
}

/** 白底+有内容得分高；全黑画布得分 0 */
function scoreCanvasQuality(ctx, width, height) {
  if (!ctx || typeof ctx.getImageData !== 'function') return 0
  if (isCanvasMostlyBlack(ctx, width, height)) return 0
  const { nonWhite, bright, avgLum } = analyzeCanvas(ctx, width, height)
  if (nonWhite < 0.003) return 0
  const bgScore = Math.min(1, bright * 1.2) * Math.min(1, avgLum / 200)
  const contentScore = Math.min(0.35, nonWhite)
  return bgScore * 0.55 + contentScore
}

function analyzeRegion(ctx, sx, sy, sw, sh) {
  try {
    const { data } = ctx.getImageData(sx, sy, sw, sh)
    const pixels = data.length / 4
    if (!pixels) {
      return { nonWhite: 0, dark: 0, bright: 0, avgLum: 255 }
    }
    let nonWhite = 0
    let dark = 0
    let bright = 0
    let lumSum = 0
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      lumSum += lum
      if (lum < 248) nonWhite++
      if (lum < 48) dark++
      if (lum > 210) bright++
    }
    return {
      nonWhite: nonWhite / pixels,
      dark: dark / pixels,
      bright: bright / pixels,
      avgLum: lumSum / pixels
    }
  } catch {
    return { nonWhite: 1, dark: 0, bright: 0, avgLum: 128 }
  }
}

function sampleRegionNonWhiteRatio(ctx, sx, sy, sw, sh) {
  return analyzeRegion(ctx, sx, sy, sw, sh).nonWhite
}

function analyzeCanvas(ctx, width, height) {
  const cols = 4
  const rows = 4
  const sw = Math.min(CANVAS_SAMPLE_MAX, Math.max(24, Math.floor(width / cols)))
  const sh = Math.min(CANVAS_SAMPLE_MAX, Math.max(24, Math.floor(height / rows)))
  let nonWhite = 0
  let dark = 0
  let bright = 0
  let lumSum = 0
  let count = 0
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sx = Math.min(width - sw, Math.floor((c / cols) * width))
      const sy = Math.min(height - sh, Math.floor((r / rows) * height))
      const stat = analyzeRegion(ctx, sx, sy, sw, sh)
      nonWhite += stat.nonWhite
      dark += stat.dark
      bright += stat.bright
      lumSum += stat.avgLum
      count++
    }
  }
  return {
    nonWhite: nonWhite / count,
    dark: dark / count,
    bright: bright / count,
    avgLum: lumSum / count
  }
}

function isCanvasMostlyBlack(ctx, width, height) {
  if (!ctx || typeof ctx.getImageData !== 'function') return false
  const { dark, bright, avgLum } = analyzeCanvas(ctx, width, height)
  return (avgLum < 55 && dark > 0.65) || (bright < 0.06 && dark > 0.82)
}

function isAnnotationCanvasDrawable(annCanvas) {
  if (!annCanvas || annCanvas.width < 2 || annCanvas.height < 2) return false
  try {
    const tctx = annCanvas.getContext('2d')
    if (!tctx) return false
    if (isCanvasMostlyBlack(tctx, annCanvas.width, annCanvas.height)) return false
    const { bright, nonWhite, dark } = analyzeCanvas(tctx, annCanvas.width, annCanvas.height)
    if (nonWhite < 0.004 || nonWhite > 0.92) return false
    // 白底红章：整体偏亮但含可见墨迹
    if (bright >= 0.88 && nonWhite > 0.006) return true
    if (dark > 0.015 && bright < 0.92) return true
    return nonWhite > 0.012
  } catch {
    return false
  }
}

function isAnnotationCanvasUsable(annCanvas) {
  return isAnnotationCanvasDrawable(annCanvas)
}

function resetCanvas2dState(ctx) {
  if (!ctx) return
  try {
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  } catch {
    /* ignore */
  }
}

function fillCanvasWhite(ctx, width, height) {
  resetCanvas2dState(ctx)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
}

function isCanvasMostlyBlank(ctx, width, height) {
  if (!ctx || typeof ctx.getImageData !== 'function') return false
  const sw = Math.min(96, width)
  const sh = Math.min(96, height)
  const regions = [
    [0, 0],
    [Math.max(0, width - sw), 0],
    [0, Math.max(0, height - sh)],
    [Math.max(0, width - sw), Math.max(0, height - sh)],
    [Math.max(0, Math.floor(width / 2) - sw / 2), Math.max(0, Math.floor(height / 2) - sh / 2)]
  ]
  let totalRatio = 0
  for (const [sx, sy] of regions) {
    totalRatio += sampleRegionNonWhiteRatio(ctx, sx, sy, sw, sh)
  }
  return totalRatio / regions.length < 0.002
}

async function getOptionalContentConfigForRender(page) {
  try {
    const transport = page._transport
    if (!transport || typeof transport.getOptionalContentConfig !== 'function') {
      return null
    }
    const cfg = await withTimeout(
      transport.getOptionalContentConfig(),
      OC_CONFIG_TIMEOUT_MS,
      'optionalContentConfig timeout'
    )
    if (!cfg || typeof cfg.setVisibility !== 'function') return cfg
    const order = typeof cfg.getOrder === 'function' ? cfg.getOrder() : null
    if (order && order.length) {
      order.forEach((id) => cfg.setVisibility(id, true))
    }
    return cfg
  } catch (e) {
    console.warn('optionalContentConfig', e)
    return null
  }
}

async function renderPageCore(page, scale, limits, intent, annotationMode, withComposite, coreOptions = {}) {
  const {
    separateAnnotations = withComposite && annotationMode !== ANN.DISABLE,
    skipOcConfig = false
  } = coreOptions
  const viewport = getSafeViewport(page, scale, limits)
  const { width, height } = getViewportPixelSize(viewport)
  assertSafeCanvasSize(width, height, page.pageNumber, limits)

  const canvas = wx.createOffscreenCanvas({ type: '2d', width, height })
  const ctx = patchCanvas2dContext(canvas.getContext('2d'), canvas)
  if (!ctx) {
    releaseOffscreenCanvas(canvas)
    throw new Error('无法创建画布，请升级微信版本')
  }

  fillCanvasWhite(ctx, width, height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  const annotationCanvasMap =
    separateAnnotations && annotationMode !== ANN.DISABLE ? new Map() : null
  const ocCfg = skipOcConfig ? null : await getOptionalContentConfigForRender(page)
  const renderOptions = {
    canvasContext: ctx,
    viewport,
    intent,
    annotationMode,
    background: '#ffffff'
  }
  if (annotationCanvasMap) {
    renderOptions.annotationCanvasMap = annotationCanvasMap
  }
  if (ocCfg) {
    renderOptions.optionalContentConfigPromise = Promise.resolve(ocCfg)
  }

  await withTimeout(
    page.render(renderOptions).promise,
    PAGE_RENDER_TIMEOUT_MS,
    `第 ${page.pageNumber} 页渲染超时`
  )

  resetCanvas2dState(ctx)

  if (withComposite && annotationCanvasMap && annotationCanvasMap.size > 0) {
    const allowFallback = hasMainBodyContent(ctx, width, height)
    await compositeAnnotationLayers(ctx, page, viewport, annotationCanvasMap, intent, allowFallback)
    resetCanvas2dState(ctx)
  }

  if (isCanvasMostlyBlack(ctx, width, height)) {
    throw new Error(`第 ${page.pageNumber} 页渲染结果为黑图`)
  }

  return { canvas, ctx, viewport, width, height }
}

/** 正文+公章分层（离职证明等，最多 2 次 render） */
async function renderContentWithStampOverlay(pdf, pageNumber, scale, limits, intent) {
  const rendered = await withFreshPage(pdf, pageNumber, (page) =>
    renderPageCore(page, scale, limits, intent, ANN.DISABLE, false, { skipOcConfig: false })
  )
  const { ctx, viewport, width, height } = rendered

  try {
    await withFreshPage(pdf, pageNumber, async (page) => {
      await applyStampOverlayToContext(ctx, page, viewport, width, height, intent)
    })
  } catch (e) {
    console.warn(`page ${pageNumber} stamp overlay`, e)
  }

  if (isCanvasMostlyBlack(ctx, width, height)) {
    throw new Error(`第 ${pageNumber} 页渲染结果为黑图`)
  }

  return rendered
}

/** 整页直绘：正文+注释（含公章）一次性画到主画布 */
async function renderPageDirect(page, scale, limits, intent, skipOcConfig = false) {
  return renderPageCore(page, scale, limits, intent, ANN.ENABLE, false, {
    separateAnnotations: false,
    skipOcConfig
  })
}

/** 仅正文层（不含注释），保留 OC 图层 */
async function renderPageContentOnly(page, scale, limits, intent, skipOcConfig = false) {
  return renderPageCore(page, scale, limits, intent, ANN.DISABLE, false, {
    skipOcConfig
  })
}

function shouldSkipFillTextChar(ch) {
  const cp = ch.codePointAt(0)
  if (cp >= 0x1f000 && cp <= 0x1ffff) return true
  if (cp >= 0xe000 && cp <= 0xf8ff) return true
  return false
}

function sanitizeFillTextString(str) {
  let out = ''
  for (const ch of str) {
    if (!shouldSkipFillTextChar(ch)) out += ch
  }
  return out
}

/** 仅在白底上手绘文字（不再叠加 pdf.js 字形渲染，避免乱码） */
async function drawTextFromPdfContent(ctx, page, viewport, canvasHeight) {
  let tc
  try {
    tc = await withTimeout(page.getTextContent(), 8000, 'getTextContent timeout')
  } catch (e) {
    console.warn('drawTextFromPdfContent getTextContent', e)
    return false
  }
  const items = (tc && tc.items) || []
  if (!items.length) return false

  ctx.fillStyle = '#111111'
  ctx.textBaseline = 'alphabetic'
  let drawn = 0
  const seen = new Set()

  for (const item of items) {
    const str = sanitizeFillTextString(item.str || '')
    if (!str.trim()) continue
    const tr = item.transform
    if (!tr || tr.length < 6) continue

    const fontH = Math.abs(item.height || tr[3] || 12)
    const size = Math.max(9, Math.min(Math.round(fontH * viewport.scale), 72))
    ctx.font = `${size}px "PingFang SC","Microsoft YaHei",sans-serif`

    let x
    let y
    if (typeof viewport.convertToViewportPoint === 'function') {
      ;[x, y] = viewport.convertToViewportPoint(tr[4], tr[5])
    } else {
      x = tr[4] * viewport.scale
      y = canvasHeight - tr[5] * viewport.scale
    }

    const posKey = `${Math.round(x / 4)}:${Math.round(y / 4)}:${str}`
    if (seen.has(posKey)) continue
    seen.add(posKey)

    try {
      ctx.fillText(str, x, y)
      drawn++
    } catch (e) {
      console.warn('fillText', e)
    }
  }
  return drawn > 0
}

function hasBottomStampInk(ctx, width, height) {
  if (!ctx) return false
  const sw = Math.min(96, width)
  const sh = Math.min(96, height)
  const slots = [
    [0.35, 0.52],
    [0.5, 0.56],
    [0.65, 0.52],
    [0.5, 0.68]
  ]
  for (const [rx, ry] of slots) {
    const ratio = sampleRegionNonWhiteRatio(
      ctx,
      Math.floor(width * rx - sw / 2),
      Math.floor(height * ry - sh / 2),
      sw,
      sh
    )
    if (ratio > 0.01) return true
  }
  return false
}

function isRedStampPixel(r, g, b, a) {
  return a > 8 && r > 85 && r > g + 18 && r > b + 18
}

/** 仅从 tmp 层提取红色公章像素，避免 darken 整页造成文字重影 */
function mergeRedStampOnlyFromTmp(targetCtx, tmpCanvas, width, height) {
  const tmpCtx = tmpCanvas.getContext('2d')
  if (!tmpCtx || typeof targetCtx.getImageData !== 'function') return false

  const sy = Math.floor(height * 0.38)
  const sh = height - sy
  if (sh < 8) return false

  let sData
  let tImg
  try {
    sData = tmpCtx.getImageData(0, sy, width, sh).data
    tImg = targetCtx.getImageData(0, sy, width, sh)
  } catch (e) {
    console.warn('mergeRedStampOnlyFromTmp', e)
    return false
  }

  const tData = tImg.data
  let changed = false
  for (let i = 0; i < sData.length; i += 4) {
    const r = sData[i]
    const g = sData[i + 1]
    const b = sData[i + 2]
    const a = sData[i + 3]
    if (isRedStampPixel(r, g, b, a)) {
      tData[i] = r
      tData[i + 1] = g
      tData[i + 2] = b
      tData[i + 3] = 255
      changed = true
    }
  }

  if (changed) {
    try {
      targetCtx.putImageData(tImg, 0, sy)
    } catch {
      targetCtx.putImageData({ width, height: sh, data: tData }, 0, sy)
    }
  }
  return changed
}

function hasTmpRedStampInk(tmpCtx, width, height) {
  if (!tmpCtx) return false
  const sy = Math.floor(height * 0.38)
  const sh = height - sy
  if (sh < 8) return false
  try {
    const { data } = tmpCtx.getImageData(0, sy, width, sh)
    let red = 0
    for (let i = 0; i < data.length; i += 4) {
      if (isRedStampPixel(data[i], data[i + 1], data[i + 2], data[i + 3])) red++
    }
    return red > data.length / 4 / 2000
  } catch {
    return false
  }
}

/** 多种注释模式渲染公章，map 失败时仅合并红色公章像素 */
async function applyStampOverlayToContext(ctx, page, viewport, width, height, intent = 'print') {
  const tmpCanvas = wx.createOffscreenCanvas({ type: '2d', width, height })
  const tmpCtx = patchCanvas2dContext(tmpCanvas.getContext('2d'), tmpCanvas)
  if (!tmpCtx) {
    releaseOffscreenCanvas(tmpCanvas)
    return false
  }

  const ocCfg = await getOptionalContentConfigForRender(page)
  const tries = [
    { intent: 'display', mode: ANN.ENABLE },
    { intent: 'print', mode: ANN.ENABLE },
    { intent: 'display', mode: ANN.FORMS },
    { intent: 'print', mode: ANN.FORMS }
  ]

  try {
    for (const { intent: tryIntent, mode } of tries) {
      fillCanvasWhite(tmpCtx, width, height)
      const annotationCanvasMap = new Map()
      const stampOptions = {
        canvasContext: tmpCtx,
        viewport,
        intent: tryIntent,
        annotationMode: mode,
        annotationCanvasMap,
        background: '#ffffff'
      }
      if (ocCfg) {
        stampOptions.optionalContentConfigPromise = Promise.resolve(ocCfg)
      }
      try {
        await withTimeout(
          page.render(stampOptions).promise,
          STAMP_OVERLAY_TIMEOUT_MS,
          'stamp overlay'
        )
      } catch (e) {
        console.warn('stamp render', tryIntent, mode, e)
        continue
      }

      if (annotationCanvasMap.size > 0) {
        const drawn = await compositeAnnotationLayers(ctx, page, viewport, annotationCanvasMap, tryIntent, true)
        if (drawn > 0) {
          return true
        }
      }

      if (hasTmpRedStampInk(tmpCtx, width, height)) {
        if (mergeRedStampOnlyFromTmp(ctx, tmpCanvas, width, height)) {
          return true
        }
      }
    }
  } finally {
    releaseOffscreenCanvas(tmpCanvas)
  }
  return false
}

async function overlayStampOnRendered(pdf, pageNumber, rendered, intent) {
  const { ctx, viewport, width, height } = rendered
  if (hasBottomStampInk(ctx, width, height)) return rendered
  try {
    await withFreshPage(pdf, pageNumber, async (page) => {
      await applyStampOverlayToContext(ctx, page, viewport, width, height, intent)
    })
  } catch (e) {
    console.warn(`page ${pageNumber} stamp overlay`, e)
  }
  return rendered
}

/**
 * 离职证明最后兜底：先尝试路径渲染，仍空白则仅 fillText + 公章
 * （fillText 不再与 pdf.js 字形层叠加，减轻乱码）
 */
async function renderCertificateLastResort(pdf, pageNumber, scale, limits, intent) {
  const rendered = await withFreshPage(pdf, pageNumber, async (page) => {
    const viewport = getSafeViewport(page, scale, limits)
    const { width, height } = getViewportPixelSize(viewport)
    assertSafeCanvasSize(width, height, page.pageNumber, limits)
    const canvas = wx.createOffscreenCanvas({ type: '2d', width, height })
    const ctx = patchCanvas2dContext(canvas.getContext('2d'), canvas)
    if (!ctx) {
      releaseOffscreenCanvas(canvas)
      throw new Error('无法创建画布，请升级微信版本')
    }
    fillCanvasWhite(ctx, width, height)
    const ok = await drawTextFromPdfContent(ctx, page, viewport, height)
    if (!ok) {
      throw new Error(`第 ${pageNumber} 页无法提取文字`)
    }
    return { canvas, ctx, viewport, width, height }
  })

  await overlayStampOnRendered(pdf, pageNumber, rendered, intent)
  if (isCanvasMostlyBlack(rendered.ctx, rendered.width, rendered.height)) {
    throw new Error(`第 ${pageNumber} 页渲染结果为黑图`)
  }
  return rendered
}

/** 注释分离后手动合成（复杂电子签章） */
async function renderPageWithComposite(page, scale, limits, intent) {
  return renderPageCore(page, scale, limits, intent, ANN.ENABLE, true, {
    separateAnnotations: true,
    skipOcConfig: false
  })
}

/** AcroForm 表单域 + 合成 */
async function renderPageWithForms(page, scale, limits, intent) {
  return renderPageCore(page, scale, limits, intent, ANN.FORMS, true, {
    separateAnnotations: true
  })
}

function evaluateRenderedPage(ctx, width, height, { relaxed = false, fillTextMode = false } = {}) {
  const quality = scoreCanvasQuality(ctx, width, height)
  if (isCanvasMostlyBlack(ctx, width, height)) {
    return { ok: false, reason: 'black', quality }
  }
  const stat = analyzeCanvas(ctx, width, height)
  if (fillTextMode && stat.nonWhite >= 0.0015 && stat.avgLum > 100 && stat.avgLum < 252) {
    return { ok: true, quality: Math.max(quality, 0.025) }
  }
  const minQuality = relaxed ? 0.008 : 0.012
  const minNonWhite = relaxed ? 0.004 : 0.008
  if (isCanvasMostlyBlank(ctx, width, height) || quality < minQuality) {
    if (relaxed && stat.nonWhite >= minNonWhite && stat.avgLum > 120 && hasMainBodyContent(ctx, width, height)) {
      return { ok: true, quality: Math.max(quality, 0.02) }
    }
    return { ok: false, reason: 'blank', quality }
  }
  if (isStampOnlyLikely(ctx, width, height) && !hasMainBodyContent(ctx, width, height)) {
    if (fillTextMode && stat.nonWhite >= 0.0015) {
      return { ok: true, quality }
    }
    return { ok: false, reason: 'stamp-only', quality }
  }
  return { ok: true, quality }
}

async function withFreshPage(pdf, pageNumber, fn) {
  const page = await withTimeout(
    pdf.getPage(pageNumber),
    PAGE_GET_TIMEOUT_MS,
    `第 ${pageNumber} 页加载超时`
  )
  try {
    return await fn(page)
  } finally {
    try {
      page.cleanup()
    } catch {
      /* ignore */
    }
  }
}

async function saveRenderedCanvas(canvas, pageNumber, jpegQuality, { skipBlankCheck = false, ctx, width, height } = {}) {
  if (ctx && isCanvasMostlyBlack(ctx, width, height)) {
    throw new Error(`第 ${pageNumber} 页渲染结果为黑图`)
  }
  if (!skipBlankCheck && ctx && isCanvasMostlyBlank(ctx, width, height)) {
    throw new Error(`第 ${pageNumber} 页渲染结果为空`)
  }

  const preferPng = ctx && scoreCanvasQuality(ctx, width, height) < 0.08
  const { base64, ext } = canvasToTempFile(canvas, pageNumber, jpegQuality, preferPng)
  if (!skipBlankCheck && base64.length < 4096) {
    throw new Error(`第 ${pageNumber} 页渲染结果为空`)
  }

  const fs = uni.getFileSystemManager()
  const filePath = `${wx.env.USER_DATA_PATH}/pdf_page_${Date.now()}_${pageNumber}_${Math.random().toString(36).slice(2, 8)}.${ext}`

  await new Promise((resolve, reject) => {
    fs.writeFile({
      filePath,
      data: base64,
      encoding: 'base64',
      success: () => resolve(),
      fail: reject
    })
  })

  return filePath
}

function formatPageConvertError(pageNum, err) {
  const msg = (err && err.message) || ''
  if (msg.includes('资源下载失败') || msg.includes('本地字体资源')) {
    return `第 ${pageNum} 页字体映射加载失败，请重新编译后再试`
  }
  if (msg.includes('尺寸过大')) {
    return msg
  }
  if (msg.includes('超时')) {
    return `第 ${pageNum} 页渲染超时，请指定单页或降低清晰度后重试`
  }
  if (msg.includes('黑图')) {
    return `第 ${pageNum} 页渲染异常（黑图），请指定单页后重试`
  }
  if (msg.includes('渲染结果为空') || msg.includes('画布为空') || msg.includes('内容不完整')) {
    return `第 ${pageNum} 页正文或印章未能完整渲染，请指定单页后重试`
  }
  if (msg.includes('is not a function')) {
    return `第 ${pageNum} 页字体绘制失败，请升级微信到最新版后重试`
  }
  if (msg) {
    return `第 ${pageNum} 页转换失败：${msg}`
  }
  return `第 ${pageNum} 页转换失败，可尝试指定单页后重试`
}

async function renderPageOnce(pdf, pageNumber, scale, options) {
  const {
    jpegQuality = 0.92,
    canvasLimits,
    lightMode = false,
    arrayBuffer = null,
    onProgress = null
  } = options
  let lastError = null
  let best = null
  let bestCanvas = null
  let bestQuality = 0
  let bestStrategyId = ''
  const deadline = Date.now() + (lightMode ? 32000 : PAGE_TOTAL_BUDGET_MS)
  const overBudget = () => Date.now() > deadline
  let sawBlack = false

  let pageHints = {
    textItems: 0,
    stampCount: 0,
    widgetCount: 0,
    isInvoiceLike: false,
    isResignationCertLike: false
  }
  try {
    pageHints = await withFreshPage(pdf, pageNumber, analyzePageHints)
  } catch (e) {
    console.warn('analyzePageHints', e)
  }

  const { isInvoiceLike, isResignationCertLike } = pageHints
  const useCertLastResort = isResignationCertLike
  const relaxedEval = isResignationCertLike && !isInvoiceLike

  const runOnPage = (fn) => withFreshPage(pdf, pageNumber, fn)

  const loadAltPdf = async (fontProfile) => {
    if (!arrayBuffer) throw new Error('skip alt pdf')
    return loadPdfDocument(arrayBuffer, { fontProfile, skipCache: true })
  }

  const runStrategy = async (id, fn) => {
    if (onProgress) {
      onProgress({ phase: 'render', subphase: id, page: pageNumber })
    }
    return withTimeout(fn(), STRATEGY_TIMEOUT_MS, `第 ${pageNumber} 页渲染超时(${id})`)
  }

  const defaultStrategies = [
    { id: 'overlay', tier: 1, run: () => renderContentWithStampOverlay(pdf, pageNumber, scale, canvasLimits, 'print') },
    { id: 'direct-print', tier: 1, run: () => runOnPage((p) => renderPageDirect(p, scale, canvasLimits, 'print')) },
    { id: 'content-print', tier: 1, run: () => runOnPage((p) => renderPageContentOnly(p, scale, canvasLimits, 'print')) },
    { id: 'direct-display', tier: 2, run: () => runOnPage((p) => renderPageDirect(p, scale, canvasLimits, 'display')) },
    { id: 'composite', tier: 2, run: () => runOnPage((p) => renderPageWithComposite(p, scale, canvasLimits, 'print')) },
    { id: 'direct-nooc', tier: 3, run: () => runOnPage((p) => renderPageDirect(p, scale, canvasLimits, 'print', true)) }
  ]

  const embeddedStrategies = arrayBuffer
    ? [
        {
          id: 'embedded-overlay',
          tier: 1,
          run: async () => {
            const altPdf = await loadAltPdf('embedded')
            return renderContentWithStampOverlay(altPdf, pageNumber, scale, canvasLimits, 'print')
          }
        },
        {
          id: 'embedded-print',
          tier: 1,
          run: async () => {
            const altPdf = await loadAltPdf('embedded')
            return withFreshPage(altPdf, pageNumber, (p) => renderPageDirect(p, scale, canvasLimits, 'print'))
          }
        },
        {
          id: 'embedded-content',
          tier: 2,
          run: async () => {
            const altPdf = await loadAltPdf('embedded')
            return withFreshPage(altPdf, pageNumber, (p) => renderPageContentOnly(p, scale, canvasLimits, 'print'))
          }
        }
      ]
    : []

  let strategies
  if (lightMode) {
    strategies = [
      { id: 'direct-print', tier: 1, run: () => runOnPage((p) => renderPageDirect(p, scale, canvasLimits, 'print')) },
      { id: 'overlay', tier: 1, run: () => renderContentWithStampOverlay(pdf, pageNumber, scale, canvasLimits, 'print') }
    ]
  } else if (isInvoiceLike) {
    // 电子发票：优先 direct-print（快且不乱码），必要时再叠公章
    strategies = [
      defaultStrategies[1],
      defaultStrategies[0]
    ]
  } else if (useCertLastResort) {
    // 离职证明：先路径渲染，最后 fillText 兜底
    strategies = [
      defaultStrategies[0],
      defaultStrategies[1],
      defaultStrategies[2],
      embeddedStrategies[1],
      ...defaultStrategies.slice(3),
      embeddedStrategies[2]
    ].filter(Boolean)
  } else {
    strategies = [...defaultStrategies, ...embeddedStrategies].filter(Boolean)
  }

  if (useCertLastResort) {
    strategies.push({
      id: 'cert-last-resort',
      tier: 99,
      fillTextMode: true,
      run: () => renderCertificateLastResort(pdf, pageNumber, scale, canvasLimits, 'print')
    })
  }

  const trySave = async (rendered, strategyId, skipBlankCheck = false) => {
    const filePath = await saveRenderedCanvas(rendered.canvas, pageNumber, jpegQuality, {
      ctx: rendered.ctx,
      width: rendered.width,
      height: rendered.height,
      skipBlankCheck
    })
    releaseOffscreenCanvas(rendered.canvas)
    if (bestCanvas && bestCanvas !== rendered.canvas) {
      releaseOffscreenCanvas(bestCanvas)
    }
    bestCanvas = null
    console.info(`page ${pageNumber} saved via ${strategyId}`)
    return filePath
  }

  for (const { id, tier, fillTextMode, run } of strategies) {
    if (overBudget()) break
    if (sawBlack && id === 'composite') continue

    let canvas = null
    try {
      const rendered = await runStrategy(id, run)
      canvas = rendered.canvas
      const { ctx, width, height } = rendered
      const verdict = evaluateRenderedPage(ctx, width, height, {
        relaxed: relaxedEval,
        fillTextMode: !!fillTextMode
      })

      if (verdict.reason === 'black') sawBlack = true

      if (verdict.quality > bestQuality || (verdict.quality === bestQuality && tier < (strategies.find((s) => s.id === bestStrategyId)?.tier || 99))) {
        if (bestCanvas && bestCanvas !== canvas) {
          releaseOffscreenCanvas(bestCanvas)
        }
        bestQuality = verdict.quality
        best = rendered
        bestCanvas = canvas
        bestStrategyId = id
        canvas = null
      }

      if (verdict.ok && (tier <= 2 || fillTextMode)) {
        return await trySave(rendered, id, !!fillTextMode)
      }

      lastError = new Error(
        verdict.reason === 'stamp-only'
          ? `第 ${pageNumber} 页内容不完整（可能仅渲染了公章）`
          : `第 ${pageNumber} 页渲染结果为空`
      )
    } catch (e) {
      lastError = e
      const errMsg = (e && e.message) || ''
      if (errMsg.includes('黑图')) sawBlack = true
      if (errMsg.includes('skip alt pdf')) continue
    } finally {
      if (canvas) releaseOffscreenCanvas(canvas)
    }
  }

  if (
    best &&
    bestCanvas &&
    !isCanvasMostlyBlack(best.ctx, best.width, best.height) &&
    (hasMainBodyContent(best.ctx, best.width, best.height) || bestQuality >= 0.004)
  ) {
    return await trySave(best, bestStrategyId || 'best', bestStrategyId === 'cert-last-resort')
  }
  if (bestCanvas) {
    releaseOffscreenCanvas(bestCanvas)
  }

  throw lastError || new Error(`第 ${pageNumber} 页渲染失败`)
}

export async function renderPageToTempFile(pdf, pageNumber, scale = 1.5, options = {}) {
  // #ifdef MP-WEIXIN
  const lightMode = (options.pageCount || 1) > 1
  const scales = lightMode
    ? [scale, Math.round(scale * 0.85 * 100) / 100]
    : [scale, Math.round(scale * 0.68 * 100) / 100, 1.35].filter(
        (s, i, arr) => s >= 1.1 && arr.indexOf(s) === i
      )

  let lastError = null
  for (const tryScale of scales) {
    if (tryScale < 0.6) continue
    try {
      return await renderPageOnce(pdf, pageNumber, tryScale, { ...options, lightMode })
    } catch (e) {
      lastError = e
      console.warn(`page ${pageNumber} render scale=${tryScale}`, e)
    }
  }

  if (!lightMode && scale > 0.72) {
    try {
      return await renderPageOnce(pdf, pageNumber, Math.round(scale * 0.82 * 100) / 100, {
        ...options,
        lightMode: true
      })
    } catch (e) {
      lastError = e
    }
  }

  throw lastError || new Error(`第 ${pageNumber} 页渲染失败`)
  // #endif

  // #ifndef MP-WEIXIN
  return withFreshPage(pdf, pageNumber, async (page) => {
    const limits = options.canvasLimits || getCanvasLimits('normal', 1)
    const viewport = getSafeViewport(page, scale, limits)
    const { width, height } = getViewportPixelSize(viewport)
    return new Promise((resolve, reject) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      page
        .render({ canvasContext: ctx, viewport, intent: 'print', annotationMode: 1 })
        .promise.then(() => {
          const base64 = canvas.toDataURL('image/png').split(',')[1]
          const fs = uni.getFileSystemManager()
          const filePath = `${uni.env.USER_DATA_PATH}/pdf_page_${Date.now()}.png`
          fs.writeFile({
            filePath,
            data: base64,
            encoding: 'base64',
            success: () => resolve(filePath),
            fail: reject
          })
        })
        .catch(reject)
    })
  })
  // #endif
}

export async function convertPdfToImages(arrayBuffer, options = {}) {
  const {
    scale = 1.5,
    pageIndexes = null,
    onProgress,
    jpegQuality = 0.88,
    qualityTier = 'normal'
  } = options
  let pdf

  try {
    pdf = await loadPdfDocument(arrayBuffer)
  } catch (e) {
    console.error('PDF parse error', e)
    throw new Error(e.message || 'PDF 解析失败，请检查文件是否损坏')
  }

  const total = pdf.numPages
  const indexes =
    pageIndexes && pageIndexes.length
      ? pageIndexes.filter((n) => n >= 1 && n <= total)
      : Array.from({ length: total }, (_, i) => i + 1)

  if (!indexes.length) {
    clearPdfDocumentCache()
    throw new Error('没有可导出的页面')
  }

  const maxPages = LIMITS.PDF_MAX_EXPORT_PAGES || 12
  if (indexes.length > maxPages) {
    clearPdfDocumentCache()
    throw new Error(`一次最多导出 ${maxPages} 页，请指定页码或分批转换`)
  }

  const batchMode = indexes.length > 1
  const canvasLimits = getCanvasLimits(qualityTier, indexes.length)
  const effectiveScale = batchMode ? Math.min(scale, 2) : scale
  let embeddedImages = null
  const getEmbeddedImages = () => {
    if (!embeddedImages) {
      embeddedImages = extractEmbeddedImages(arrayBuffer)
    }
    return embeddedImages
  }

  const paths = []
  try {
    for (let i = 0; i < indexes.length; i++) {
      const num = indexes[i]
      const progress = { current: i + 1, total: indexes.length, page: num }

      if (onProgress) onProgress({ ...progress, phase: 'render' })
      let saved = false
      let lastRenderError = null
      try {
        paths.push(
          await renderPageToTempFile(pdf, num, effectiveScale, {
            jpegQuality,
            canvasLimits,
            pageCount: indexes.length,
            arrayBuffer,
            onProgress
          })
        )
        saved = true
      } catch (e) {
        lastRenderError = e
        console.warn(`page ${num} render failed`, e)
      }

      if (!saved) {
        const { all, jpegs, pngs } = getEmbeddedImages()
        const chunk =
          pickLargestImage(all, num, total) ||
          pickLargestImage(jpegs, num, total) ||
          pickLargestImage(pngs, num, total)
        if (chunk && chunk.length > (indexes.length === 1 ? 512 : 2048)) {
          const ext = chunk[0] === 0x89 ? 'png' : 'jpg'
          paths.push(await writeImageBytesToTemp(chunk, num, ext))
          saved = true
        }
      }

      if (!saved) {
        throw new Error(formatPageConvertError(num, lastRenderError))
      }

      await new Promise((resolve) => setTimeout(resolve, batchMode ? 280 : 150))
    }

    return { paths, totalPages: total }
  } finally {
    clearPdfDocumentCache()
  }
}
