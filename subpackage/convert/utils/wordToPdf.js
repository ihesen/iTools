import { saveArrayBuffer } from '@/utils/file.js'
import { extractDocxContent, isDocxBuffer } from './simpleDocx.js'
import { buildDocxPdf } from './simpleTextPdf.js'

/**
 * Word(docx) 转 PDF（文本 + 内嵌图片，纯文本排版）
 */
export async function convertWordToPdf(arrayBuffer) {
  if (!isDocxBuffer(arrayBuffer)) {
    throw new Error('文件格式不支持，请上传 docx 格式文件')
  }

  let blocks = []
  try {
    blocks = await extractDocxContent(arrayBuffer)
  } catch (e) {
    throw new Error(e.message || 'Word 解析失败')
  }

  const buffer = await buildDocxPdf(blocks)
  const fileName = `word_${Date.now()}.pdf`
  const filePath = await saveArrayBuffer(buffer, fileName)
  return { filePath, buffer }
}
