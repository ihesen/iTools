<template>
  <view class="page fmt-page">
    <view class="section-card upload-section">
      <view class="upload-tip" @tap="onChooseImages">
        <text class="upload-icon">+</text>
        <text>点击上传图片，最多{{ maxCount }}张</text>
        <text class="sub">支持 JPG、PNG，可从相册/微信会话/拍照选取</text>
      </view>
      <view class="image-list" v-if="images.length">
        <view
          class="image-item"
          v-for="(img, index) in images"
          :key="img.id"
          :class="{ dragging: dragIndex === index }"
          @touchstart="onTouchStart(index, $event)"
          @touchmove="onTouchMove($event)"
          @touchend="onTouchEnd"
        >
          <image class="thumb" :src="img.path" mode="aspectFill" />
          <view class="order">{{ index + 1 }}</view>
          <view class="del" @tap.stop="removeImage(index)">×</view>
        </view>
      </view>
    </view>

    <view class="section-card">
      <view class="label">PDF 页面尺寸</view>
      <picker :range="sizeLabels" :value="sizeIndex" @change="onSizeChange">
        <view class="picker-value">{{ sizeLabels[sizeIndex] }} ›</view>
      </picker>
    </view>

    <view class="action-wrap">
      <button class="btn-primary" :disabled="!images.length || loading" @tap="onConvert">
        一键转换
      </button>
    </view>

    <PrivacyTip />
    <LoadingOverlay :show="loading" />

    <view v-if="batchTip" class="fmt-tip">
      <text>超过3张需观看激励视频解锁批量转换</text>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { PDF_PAGE_SIZES, LIMITS, CONVERT_TYPES, STORAGE_KEYS } from '@/config/formatConstants.js'
import { convertImagesToPdf } from '../utils/imageToPdf.js'
import { requireRewarded } from '@/utils/ad.js'
import { addHistory } from '@/utils/history.js'
import { tryShowInterstitial } from '@/utils/ad.js'
import { goPreviewPage } from '@/utils/previewCache.js'
import { chooseImages } from '@/utils/imageProcessor.js'
import PrivacyTip from '@/components/PrivacyTip.vue'
import LoadingOverlay from '@/components/LoadingOverlay.vue'

const maxCount = LIMITS.IMAGE_MAX_COUNT
const images = ref([])
const sizeIndex = ref(0)
const loading = ref(false)
const dragIndex = ref(-1)
let touchStartY = 0
let dragFrom = -1

const sizeLabels = PDF_PAGE_SIZES.map((s) => s.label)
const batchTip = computed(() => images.value.length > LIMITS.IMAGE_BATCH_FREE)

async function onChooseImages() {
  const remain = maxCount - images.value.length
  if (remain <= 0) {
    uni.showToast({ title: `最多${maxCount}张`, icon: 'none' })
    return
  }
  try {
    const picked = await chooseImages(remain)
    const added = picked.map((item) => ({
      id: `${Date.now()}_${Math.random()}`,
      path: item.path
    }))
    images.value = images.value.concat(added).slice(0, maxCount)
  } catch (e) {
    if (e && e.message && !e.message.includes('取消')) {
      uni.showToast({ title: e.message || '选择图片失败', icon: 'none' })
    }
  }
}

function removeImage(index) {
  images.value.splice(index, 1)
}

function onSizeChange(e) {
  sizeIndex.value = Number(e.detail.value)
}

function onTouchStart(index, e) {
  dragFrom = index
  dragIndex.value = index
  touchStartY = e.touches[0].clientY
}

function onTouchMove(e) {
  if (dragFrom < 0) return
  const dy = e.touches[0].clientY - touchStartY
  const step = 80
  if (Math.abs(dy) < step) return
  const dir = dy > 0 ? 1 : -1
  const to = dragFrom + dir
  if (to >= 0 && to < images.value.length) {
    const list = [...images.value]
    const t = list[dragFrom]
    list[dragFrom] = list[to]
    list[to] = t
    images.value = list
    dragFrom = to
    touchStartY = e.touches[0].clientY
  }
}

function onTouchEnd() {
  dragIndex.value = -1
  dragFrom = -1
}

async function onConvert() {
  if (!images.value.length) return
  const count = images.value.length
  if (count > LIMITS.IMAGE_BATCH_FREE) {
    const ok = await requireRewarded(
      STORAGE_KEYS.UNLOCK_BATCH,
      `您选择了${count}张图片，观看短视频即可解锁批量转换`
    )
    if (!ok) return
  }

  loading.value = true
  try {
    const pageSize = PDF_PAGE_SIZES[sizeIndex.value]
    const paths = images.value.map((i) => i.path)
    const { filePath } = await convertImagesToPdf(paths, pageSize)
    const thumb = paths[0]
    addHistory({
      type: CONVERT_TYPES.IMAGE_TO_PDF,
      thumb,
      outputPath: filePath,
      meta: { pageSize: pageSize.value, count }
    })
    tryShowInterstitial()
    goPreviewPage({
      type: CONVERT_TYPES.IMAGE_TO_PDF,
      path: filePath,
      thumb
    })
  } catch (e) {
    uni.showToast({ title: e.message || '转换失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.upload-section {
  min-height: 200rpx;
}
.image-list {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  margin-top: 24rpx;
}
.image-item {
  width: 200rpx;
  height: 200rpx;
  position: relative;
  border-radius: 12rpx;
  overflow: hidden;
  border: 2rpx solid #e6edf8;
  box-shadow: 0 4rpx 12rpx rgba(22, 119, 255, 0.08);
}
.image-item.dragging {
  opacity: 0.7;
  transform: scale(1.05);
}
.thumb {
  width: 100%;
  height: 100%;
}
.order {
  position: absolute;
  left: 8rpx;
  top: 8rpx;
  background: rgba(22, 119, 255, 0.9);
  color: #fff;
  font-size: 22rpx;
  padding: 4rpx 12rpx;
  border-radius: 8rpx;
}
.del {
  position: absolute;
  right: 8rpx;
  top: 8rpx;
  width: 40rpx;
  height: 40rpx;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  border-radius: 50%;
  text-align: center;
  line-height: 40rpx;
  font-size: 32rpx;
}
</style>
