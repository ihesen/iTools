const PREVIEW_KEY = 'preview_result_cache'

export function setPreviewCache(data) {
  uni.setStorageSync(PREVIEW_KEY, data)
}

export function getPreviewCache() {
  try {
    return uni.getStorageSync(PREVIEW_KEY) || null
  } catch {
    return null
  }
}

export function clearPreviewCache() {
  uni.removeStorageSync(PREVIEW_KEY)
}

export function goPreviewPage(payload) {
  setPreviewCache(payload)
  uni.navigateTo({ url: '/pages/format-preview/index?fromCache=1' })
}
