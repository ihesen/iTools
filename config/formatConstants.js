/** 全局常量与配置 */
export const APP_NAME = '格式互转'

export const STORAGE_KEYS = {
  HISTORY: 'convert_history',
  GUIDE_SHOWN: 'guide_shown',
  INTERSTITIAL_DATE: 'interstitial_ad_date',
  UNLOCK_BATCH: 'unlock_batch_convert',
  UNLOCK_HD: 'unlock_hd_pdf',
  UNLOCK_LARGE_WORD: 'unlock_large_word'
}

/** 广告位 ID（上线前替换为微信流量主真实 ID） */
export const AD_UNIT_IDS = {
  BANNER: 'adunit-xxxxxxxx',
  INTERSTITIAL: 'adunit-xxxxxxxx',
  REWARDED: 'adunit-xxxxxxxx'
}

export const LIMITS = {
  IMAGE_MAX_COUNT: 9,
  IMAGE_BATCH_FREE: 3,
  PDF_MAX_SIZE_MB: 50,
  /** 选文件时超过此页数直接提示（避免解析阶段 OOM） */
  PDF_MAX_SELECT_PAGES: 80,
  /** 微信小程序一次最多导出页数，避免内存崩溃 */
  PDF_MAX_EXPORT_PAGES: 12,
  /** 超过此页数建议指定单页导出 */
  PDF_WARN_EXPORT_PAGES: 8,
  /** 单页渲染最长边上限（px），普通批量导出 */
  PDF_MAX_CANVAS_SIDE: 3072,
  /** 竖屏长图允许的最大高度（微信 canvas 单边上限 4096） */
  PDF_MAX_CANVAS_HEIGHT: 4096,
  /** 竖屏页最短边（宽）目标像素，避免长图被压得过窄 */
  PDF_PORTRAIT_MIN_WIDTH: 1080,
  /** 单页渲染总像素上限（约 2048×2048） */
  PDF_MAX_CANVAS_PIXELS: 4194304,
  /** 高清 / 单页导出时最长边（px） */
  PDF_HD_CANVAS_SIDE: 4096,
  /** 高清竖屏最大高度 */
  PDF_HD_CANVAS_HEIGHT: 4096,
  /** 高清竖屏最短边（宽）目标 */
  PDF_HD_PORTRAIT_MIN_WIDTH: 1400,
  /** 高清 / 单页导出总像素上限 */
  PDF_HD_CANVAS_PIXELS: 8388608,
  WORD_MAX_SIZE_MB: 30,
  WORD_LARGE_MB: 10,
  HISTORY_MAX: 10
}

export const PDF_PAGE_SIZES = [
  { label: 'A4（默认）', value: 'a4', width: 210, height: 297 },
  { label: '手机适配', value: 'phone', width: 108, height: 192 },
  { label: '证件照', value: 'idphoto', width: 89, height: 127 }
]

export const CONVERT_TYPES = {
  IMAGE_TO_PDF: 'image_to_pdf',
  PDF_TO_IMAGE: 'pdf_to_image',
  WORD_TO_PDF: 'word_to_pdf'
}

export const THEME = {
  primary: '#1677FF',
  primaryDark: '#0958D9',
  bg: '#FFFFFF',
  bgGrey: '#F5F7FA',
  text: '#333333',
  textSecondary: '#666666',
  textHint: '#999999',
  border: '#E8E8E8',
  danger: '#FF4D4F'
}
