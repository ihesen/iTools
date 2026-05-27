import { saveArrayBuffer } from '@/utils/file.js'
import { buildImagesPdf } from './simpleImagePdf.js'

/**
 * 图片转 PDF（无 npm 依赖）
 */
export async function convertImagesToPdf(imagePaths, pageSize) {
  if (!imagePaths || !imagePaths.length) {
    throw new Error('请先上传图片')
  }
  const buffer = await buildImagesPdf(imagePaths, pageSize)
  const fileName = `images_${Date.now()}.pdf`
  const filePath = await saveArrayBuffer(buffer, fileName)
  return { filePath, buffer, pageCount: imagePaths.length }
}
