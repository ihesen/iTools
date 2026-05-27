<template>
  <view class="page">
    <tool-nav-bar title="格式互转" />

    <view class="hero">
      <text class="hero-title">本地格式转换</text>
      <text class="hero-desc">文件不上传云端，在本机完成转换更安全</text>
      <view class="help-btn" @tap="showGuide = true">
        <text class="help-icon">?</text>
        <text>使用帮助</text>
      </view>
    </view>

    <view class="feature-list">
      <view
        class="feature-card"
        v-for="item in features"
        :key="item.path"
        @tap="goPage(item.path)"
      >
        <view class="feature-icon-wrap" :class="'feature-icon-wrap--' + item.theme">
          <text class="feature-icon">{{ item.icon }}</text>
        </view>
        <view class="feature-body">
          <text class="feature-name">{{ item.name }}</text>
          <text class="feature-desc">{{ item.desc }}</text>
        </view>
        <text class="feature-arrow">›</text>
      </view>
    </view>

    <PrivacyTip />

    <view class="bottom-bar">
      <view class="history-card" @tap="goPage('/pages/format-history/index')">
        <text class="history-icon">📋</text>
        <view class="history-text-wrap">
          <text class="history-title">转换历史</text>
          <text class="history-sub">仅保存在本机</text>
        </view>
        <text class="history-arrow">›</text>
      </view>
    </view>

    <GuideModal v-model:visible="showGuide" />
    <GuideModal v-model:visible="showFirstGuide" />
  </view>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { onShareAppMessage } from '@dcloudio/uni-app'
import { STORAGE_KEYS } from '@/config/formatConstants.js'
import GuideModal from '@/components/GuideModal.vue'
import PrivacyTip from '@/components/PrivacyTip.vue'

const showGuide = ref(false)
const showFirstGuide = ref(false)

const features = [
  {
    name: '图片转 PDF',
    desc: '最多 9 张，本地合成高清 PDF',
    icon: '🖼️',
    theme: 'blue',
    path: '/subpackage/convert/image-to-pdf/index'
  },
  {
    name: 'PDF 转图片',
    desc: '导出 PNG，支持指定页码',
    icon: '📄',
    theme: 'cyan',
    path: '/subpackage/convert/pdf-to-image/index'
  },
  {
    name: 'Word 转 PDF',
    desc: 'docx 本地转换，无需上传',
    icon: '📝',
    theme: 'purple',
    path: '/subpackage/convert/word-to-pdf/index'
  }
]

onMounted(() => {
  const shown = uni.getStorageSync(STORAGE_KEYS.GUIDE_SHOWN)
  if (!shown) {
    showFirstGuide.value = true
  }
})

function goPage(path) {
  uni.navigateTo({ url: path })
}

onShareAppMessage(() => ({
  title: '本地格式转换，安全无上传',
  path: '/pages/format/index'
}))
</script>

<style scoped>
.page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  padding-bottom: calc(32rpx + env(safe-area-inset-bottom));
  background: linear-gradient(165deg, #eef4ff 0%, #f5f8fc 42%, #f0f1f3 100%);
}

.hero {
  margin: 8rpx 24rpx 28rpx;
  padding: 32rpx 28rpx;
  background: #fff;
  border-radius: 20rpx;
  border: 2rpx solid #e6edf8;
  box-shadow: 0 6rpx 28rpx rgba(22, 119, 255, 0.07);
  position: relative;
}

.hero-title {
  display: block;
  font-size: 36rpx;
  font-weight: 700;
  color: #1a1a1a;
  margin-bottom: 10rpx;
}

.hero-desc {
  display: block;
  font-size: 26rpx;
  color: #888;
  line-height: 1.5;
  padding-right: 120rpx;
}

.help-btn {
  position: absolute;
  right: 24rpx;
  top: 32rpx;
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 10rpx 18rpx;
  background: #e6f4ff;
  border-radius: 999rpx;
  font-size: 24rpx;
  color: #1677ff;
}

.help-icon {
  width: 32rpx;
  height: 32rpx;
  line-height: 32rpx;
  text-align: center;
  border-radius: 50%;
  background: #1677ff;
  color: #fff;
  font-size: 22rpx;
  font-weight: 600;
}

.feature-list {
  flex: 1;
  padding: 0 24rpx;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.feature-card {
  display: flex;
  align-items: center;
  padding: 28rpx 24rpx;
  background: #fff;
  border-radius: 20rpx;
  border: 2rpx solid #e6edf8;
  box-shadow: 0 6rpx 24rpx rgba(22, 119, 255, 0.06);
}

.feature-card:active {
  opacity: 0.92;
  border-color: #b8d4ff;
}

.feature-icon-wrap {
  width: 88rpx;
  height: 88rpx;
  border-radius: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-right: 24rpx;
}

.feature-icon-wrap--blue {
  background: linear-gradient(145deg, #69b1ff 0%, #1677ff 100%);
}

.feature-icon-wrap--cyan {
  background: linear-gradient(145deg, #5cdbd3 0%, #13a8a8 100%);
}

.feature-icon-wrap--purple {
  background: linear-gradient(145deg, #b37feb 0%, #722ed1 100%);
}

.feature-icon {
  font-size: 44rpx;
}

.feature-body {
  flex: 1;
  min-width: 0;
}

.feature-name {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
  color: #1a1a1a;
  margin-bottom: 8rpx;
}

.feature-desc {
  display: block;
  font-size: 24rpx;
  color: #999;
  line-height: 1.45;
}

.feature-arrow {
  font-size: 44rpx;
  color: #ccc;
  margin-left: 12rpx;
  flex-shrink: 0;
}

.bottom-bar {
  padding: 24rpx 24rpx 0;
}

.history-card {
  display: flex;
  align-items: center;
  padding: 24rpx 28rpx;
  background: #fff;
  border-radius: 20rpx;
  border: 2rpx solid #e6edf8;
  box-shadow: 0 4rpx 20rpx rgba(22, 119, 255, 0.05);
}

.history-card:active {
  opacity: 0.92;
}

.history-icon {
  font-size: 44rpx;
  margin-right: 20rpx;
}

.history-text-wrap {
  flex: 1;
}

.history-title {
  display: block;
  font-size: 30rpx;
  font-weight: 600;
  color: #333;
}

.history-sub {
  display: block;
  font-size: 24rpx;
  color: #999;
  margin-top: 6rpx;
}

.history-arrow {
  font-size: 40rpx;
  color: #ccc;
}
</style>
