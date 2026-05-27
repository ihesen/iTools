/**
 * 轻量图片转 PDF（无第三方 npm，适配微信小程序分包）
 */
import { readFileAsBase64 } from '@/utils/file.js'

const MM_TO_PT = 72 / 25.4

export function mmToPt(mm) {
  return mm * MM_TO_PT
}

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

export function uint8ToBinaryString(bytes) {
  let s = ''
  const chunk = 8192
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
  }
  return s
}

function imagePathToJpegBytes(filePath) {
  return new Promise((resolve, reject) => {
    uni.getImageInfo({
      src: filePath,
      success: (info) => {
        const w = info.width
        const h = info.height
        // #ifdef MP-WEIXIN
        const canvas = wx.createOffscreenCanvas({ type: '2d', width: w, height: h })
        const ctx = canvas.getContext('2d')
        const img = canvas.createImage()
        img.onload = () => {
          ctx.fillStyle = '#FFFFFF'
          ctx.fillRect(0, 0, w, h)
          ctx.drawImage(img, 0, 0, w, h)
          const dataUrl = canvas.toDataURL('image/jpeg', 0.92)
          const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '')
          resolve({ bytes: base64ToUint8Array(base64), width: w, height: h })
        }
        img.onerror = () => reject(new Error('图片加载失败'))
        img.src = filePath
        // #endif
      },
      fail: reject
    })
  })
}

export function assemblePdf(pages, pageW, pageH) {
  const objects = []
  const catalogObj = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'
  objects.push(catalogObj)

  const pageRefs = []
  let nextId = 3

  pages.forEach((page) => {
    const imgW = page.width
    const imgH = page.height
    const scale = Math.min(pageW / imgW, pageH / imgH)
    const drawW = imgW * scale
    const drawH = imgH * scale
    const tx = (pageW - drawW) / 2
    const ty = (pageH - drawH) / 2

    const imageId = nextId++
    const contentId = nextId++
    const pageId = nextId++

    objects.push(
      `${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n${uint8ToBinaryString(page.bytes)}\nendstream\nendobj\n`
    )
    const contentStr = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${tx.toFixed(2)} ${ty.toFixed(2)} cm\n/Im1 Do\nQ\n`
    objects.push(
      `${contentId} 0 obj\n<< /Length ${contentStr.length} >>\nstream\n${contentStr}\nendstream\nendobj\n`
    )
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Contents ${contentId} 0 R /Resources << /ProcSet [/PDF /ImageC] /XObject << /Im1 ${imageId} 0 R >> >> >>\nendobj\n`
    )
    pageRefs.push(`${pageId} 0 R`)
  })

  const pagesObj = `2 0 obj\n<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${pageRefs.length} >>\nendobj\n`
  objects.splice(1, 0, pagesObj)

  const totalObjs = nextId - 1
  let pdf = '%PDF-1.4\n'
  const offsets = [0]

  objects.forEach((obj) => {
    offsets.push(pdf.length)
    pdf += obj
  })

  const xrefPos = pdf.length
  pdf += `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= totalObjs; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`

  const buf = new ArrayBuffer(pdf.length)
  const view = new Uint8Array(buf)
  for (let i = 0; i < pdf.length; i++) view[i] = pdf.charCodeAt(i) & 0xff
  return buf
}

export async function buildImagesPdf(imagePaths, pageSize) {
  const pages = []
  const pageW = mmToPt(pageSize.width)
  const pageH = mmToPt(pageSize.height)

  for (const path of imagePaths) {
    const isPng = /\.png$/i.test(path)
    if (isPng) {
      pages.push(await imagePathToJpegBytes(path))
    } else {
      const base64 = await readFileAsBase64(path)
      const bytes = base64ToUint8Array(base64)
      const info = await new Promise((resolve, reject) => {
        uni.getImageInfo({ src: path, success: resolve, fail: reject })
      })
      pages.push({ bytes, width: info.width, height: info.height })
    }
  }

  return assemblePdf(pages, pageW, pageH)
}
