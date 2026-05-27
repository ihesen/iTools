/**
 * 多图拼接 — 本地 canvas 合成（高清导出）
 */
import { getImageInfo } from './imageProcessor.js'

export const STITCH_MIN_COUNT = 2
export const STITCH_MAX_COUNT = 10
export const STITCH_CANVAS_2D_ID = 'stitchCanvas2d'

/** 微信 canvas 单边物理像素上限 */
const MAX_CANVAS_SIDE = 4096

/**
 * @param {string[]} paths
 * @returns {Promise<Array<{ path: string, width: number, height: number }>>}
 */
export async function loadImageInfos(paths) {
	const list = []
	for (const path of paths) {
		const info = await getImageInfo(path)
		list.push({
			path,
			width: info.width,
			height: info.height
		})
	}
	return list
}

/** 检测原图是否本身分辨率偏低（如微信会话里的缩略图） */
export function analyzeSourceResolution(infos) {
	if (!infos.length) {
		return { maxSide: 0, minSide: 0, isLow: false }
	}
	let maxSide = 0
	let minSide = Infinity
	for (const item of infos) {
		const side = Math.max(item.width, item.height)
		const shortSide = Math.min(item.width, item.height)
		maxSide = Math.max(maxSide, side)
		minSide = Math.min(minSide, shortSide)
	}
	return {
		maxSide,
		minSide: minSide === Infinity ? 0 : minSide,
		isLow: maxSide < 1600 || minSide < 720
	}
}

function buildHorizontalPlacements(infos, targetH, gap) {
	let x = 0
	const placements = infos.map((item) => {
		const w = Math.max(1, Math.round((item.width * targetH) / item.height))
		const p = {
			path: item.path,
			x,
			y: 0,
			w,
			h: targetH,
			sourceW: item.width,
			sourceH: item.height
		}
		x += w + gap
		return p
	})
	return {
		placements,
		totalWidth: Math.max(1, x - gap),
		totalHeight: targetH
	}
}

function buildVerticalPlacements(infos, targetW, gap) {
	let y = 0
	const placements = infos.map((item) => {
		const h = Math.max(1, Math.round((item.height * targetW) / item.width))
		const p = {
			path: item.path,
			x: 0,
			y,
			w: targetW,
			h,
			sourceW: item.width,
			sourceH: item.height
		}
		y += h + gap
		return p
	})
	return {
		placements,
		totalWidth: targetW,
		totalHeight: Math.max(1, y - gap)
	}
}

function findMaxTargetHeight(infos, gap, maxW, maxH) {
	const rawH = Math.max(1, ...infos.map((i) => i.height))
	let lo = 1
	let hi = rawH
	let best = 1
	while (lo <= hi) {
		const mid = Math.floor((lo + hi) / 2)
		const { totalWidth, totalHeight } = buildHorizontalPlacements(infos, mid, gap)
		if (totalWidth <= maxW && totalHeight <= maxH) {
			best = mid
			lo = mid + 1
		} else {
			hi = mid - 1
		}
	}
	return best
}

function findMaxTargetWidth(infos, gap, maxW, maxH) {
	const rawW = Math.max(1, ...infos.map((i) => i.width))
	let lo = 1
	let hi = rawW
	let best = 1
	while (lo <= hi) {
		const mid = Math.floor((lo + hi) / 2)
		const { totalWidth, totalHeight } = buildVerticalPlacements(infos, mid, gap)
		if (totalWidth <= maxW && totalHeight <= maxH) {
			best = mid
			lo = mid + 1
		} else {
			hi = mid - 1
		}
	}
	return best
}

function scalePlacements(placements, totalWidth, totalHeight, scale) {
	if (scale >= 1) {
		return { placements, totalWidth, totalHeight, wasScaled: false }
	}
	const scaled = placements.map((p) => ({
		...p,
		x: Math.round(p.x * scale),
		y: Math.round(p.y * scale),
		w: Math.max(1, Math.round(p.w * scale)),
		h: Math.max(1, Math.round(p.h * scale))
	}))
	return {
		placements: scaled,
		totalWidth: Math.max(1, Math.round(totalWidth * scale)),
		totalHeight: Math.max(1, Math.round(totalHeight * scale)),
		wasScaled: true
	}
}

/**
 * 计算每张图在画布上的位置（横向等高 / 竖向等宽）
 * 直接按 canvas 物理像素上限（4096）布局，避免 DPR 二次缩小导致发糊
 */
export function computePlacements(infos, direction, gapPx) {
	const gap = Math.max(0, Math.round(gapPx || 0))
	if (!infos.length) {
		return { placements: [], totalWidth: 0, totalHeight: 0, wasScaled: false }
	}

	const maxW = MAX_CANVAS_SIDE
	const maxH = MAX_CANVAS_SIDE

	let layout
	if (direction === 'horizontal') {
		const minNativeH = Math.min(...infos.map((i) => i.height))
		const targetH = Math.min(
			findMaxTargetHeight(infos, gap, maxW, maxH),
			minNativeH
		)
		layout = buildHorizontalPlacements(infos, targetH, gap)
	} else {
		const minNativeW = Math.min(...infos.map((i) => i.width))
		const targetW = Math.min(
			findMaxTargetWidth(infos, gap, maxW, maxH),
			minNativeW
		)
		layout = buildVerticalPlacements(infos, targetW, gap)
	}

	const fitScale = Math.min(1, maxW / layout.totalWidth, maxH / layout.totalHeight)
	return scalePlacements(
		layout.placements,
		layout.totalWidth,
		layout.totalHeight,
		fitScale
	)
}

function loadCanvasImage(canvas, src) {
	return new Promise((resolve, reject) => {
		const img = canvas.createImage()
		img.onload = () => resolve(img)
		img.onerror = () => reject(new Error('图片加载失败'))
		img.src = src
	})
}

/**
 * Canvas 2D 拼接导出临时文件（1:1 像素导出，不再做 DPR 二次缩放）
 */
export function stitchToTempFile(options) {
	const {
		placements,
		totalWidth,
		totalHeight,
		canvasId = STITCH_CANVAS_2D_ID,
		componentInstance,
		quality = 1
	} = options

	return new Promise((resolve, reject) => {
		if (!componentInstance) {
			reject(new Error('缺少页面实例'))
			return
		}
		if (!placements.length || !totalWidth || !totalHeight) {
			reject(new Error('请先选择图片'))
			return
		}

		const outputW = Math.min(MAX_CANVAS_SIDE, Math.max(1, Math.round(totalWidth)))
		const outputH = Math.min(MAX_CANVAS_SIDE, Math.max(1, Math.round(totalHeight)))

		const query = uni.createSelectorQuery().in(componentInstance)
		query
			.select(`#${canvasId}`)
			.fields({ node: true, size: true })
			.exec(async (res) => {
				try {
					const canvas = res && res[0] && res[0].node
					if (!canvas) {
						reject(new Error('画布初始化失败，请重试'))
						return
					}

					const ctx = canvas.getContext('2d')
					canvas.width = outputW
					canvas.height = outputH
					ctx.setTransform(1, 0, 0, 1, 0, 0)
					if (typeof ctx.imageSmoothingEnabled === 'boolean') {
						ctx.imageSmoothingEnabled = true
					}
					if (ctx.imageSmoothingQuality) {
						ctx.imageSmoothingQuality = 'high'
					}

					ctx.fillStyle = '#ffffff'
					ctx.fillRect(0, 0, outputW, outputH)

					for (const p of placements) {
						const img = await loadCanvasImage(canvas, p.path)
						const sw = img.width || p.sourceW
						const sh = img.height || p.sourceH
						let dw = p.w
						let dh = p.h
						const downScale = Math.min(1, sw / dw, sh / dh)
						if (downScale < 1) {
							dw = Math.max(1, Math.round(dw * downScale))
							dh = Math.max(1, Math.round(dh * downScale))
						}
						ctx.drawImage(img, 0, 0, sw, sh, p.x, p.y, dw, dh)
					}

					setTimeout(() => {
						uni.canvasToTempFilePath({
							canvas,
							destWidth: outputW,
							destHeight: outputH,
							fileType: 'jpg',
							quality: 1,
							success: (r) =>
								resolve({
									path: r.tempFilePath,
									width: outputW,
									height: outputH
								}),
							fail: (err) =>
								reject(new Error((err && err.errMsg) || '导出拼接图失败'))
						})
					}, 320)
				} catch (e) {
					reject(e instanceof Error ? e : new Error(String(e)))
				}
			})
	})
}
