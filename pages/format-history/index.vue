<template>
  <view class="page fmt-page">
    <view v-if="!list.length" class="empty-card">
      <text class="empty-icon">📭</text>
      <text class="empty-title">暂无转换记录</text>
      <text class="empty-sub">记录仅保存在本机，不会上传云端</text>
    </view>

    <view
      v-else
      class="history-item"
      v-for="item in list"
      :key="item.id"
      @tap="openRecord(item)"
      @longpress="onLongPress(item)"
    >
      <image
        v-if="item.thumb"
        class="thumb"
        :src="item.thumb"
        mode="aspectFill"
      />
      <view v-else class="thumb placeholder">
        <text>{{ typeIcon(item.type) }}</text>
      </view>
      <view class="info">
        <text class="type-name">{{ item.typeName }}</text>
        <text class="time">{{ item.timeText }}</text>
      </view>
      <text class="arrow">›</text>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getHistoryList, removeHistory } from '@/utils/history.js'
import { CONVERT_TYPES } from '@/config/formatConstants.js'
import { goPreviewPage } from '@/utils/previewCache.js'

const list = ref([])

onShow(() => {
  list.value = getHistoryList()
})

function typeIcon(type) {
  const map = {
    [CONVERT_TYPES.IMAGE_TO_PDF]: '🖼️',
    [CONVERT_TYPES.PDF_TO_IMAGE]: '📄',
    [CONVERT_TYPES.WORD_TO_PDF]: '📝'
  }
  return map[type] || '📁'
}

function openRecord(item) {
  if (item.type === CONVERT_TYPES.PDF_TO_IMAGE && item.outputPaths?.length) {
    goPreviewPage({
      type: item.type,
      paths: item.outputPaths,
      thumb: item.thumb || item.outputPaths[0]
    })
    return
  }
  if (item.outputPath) {
    goPreviewPage({
      type: item.type,
      path: item.outputPath,
      thumb: item.thumb || ''
    })
  }
}

function onLongPress(item) {
  uni.showActionSheet({
    itemList: ['删除记录'],
    success: (res) => {
      if (res.tapIndex === 0) {
        removeHistory(item.id)
        list.value = getHistoryList()
        uni.showToast({ title: '已删除', icon: 'none', duration: 2000 })
      }
    }
  })
}
</script>

<style scoped>
.empty-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 80rpx 48rpx;
  background: #fff;
  border-radius: 20rpx;
  border: 2rpx solid #e6edf8;
  box-shadow: 0 6rpx 28rpx rgba(22, 119, 255, 0.06);
  margin-top: 48rpx;
}

.empty-icon {
  font-size: 88rpx;
  margin-bottom: 24rpx;
}

.empty-title {
  font-size: 30rpx;
  color: #666;
  font-weight: 500;
}

.empty-sub {
  font-size: 24rpx;
  color: #999;
  margin-top: 16rpx;
  text-align: center;
  line-height: 1.5;
}

.history-item {
  display: flex;
  align-items: center;
  background: #fff;
  border-radius: 20rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
  border: 2rpx solid #e6edf8;
  box-shadow: 0 4rpx 20rpx rgba(22, 119, 255, 0.05);
}

.history-item:active {
  opacity: 0.92;
  border-color: #b8d4ff;
}

.thumb {
  width: 100rpx;
  height: 100rpx;
  border-radius: 16rpx;
  flex-shrink: 0;
  border: 2rpx solid #e6edf8;
}

.thumb.placeholder {
  background: linear-gradient(145deg, #f0f5ff 0%, #e6f4ff 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 48rpx;
}

.info {
  flex: 1;
  margin-left: 24rpx;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.type-name {
  font-size: 30rpx;
  color: #333;
  font-weight: 600;
}

.time {
  font-size: 24rpx;
  color: #999;
  margin-top: 8rpx;
}

.arrow {
  font-size: 40rpx;
  color: #ccc;
  margin-left: 12rpx;
  flex-shrink: 0;
}
</style>
