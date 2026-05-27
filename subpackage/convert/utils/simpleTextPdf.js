/**
 * 文本 / 图文块转 PDF（Canvas 绘制，再嵌入 PDF 页面）
 */
import { assemblePdf, mmToPt } from './simpleImagePdf.js'

const PAGE_W_PX = 1190
const PAGE_H_PX = 1684
const MARGIN_PX = 72
const FONT_SIZE = 28
const LINE_HEIGHT = 40
const MAX_WIDTH_PX = PAGE_W_PX - MARGIN_PX * 2
const MAX_IMAGE_H_PX = PAGE_H_PX - MARGIN_PX * 2

function base64ToUint8Array(base64) {
  // #ifdef MP-WEIXIN
  return new Uint8Array(wx.base64ToArrayBuffer(base64))
  // #endif
  // #ifndef MP-WEIXIN
  const binary = atob(base64)
  const arr = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) arr[i] = binary.charCodeAt(i)
  return arr
  // #endif
}

function uint8ToBase64(bytes) {
  // #ifdef MP-WEIXIN
  return wx.arrayBufferToBase64(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  // #endif
  // #ifndef MP-WEIXIN
  let s = ''
  const step = 8192
  for (let i = 0; i < bytes.length; i += step) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + step, bytes.length)))
  }
  return btoa(s)
  // #endif
}

function wrapLines(ctx, text) {
  const lines = []
  const paragraphs = (text || '').split(/\n/)
  paragraphs.forEach((p) => {
    if (!p.trim()) {
      lines.push('')
      return
    }
    let line = ''
    for (const ch of p) {
      const next = line + ch
      if (line && ctx.measureText(next).width > MAX_WIDTH_PX) {
        lines.push(line)
        line = ch
      } else {
        line = next
      }
    }
    if (line) lines.push(line)
  })
  return lines.length ? lines : [' ']
}

function chunkLines(lines) {
  const perPage = Math.max(1, Math.floor((PAGE_H_PX - MARGIN_PX * 2) / LINE_HEIGHT))
  const chunks = []
  for (let i = 0; i < lines.length; i += perPage) {
    chunks.push(lines.slice(i, i + perPage))
  }
  if (!chunks.length) chunks.push([' '])
  return chunks
}

function renderPageToJpeg(lines) {
  const canvas = wx.createOffscreenCanvas({ type: '2d', width: PAGE_W_PX, height: PAGE_H_PX })
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, PAGE_W_PX, PAGE_H_PX)
  ctx.fillStyle = '#000000'
  ctx.font = `${FONT_SIZE}px sans-serif`
  ctx.textBaseline = 'top'
  let y = MARGIN_PX
  lines.forEach((line) => {
    if (line) ctx.fillText(line, MARGIN_PX, y)
    y += LINE_HEIGHT
  })
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92)
  const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '')
  return {
    bytes: base64ToUint8Array(base64),
    width: PAGE_W_PX,
    height: PAGE_H_PX
  }
}

function appendTextPages(pages, ctx, text) {
  if (!text || !text.trim()) return
  const lines = wrapLines(ctx, text)
  const chunks = chunkLines(lines)
  chunks.forEach((chunk) => {
    pages.push(renderPageToJpeg(chunk))
  })
}

function imageBytesToJpegPage(bytes, mime) {
  const fs = uni.getFileSystemManager()
  const ext = mime === 'image/png' ? 'png' : 'jpg'
  const tempPath = `${wx.env.USER_DATA_PATH}/docx_img_${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`

  return new Promise((resolve, reject) => {
    fs.writeFile({
      filePath: tempPath,
      data: uint8ToBase64(bytes),
      encoding: 'base64',
      success: () => {
        uni.getImageInfo({
          src: tempPath,
          success: (info) => {
            let w = info.width
            let h = info.height
            if (!w || !h) {
              reject(new Error('图片尺寸无效'))
              return
            }
            const scale = Math.min(1, MAX_WIDTH_PX / w, MAX_IMAGE_H_PX / h)
            w = Math.max(1, Math.floor(w * scale))
            h = Math.max(1, Math.floor(h * scale))

            const canvas = wx.createOffscreenCanvas({ type: '2d', width: PAGE_W_PX, height: PAGE_H_PX })
            const ctx = canvas.getContext('2d')
            ctx.fillStyle = '#FFFFFF'
            ctx.fillRect(0, 0, PAGE_W_PX, PAGE_H_PX)
            const img = canvas.createImage()
            img.onload = () => {
              const x = MARGIN_PX + (MAX_WIDTH_PX - w) / 2
              const y = MARGIN_PX
              ctx.drawImage(img, x, y, w, h)
              const dataUrl = canvas.toDataURL('image/jpeg', 0.92)
              const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '')
              resolve({
                bytes: base64ToUint8Array(base64),
                width: PAGE_W_PX,
                height: PAGE_H_PX
              })
            }
            img.onerror = () => reject(new Error('文档内图片加载失败'))
            img.src = tempPath
          },
          fail: () => reject(new Error('无法读取文档内图片'))
        })
      },
      fail: () => reject(new Error('无法写入临时图片'))
    })
  })
}

/** 将纯文本生成 PDF（支持中文） */
export async function buildTextPdf(text) {
  return buildDocxPdf([{ type: 'text', text }])
}

/**
 * 将 docx 内容块生成 PDF（文本 + 图片，顺序与 Word 一致）
 * @param {Array<{type:'text',text:string}|{type:'image',bytes:Uint8Array,mime:string}>} blocks
 */
export async function buildDocxPdf(blocks) {
  const pageW = mmToPt(210)
  const pageH = mmToPt(297)

  // #ifdef MP-WEIXIN
  const probe = wx.createOffscreenCanvas({ type: '2d', width: 10, height: 10 })
  const probeCtx = probe.getContext('2d')
  probeCtx.font = `${FONT_SIZE}px sans-serif`

  const pages = []
  let textBuf = ''

  const flushText = () => {
    if (!textBuf.trim()) {
      textBuf = ''
      return
    }
    appendTextPages(pages, probeCtx, textBuf)
    textBuf = ''
  }

  for (const block of blocks) {
    if (block.type === 'text') {
      textBuf += (textBuf ? '\n' : '') + block.text
    } else if (block.type === 'image' && block.bytes && block.bytes.length) {
      flushText()
      pages.push(await imageBytesToJpegPage(block.bytes, block.mime || 'image/jpeg'))
    }
  }
  flushText()

  if (!pages.length) {
    pages.push(renderPageToJpeg([' ']))
  }

  return assemblePdf(pages, pageW, pageH)
  // #endif

  // #ifndef MP-WEIXIN
  throw new Error('请在微信小程序中使用 Word 转 PDF')
  // #endif
}
