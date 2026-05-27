<template>
  <view class="page fmt-page preview-page">
    <view class="preview-area">
      <!-- PDF / Word 结果 -->
      <view v-if="isPdf" class="pdf-preview" @tap="openPdfDoc">
        <view class="pdf-icon-wrap">
          <text class="pdf-icon">📕</text>
        </view>
        <text class="pdf-hint">点击预览 PDF 文件</text>
        <text class="pdf-sub">支持放大缩小查看</text>
      </view>
      <!-- 多图 -->
      <swiper
        v-else-if="imageList.length"
        class="swiper"
        :lazy-load="false"
        :current="currentIndex"
        @change="onSwiperChange"
        :indicator-dots="imageList.length > 1"
        indicator-color="rgba(255,255,255,0.5)"
        indicator-active-color="#1677ff"
      >
        <swiper-item v-for="(src, i) in imageList" :key="i">
          <view class="slide-wrap" @tap="previewImages(i)">
            <image class="preview-img" :src="src" :key="src" mode="aspectFit" />
          </view>
        </swiper-item>
      </swiper>
    </view>

    <view class="page-indicator" v-if="imageList.length > 1">
      {{ currentIndex + 1 }} / {{ imageList.length }}
    </view>

    <view class="actions">
      <button class="btn-primary action-btn" @tap="onSave">保存到手机</button>
      <button class="btn-outline action-btn" @tap="onShare">分享</button>
    </view>

    <view class="back-home" @tap="goHome">返回首页继续转换</view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { CONVERT_TYPES } from '@/config/formatConstants.js'
import { ensureAlbumAuth, saveImageToAlbum, savePdfToPhone, openDocument, shareFile } from '@/utils/file.js'
import { getPreviewCache } from '@/utils/previewCache.js'

const convertType = ref('')
const pdfPath = ref('')
const imageList = ref([])
const currentIndex = ref(0)

const isPdf = computed(() => {
  return (
    convertType.value === CONVERT_TYPES.IMAGE_TO_PDF ||
    convertType.value === CONVERT_TYPES.WORD_TO_PDF
  )
})

onLoad((query) => {
  if (query.fromCache === '1') {
    const cache = getPreviewCache()
    if (cache) {
      convertType.value = cache.type || ''
      pdfPath.value = cache.path || ''
      imageList.value = cache.paths || []
      return
    }
  }
  convertType.value = query.type || ''
  if (query.path) {
    pdfPath.value = decodeURIComponent(query.path)
  }
  if (query.paths) {
    try {
      imageList.value = JSON.parse(decodeURIComponent(query.paths))
    } catch {
      imageList.value = []
    }
  }
})

function onSwiperChange(e) {
  currentIndex.value = e.detail.current
}

function previewImages(index) {
  uni.previewImage({
    current: imageList.value[index],
    urls: imageList.value
  })
}

function openPdfDoc() {
  if (!pdfPath.value) return
  openDocument(pdfPath.value).catch((e) => {
    uni.showToast({ title: e.message, icon: 'none' })
  })
}

async function onSave() {
  if (isPdf.value) {
    if (!pdfPath.value) {
      uni.showToast({ title: '文件不存在', icon: 'none' })
      return
    }
    uni.showLoading({ title: '保存中...', mask: true })
    try {
      const { method } = await savePdfToPhone(pdfPath.value)
      if (method === 'disk') {
        uni.showToast({ title: '已保存到手机', icon: 'success', duration: 2000 })
      } else {
        uni.showToast({
          title: '请点击预览页右上角「…」保存文件',
          icon: 'none',
          duration: 3000
        })
      }
    } catch (e) {
      const msg = e.message || '保存失败'
      if (!msg.includes('取消')) {
        uni.showToast({ title: msg, icon: 'none', duration: 2500 })
      }
    } finally {
      uni.hideLoading()
    }
    return
  }
  const auth = await ensureAlbumAuth()
  if (!auth) return
  uni.showLoading({ title: '保存中...' })
  try {
    for (const src of imageList.value) {
      await saveImageToAlbum(src)
    }
    uni.showToast({ title: '已保存到相册', icon: 'success', duration: 2000 })
  } catch (e) {
    uni.showToast({ title: e.message || '保存失败', icon: 'none' })
  } finally {
    uni.hideLoading()
  }
}

function onShare() {
  if (isPdf.value && pdfPath.value) {
    shareFile(pdfPath.value, '转换结果.pdf').catch((e) => {
      uni.showToast({ title: e.message || '请使用右上角菜单分享', icon: 'none' })
    })
    return
  }
  if (imageList.value.length) {
    uni.previewImage({
      current: imageList.value[0],
      urls: imageList.value
    })
    uni.showToast({ title: '长按图片可分享给好友', icon: 'none', duration: 2500 })
  }
}

function goHome() {
  uni.reLaunch({ url: '/pages/format/index' })
}
</script>

<style scoped>
.preview-page {
  min-height: 100vh;
  height: 100vh;
  display: flex;
  flex-direction: column;
  padding-bottom: calc(32rpx + env(safe-area-inset-bottom));
}

.preview-area {
  flex: 1;
  min-height: 0;
  background: #fff;
  border-radius: 20rpx;
  overflow: hidden;
  border: 2rpx solid #e6edf8;
  box-shadow: 0 6rpx 28rpx rgba(22, 119, 255, 0.08);
}

.pdf-preview {
  height: 100%;
  min-height: 480rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: linear-gradient(180deg, #f8fbff 0%, #fff 100%);
}

.pdf-icon-wrap {
  width: 160rpx;
  height: 160rpx;
  border-radius: 32rpx;
  background: linear-gradient(145deg, #ff7875 0%, #f5222d 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 12rpx 32rpx rgba(245, 34, 45, 0.25);
}

.pdf-icon {
  font-size: 80rpx;
}

.pdf-hint {
  font-size: 32rpx;
  color: #1677ff;
  font-weight: 600;
  margin-top: 32rpx;
}

.pdf-sub {
  font-size: 24rpx;
  color: #999;
  margin-top: 12rpx;
}

.swiper {
  width: 100%;
  height: 100%;
}

.slide-wrap {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f3f6fb;
  box-sizing: border-box;
  padding: 16rpx;
}

.preview-img {
  width: 100%;
  height: 100%;
}

.page-indicator {
  text-align: center;
  font-size: 26rpx;
  color: #666;
  margin: 16rpx 0;
  padding: 8rpx 24rpx;
  background: #fff;
  border-radius: 999rpx;
  align-self: center;
  border: 2rpx solid #e6edf8;
}

.actions {
  padding: 8rpx 0 16rpx;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.action-btn {
  width: 100%;
}

.back-home {
  text-align: center;
  color: #1677ff;
  font-size: 28rpx;
  padding: 16rpx 24rpx 8rpx;
}
</style>
