import { STORAGE_KEYS, LIMITS, CONVERT_TYPES } from '@/config/formatConstants.js'

/**
 * 本地历史记录（最多 10 条，不上传云端）
 */
export function getHistoryList() {
  try {
    const list = uni.getStorageSync(STORAGE_KEYS.HISTORY)
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function saveHistoryList(list) {
  uni.setStorageSync(STORAGE_KEYS.HISTORY, list)
}

/** 添加历史记录 */
export function addHistory(record) {
  const list = getHistoryList()
  const item = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: record.type,
    typeName: record.typeName || getTypeName(record.type),
    time: Date.now(),
    timeText: formatTime(Date.now()),
    thumb: record.thumb || '',
    outputPath: record.outputPath || '',
    outputPaths: record.outputPaths || [],
    meta: record.meta || {}
  }
  list.unshift(item)
  while (list.length > LIMITS.HISTORY_MAX) {
    list.pop()
  }
  saveHistoryList(list)
  return item
}

export function removeHistory(id) {
  const list = getHistoryList().filter((i) => i.id !== id)
  saveHistoryList(list)
}

export function getHistoryById(id) {
  return getHistoryList().find((i) => i.id === id)
}

function getTypeName(type) {
  const map = {
    [CONVERT_TYPES.IMAGE_TO_PDF]: '图片转PDF',
    [CONVERT_TYPES.PDF_TO_IMAGE]: 'PDF转图片',
    [CONVERT_TYPES.WORD_TO_PDF]: 'Word转PDF'
  }
  return map[type] || '格式转换'
}

function formatTime(ts) {
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
