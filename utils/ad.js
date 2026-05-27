import { STORAGE_KEYS, AD_UNIT_IDS } from '@/config/formatConstants.js'

let rewardedVideoAd = null
let interstitialAd = null

/** Banner 广告位 ID */
export function getBannerAdUnitId() {
  return AD_UNIT_IDS.BANNER
}

/** 是否为已配置的真实微信广告位（占位符不渲染，避免 wx://not-found） */
export function isValidAdUnitId(id) {
  if (!id || typeof id !== 'string') return false
  if (id.includes('xxxxxxxx')) return false
  return /^adunit-[0-9a-zA-Z_-]{6,}$/.test(id)
}

/** 创建激励视频并播放，完成后 resolve(true) */
export function showRewardedVideo() {
  return new Promise((resolve) => {
    // #ifdef MP-WEIXIN
    if (!isValidAdUnitId(AD_UNIT_IDS.REWARDED)) {
      resolve(true)
      return
    }
    if (!wx.createRewardedVideoAd) {
      uni.showToast({ title: '当前环境不支持激励视频', icon: 'none' })
      resolve(true)
      return
    }
    if (!rewardedVideoAd) {
      rewardedVideoAd = wx.createRewardedVideoAd({ adUnitId: AD_UNIT_IDS.REWARDED })
      rewardedVideoAd.onError(() => {
        uni.showToast({ title: '广告加载失败，已为您解锁', icon: 'none' })
        resolve(true)
      })
    }
    const onClose = (res) => {
      rewardedVideoAd.offClose(onClose)
      resolve(res && res.isEnded)
    }
    rewardedVideoAd.onClose(onClose)
    rewardedVideoAd
      .show()
      .catch(() => {
        rewardedVideoAd
          .load()
          .then(() => rewardedVideoAd.show())
          .catch(() => {
            uni.showToast({ title: '广告暂不可用，已为您解锁', icon: 'none' })
            resolve(true)
          })
      })
    // #endif
    // #ifndef MP-WEIXIN
    resolve(true)
    // #endif
  })
}

/** 插屏广告：每用户每天最多 1 次 */
export function tryShowInterstitial() {
  // #ifdef MP-WEIXIN
  const today = new Date().toDateString()
  const last = uni.getStorageSync(STORAGE_KEYS.INTERSTITIAL_DATE)
  if (last === today) return
  if (!isValidAdUnitId(AD_UNIT_IDS.INTERSTITIAL)) return
  if (!wx.createInterstitialAd) return
  if (!interstitialAd) {
    interstitialAd = wx.createInterstitialAd({ adUnitId: AD_UNIT_IDS.INTERSTITIAL })
    interstitialAd.onError(() => {})
  }
  interstitialAd
    .show()
    .then(() => {
      uni.setStorageSync(STORAGE_KEYS.INTERSTITIAL_DATE, today)
    })
    .catch(() => {})
  // #endif
}

/** 检查/设置会话解锁标记 */
export function isUnlocked(key) {
  return !!uni.getStorageSync(key)
}

export function setUnlocked(key, value = true) {
  if (value) {
    uni.setStorageSync(key, Date.now())
  } else {
    uni.removeStorageSync(key)
  }
}

/** 需要激励视频时调用，观看成功返回 true */
export async function requireRewarded(unlockKey, tip) {
  if (isUnlocked(unlockKey)) return true
  const confirmed = await new Promise((resolve) => {
    uni.showModal({
      title: '解锁增值功能',
      content: tip || '观看一段短视频即可解锁，基础功能不受影响',
      confirmText: '观看解锁',
      cancelText: '暂不',
      success: (r) => resolve(r.confirm)
    })
  })
  if (!confirmed) return false
  const ok = await showRewardedVideo()
  if (ok) {
    setUnlocked(unlockKey)
    uni.showToast({ title: '已解锁', icon: 'success' })
  } else {
    uni.showToast({ title: '需完整观看视频', icon: 'none' })
  }
  return ok
}
