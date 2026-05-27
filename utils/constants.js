/**
 * 证件照及常用尺寸预设（单位：像素）
 */
export const ID_PHOTO_PRESETS = [
	{ id: '1inch', name: '一寸', width: 295, height: 413 },
	{ id: '2inch', name: '二寸', width: 413, height: 579 },
	{ id: 'small1inch', name: '小一寸', width: 260, height: 378 },
	{ id: 'large2inch', name: '大二寸', width: 413, height: 626 },
	{ id: 'passport', name: '护照', width: 390, height: 567 },
	{ id: 'visa', name: '签证', width: 413, height: 531 },
	{ id: 'square', name: '正方形 1:1', width: 800, height: 800 }
]

/** 支持的输出格式 */
export const IMAGE_FORMATS = [
	{ id: 'jpg', label: 'JPG', fileType: 'jpg', mime: 'image/jpeg' },
	{ id: 'png', label: 'PNG', fileType: 'png', mime: 'image/png' },
	{ id: 'jpeg', label: 'JPEG', fileType: 'jpeg', mime: 'image/jpeg' }
]

/** 隐藏画布 ID（旧版 canvas，用于压缩/尺寸） */
export const CANVAS_ID = 'imageProcessCanvas'

/** 格式转换页 Canvas 2D 节点 id */
export const CONVERT_CANVAS_2D_ID = 'convertCanvas2d'

/** 多选上限 */
export const MAX_IMAGE_COUNT = 9

/** 图片拼接 */
export const STITCH_MIN_COUNT = 2
export const STITCH_MAX_COUNT = 10
export const STITCH_CANVAS_2D_ID = 'stitchCanvas2d'
