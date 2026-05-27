/**
 * 图片处理工具类 — 全部在本地完成，不上传服务器
 * 依赖页面内隐藏的 canvas 节点（canvas-id）
 */
import { CANVAS_ID } from './constants.js'

/**
 * 选择图片（使用原图，便于与相册文件大小一致）
 * 弹出菜单：相册 / 微信会话 / 拍照
 * @returns {Promise<Array<{ path: string, size: number }>>}
 */
export function chooseImages(count = 9) {
	return new Promise((resolve, reject) => {
		uni.showActionSheet({
			itemList: ['从相册选择', '从微信会话选取', '拍照'],
			success: (res) => {
				const run = async () => {
					try {
						if (res.tapIndex === 0) {
							resolve(await chooseFromAlbum(count))
						} else if (res.tapIndex === 1) {
							resolve(await chooseFromWeChatChat(count))
						} else if (res.tapIndex === 2) {
							resolve(await chooseFromCamera())
						}
					} catch (e) {
						reject(e)
					}
				}
				run()
			},
			fail: (err) => reject(normalizeError(err, '选择图片失败'))
		})
	})
}

async function buildImageList(paths, tempFiles = []) {
	const list = []
	for (let i = 0; i < paths.length; i++) {
		const path = paths[i]
		let size = tempFiles[i] && tempFiles[i].size ? tempFiles[i].size : 0
		if (!size) size = await getFileSize(path)
		list.push({ path, size })
	}
	return list
}

function chooseFromAlbum(count) {
	return new Promise((resolve, reject) => {
		uni.chooseImage({
			count,
			sizeType: ['original'],
			sourceType: ['album'],
			success: async (res) => {
				try {
					resolve(await buildImageList(res.tempFilePaths || [], res.tempFiles || []))
				} catch (e) {
					reject(e)
				}
			},
			fail: (err) => reject(normalizeError(err, '选择图片失败'))
		})
	})
}

function chooseFromCamera() {
	return new Promise((resolve, reject) => {
		uni.chooseImage({
			count: 1,
			sizeType: ['original'],
			sourceType: ['camera'],
			success: async (res) => {
				try {
					resolve(await buildImageList(res.tempFilePaths || [], res.tempFiles || []))
				} catch (e) {
					reject(e)
				}
			},
			fail: (err) => reject(normalizeError(err, '拍照失败'))
		})
	})
}

function chooseFromWeChatChat(count) {
	return new Promise((resolve, reject) => {
		// #ifdef MP-WEIXIN
		uni.chooseMessageFile({
			count,
			type: 'image',
			success: async (res) => {
				try {
					const tempFiles = res.tempFiles || []
					const paths = tempFiles.map((f) => f.path)
					resolve(await buildImageList(paths, tempFiles))
				} catch (e) {
					reject(e)
				}
			},
			fail: (err) => reject(normalizeError(err, '从微信会话选取失败'))
		})
		// #endif
		// #ifndef MP-WEIXIN
		uni.showToast({ title: '请在微信小程序中使用', icon: 'none' })
		reject(new Error('用户取消操作'))
		// #endif
	})
}

/**
 * 获取图片信息
 * @param {string} src
 */
export function getImageInfo(src) {
	return new Promise((resolve, reject) => {
		uni.getImageInfo({
			src,
			success: resolve,
			fail: (err) => reject(normalizeError(err, '读取图片信息失败'))
		})
	})
}

/**
 * 获取本地文件大小（字节）
 * @param {string} filePath
 */
export function getFileSize(filePath) {
	return new Promise((resolve) => {
		const fs = uni.getFileSystemManager()
		fs.getFileInfo({
			filePath,
			success: (res) => resolve(res.size || 0),
			fail: () => resolve(0)
		})
	})
}

/**
 * 格式化文件大小显示
 * @param {number} bytes
 */
/** 与系统相册常见的十进制显示一致（1 KB = 1000 B） */
export function formatFileSize(bytes) {
	if (!bytes || bytes <= 0) return '0 B'
	const units = ['B', 'KB', 'MB', 'GB']
	let i = 0
	let size = bytes
	while (size >= 1000 && i < units.length - 1) {
		size /= 1000
		i++
	}
	return `${size.toFixed(i === 0 ? 0 : 2)} ${units[i]}`
}

/**
 * 使用 uni.compressImage 压缩（微信小程序原生能力）
 * @param {string} src
 * @param {number} quality 1-100
 */
export function compressByNative(src, quality = 80, sizeOpts = {}) {
	return new Promise((resolve, reject) => {
		const q = Math.max(1, Math.min(100, quality))
		// #ifdef MP-WEIXIN
		const params = {
			src,
			quality: q,
			success: (res) => resolve(res.tempFilePath),
			fail: (err) => reject(normalizeError(err, '压缩失败'))
		}
		if (sizeOpts.compressedWidth > 0) {
			params.compressedWidth = Math.round(sizeOpts.compressedWidth)
		}
		if (sizeOpts.compressedHeight > 0) {
			params.compressedHeight = Math.round(sizeOpts.compressedHeight)
		}
		uni.compressImage(params)
		// #endif
		// #ifndef MP-WEIXIN
		canvasExport(src, {
			quality: q / 100,
			fileType: 'jpg',
			componentInstance: sizeOpts.componentInstance || null
		})
			.then(resolve)
			.catch(reject)
		// #endif
	})
}

/**
 * 压缩图片：可选缩放 + 质量
 * @param {string} src
 * @param {object} options
 * @param {number} options.quality 0-100
 * @param {number} options.scale 0-100 百分比
 * @param {string} options.canvasId
 * @param {object} options.componentInstance 页面实例 this
 */
const CANVAS_MAX_SIDE = 4096

function isJpegSource(src, info) {
	const type = String((info && info.type) || '').toLowerCase()
	if (type === 'jpeg' || type === 'jpg') return true
	if (type === 'png' || type === 'webp' || type === 'gif' || type === 'bmp') return false
	// 微信临时路径常无后缀，且多为 JPG
	if (!type && src && !/\.(png|webp|gif|bmp)$/i.test(src)) return true
	return /\.jpe?g$/i.test(src || '')
}

function clampCanvasDimensions(width, height) {
	let w = Math.max(1, Math.round(width))
	let h = Math.max(1, Math.round(height))
	if (w <= CANVAS_MAX_SIDE && h <= CANVAS_MAX_SIDE) return { width: w, height: h }
	const ratio = Math.min(CANVAS_MAX_SIDE / w, CANVAS_MAX_SIDE / h)
	w = Math.round(w * ratio)
	h = Math.round(h * ratio)
	return { width: w, height: h }
}

async function isValidImageFile(path) {
	if (!path) return false
	const size = await getFileSize(path)
	if (size < 200) return false
	try {
		const info = await getImageInfo(path)
		return info.width > 0 && info.height > 0
	} catch {
		return false
	}
}

function canvasDrawDelay(width, height) {
	const pixels = width * height
	if (pixels > 3000000) return 400
	if (pixels > 1000000) return 300
	return 200
}

/**
 * 若压缩后体积未减小，逐步降低质量；仍更大则保留较小文件
 */
async function pickSmallerFile(src, candidatePath, originSize, options) {
	const candidateSize = await getFileSize(candidatePath)
	if (!originSize || candidateSize < originSize) {
		return { path: candidatePath, keptOriginal: false }
	}

	const info = await getImageInfo(src)
	const scaleRatio = Math.max(0.01, Math.min(1, (options.scale || 100) / 100))
	const targetW = Math.max(1, Math.round(info.width * scaleRatio))
	const needResize = (options.scale || 100) < 100
	const sizeOpts = needResize ? { compressedWidth: targetW } : {}

	let bestPath = candidatePath
	let bestSize = candidateSize

	if (isJpegSource(src, info)) {
		for (let q = options.quality - 15; q >= 25; q -= 15) {
			try {
				const p = await compressByNative(src, q, {
					compressedWidth: sizeOpts.compressedWidth,
					compressedHeight: sizeOpts.compressedHeight,
					componentInstance: options.componentInstance
				})
				const s = await getFileSize(p)
				if (s < bestSize) {
					bestPath = p
					bestSize = s
				}
				if (s < originSize) {
					return { path: bestPath, keptOriginal: false }
				}
			} catch (_) {
				break
			}
		}
	} else if (options.canvasId && options.componentInstance) {
		const targetH = Math.max(1, Math.round(info.height * scaleRatio))
		for (let q = options.quality - 15; q >= 25; q -= 15) {
			try {
				const p = await canvasProcess({
					src,
					destWidth: targetW,
					destHeight: targetH,
					crop: null,
					quality: q / 100,
					fileType: 'jpg',
					canvasId: options.canvasId,
					componentInstance: options.componentInstance
				})
				const s = await getFileSize(p)
				if (s < bestSize) {
					bestPath = p
					bestSize = s
				}
				if (s < originSize) {
					return { path: bestPath, keptOriginal: false }
				}
			} catch (_) {
				break
			}
		}
	}

	if (originSize <= bestSize) {
		return { path: src, keptOriginal: true }
	}
	return { path: bestPath, keptOriginal: false }
}

/**
 * 压缩图片：可选缩放 + 质量（避免 canvas + 原生重复压缩）
 */
export async function compressImage(src, options = {}) {
	const {
		quality = 80,
		scale = 100,
		canvasId = CANVAS_ID,
		componentInstance
	} = options

	const originSize = await getFileSize(src)
	const info = await getImageInfo(src)
	const scaleRatio = Math.max(0.01, Math.min(1, scale / 100))
	const scaled = clampCanvasDimensions(
		info.width * scaleRatio,
		info.height * scaleRatio
	)
	const targetW = scaled.width
	const targetH = scaled.height
	const needResize = scale < 100 || targetW < info.width || targetH < info.height
	const jpeg = isJpegSource(src, info)

	let resultPath = src

	const canvasOpts = {
		src,
		destWidth: targetW,
		destHeight: targetH,
		crop: null,
		quality: quality / 100,
		fileType: 'jpg',
		canvasId,
		componentInstance
	}

	// #ifdef MP-WEIXIN
	if (jpeg) {
		const sizeOpts = needResize ? { compressedWidth: targetW } : {}
		resultPath = await compressByNative(src, quality, sizeOpts)
		if (!(await isValidImageFile(resultPath))) {
			resultPath = await canvasProcess(canvasOpts)
		}
	} else {
		// PNG 等：微信 compressImage 的 quality 对非 JPG 几乎无效，需 canvas 转 JPG
		resultPath = await canvasProcess(canvasOpts)
	}
	// #endif

	// #ifndef MP-WEIXIN
	if (needResize) {
		resultPath = await canvasProcess(canvasOpts)
	} else {
		resultPath = await compressByNative(src, quality, { componentInstance })
		if (!(await isValidImageFile(resultPath))) {
			resultPath = await canvasProcess(canvasOpts)
		}
	}
	// #endif

	return pickSmallerFile(src, resultPath, originSize, {
		quality,
		scale,
		canvasId,
		componentInstance
	})
}

/**
 * 修改尺寸 / 裁剪
 * @param {string} src
 * @param {object} options
 * @param {number} options.destWidth
 * @param {number} options.destHeight
 * @param {object|null} options.crop { sx, sy, sWidth, sHeight } 源图裁剪区域
 */
export function resizeImage(src, options = {}) {
	const {
		destWidth,
		destHeight,
		crop = null,
		quality = 0.92,
		fileType = 'jpg',
		canvasId = CANVAS_ID,
		componentInstance
	} = options

	if (!destWidth || !destHeight) {
		return Promise.reject(new Error('目标宽高无效'))
	}

	return canvasProcess({
		src,
		destWidth,
		destHeight,
		crop,
		quality,
		fileType,
		canvasId,
		componentInstance
	})
}

/**
 * 格式转换
 * @param {string} src
 * @param {'jpg'|'png'|'jpeg'} fileType
 * @returns {Promise<{ path: string, format: string }>}
 */
export function convertFormat(src, fileType = 'jpg', options = {}) {
	const {
		quality = 0.9,
		canvasId = CANVAS_ID,
		canvas2dId = 'convertCanvas2d',
		componentInstance
	} = options

	// #ifdef MP-WEIXIN
	return convertFormatByCanvas2d(src, fileType, {
		quality,
		canvas2dId,
		componentInstance
	})
	// #endif

	return getImageInfo(src)
		.then((info) =>
			canvasProcess({
				src,
				destWidth: info.width,
				destHeight: info.height,
				crop: null,
				quality,
				fileType,
				canvasId,
				componentInstance
			})
		)
		.then((path) => ({ path, format: normalizeFormat(fileType, path) }))
}

/**
 * Canvas 2D 导出（支持 JPG / PNG / JPEG）
 */
export function convertFormatByCanvas2d(src, fileType = 'jpg', options = {}) {
	const { quality = 0.9, canvas2dId = 'convertCanvas2d', componentInstance } = options
	const mime = getMimeType(fileType)
	const ext = getFileExt(fileType)

	return getImageInfo(src).then(
		(info) =>
			new Promise((resolve, reject) => {
				if (!componentInstance) {
					reject(new Error('缺少页面实例，无法初始化 Canvas'))
					return
				}

				const query = uni.createSelectorQuery().in(componentInstance)
				query
					.select(`#${canvas2dId}`)
					.fields({ node: true, size: true })
					.exec((res) => {
						const canvas = res && res[0] && res[0].node
						if (!canvas) {
							reject(new Error('Canvas 2D 初始化失败，请重试'))
							return
						}

						const ctx = canvas.getContext('2d')
						const w = info.width
						const h = info.height
						canvas.width = w
						canvas.height = h

						if (fileType === 'jpg' || fileType === 'jpeg') {
							ctx.fillStyle = '#ffffff'
							ctx.fillRect(0, 0, w, h)
						} else {
							ctx.clearRect(0, 0, w, h)
						}

						const img = canvas.createImage()
						img.onload = () => {
							ctx.drawImage(img, 0, 0, w, h)
							let dataUrl = ''
							try {
								dataUrl = canvas.toDataURL(mime, quality)
							} catch (e) {
								reject(new Error('图片导出失败'))
								return
							}

							writeDataUrlToFile(dataUrl, ext)
								.then((path) =>
									resolve({ path, format: normalizeFormat(fileType, path) })
								)
								.catch(reject)
						}
						img.onerror = () => reject(new Error('图片加载失败'))
						img.src = src
					})
			})
	)
}

/**
 * Canvas 绘制并导出临时文件
 */
function canvasProcess({
	src,
	destWidth,
	destHeight,
	crop,
	quality,
	fileType,
	canvasId,
	componentInstance
}) {
	return new Promise(async (resolve, reject) => {
		try {
			const info = await getImageInfo(src)
			const ctx = uni.createCanvasContext(canvasId, componentInstance)

			const sx = crop ? crop.sx : 0
			const sy = crop ? crop.sy : 0
			const sWidth = crop ? crop.sWidth : info.width
			const sHeight = crop ? crop.sHeight : info.height

			ctx.clearRect(0, 0, destWidth, destHeight)
			if (fileType === 'jpg' || fileType === 'jpeg') {
				ctx.setFillStyle('#ffffff')
				ctx.fillRect(0, 0, destWidth, destHeight)
			}

			ctx.drawImage(src, sx, sy, sWidth, sHeight, 0, 0, destWidth, destHeight)

			const delay = canvasDrawDelay(destWidth, destHeight)
			ctx.draw(false, () => {
				setTimeout(() => {
					exportCanvas(canvasId, {
						width: destWidth,
						height: destHeight,
						destWidth,
						destHeight,
						quality,
						fileType,
						componentInstance
					})
						.then(resolve)
						.catch(reject)
				}, delay)
			})
		} catch (e) {
			reject(e)
		}
	})
}

/**
 * 仅导出（不缩放）
 */
function canvasExport(src, { quality, fileType, componentInstance, canvasId = CANVAS_ID }) {
	return getImageInfo(src).then((info) =>
		canvasProcess({
			src,
			destWidth: info.width,
			destHeight: info.height,
			crop: null,
			quality,
			fileType,
			canvasId,
			componentInstance
		})
	)
}

function exportCanvas(canvasId, opts) {
	const {
		width,
		height,
		destWidth,
		destHeight,
		quality = 0.9,
		fileType = 'jpg',
		componentInstance
	} = opts

	return new Promise((resolve, reject) => {
		const params = {
			canvasId,
			x: 0,
			y: 0,
			width,
			height,
			destWidth,
			destHeight,
			fileType,
			quality,
			success: (res) => resolve(res.tempFilePath),
			fail: (err) => {
				reject(normalizeError(err, '导出图片失败'))
			}
		}
		if (componentInstance) {
			uni.canvasToTempFilePath(params, componentInstance)
		} else {
			uni.canvasToTempFilePath(params)
		}
	})
}

/**
 * 计算居中裁剪区域（cover 模式）
 */
export function calcCenterCrop(srcWidth, srcHeight, targetWidth, targetHeight) {
	const srcRatio = srcWidth / srcHeight
	const targetRatio = targetWidth / targetHeight
	let sWidth, sHeight, sx, sy

	if (srcRatio > targetRatio) {
		sHeight = srcHeight
		sWidth = srcHeight * targetRatio
		sx = (srcWidth - sWidth) / 2
		sy = 0
	} else {
		sWidth = srcWidth
		sHeight = srcWidth / targetRatio
		sx = 0
		sy = (srcHeight - sHeight) / 2
	}

	return {
		sx: Math.round(sx),
		sy: Math.round(sy),
		sWidth: Math.round(sWidth),
		sHeight: Math.round(sHeight)
	}
}

function getMimeType(fileType) {
	const map = {
		jpg: 'image/jpeg',
		jpeg: 'image/jpeg',
		png: 'image/png'
	}
	return map[fileType] || 'image/jpeg'
}

function getFileExt(fileType) {
	if (fileType === 'jpeg') return 'jpeg'
	if (fileType === 'jpg') return 'jpg'
	return fileType || 'jpg'
}

function normalizeFormat(fileType, filePath) {
	if (filePath && /\.jpeg$/i.test(filePath)) return 'jpeg'
	if (filePath && /\.png$/i.test(filePath)) return 'png'
	if (filePath && /\.jpe?g$/i.test(filePath)) return 'jpg'
	if (fileType === 'jpeg') return 'jpeg'
	return fileType || 'jpg'
}

/** 将 dataURL 写入用户目录临时文件 */
function writeDataUrlToFile(dataUrl, ext) {
	const base64 = (dataUrl || '').replace(/^data:image\/[^;]+;base64,/, '')
	if (!base64) {
		return Promise.reject(new Error('图片数据为空'))
	}
	const filePath = `${getUserDataPath()}/convert_${Date.now()}.${ext}`
	return new Promise((resolve, reject) => {
		uni.getFileSystemManager().writeFile({
			filePath,
			data: base64,
			encoding: 'base64',
			success: () => resolve(filePath),
			fail: (err) => reject(normalizeError(err, '写入临时文件失败'))
		})
	})
}

function getUserDataPath() {
	// #ifdef MP-WEIXIN
	if (typeof wx !== 'undefined' && wx.env && wx.env.USER_DATA_PATH) {
		return wx.env.USER_DATA_PATH
	}
	// #endif
	return `${uni.env && uni.env.USER_DATA_PATH ? uni.env.USER_DATA_PATH : ''}` || '_doc'
}

function normalizeError(err, fallback) {
	if (typeof err === 'string') return new Error(err)
	const msg = (err && err.errMsg) || (err && err.message) || fallback
	if (msg.indexOf('cancel') !== -1) {
		return new Error('用户取消操作')
	}
	return new Error(msg)
}

/**
 * 显示加载 / 隐藏
 */
export function showLoading(title = '处理中...') {
	uni.showLoading({ title, mask: true })
}

export function hideLoading() {
	uni.hideLoading()
}

export function showError(err, title = '提示') {
	const msg = err instanceof Error ? err.message : String(err || '未知错误')
	if (msg === '用户取消操作') return
	uni.showToast({ title: msg.length > 20 ? msg.slice(0, 20) + '…' : msg, icon: 'none', duration: 2500 })
}
