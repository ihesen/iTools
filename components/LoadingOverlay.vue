<template>
  <view v-if="show" class="loading-mask">
    <view class="loading-box">
      <view class="spinner"></view>
      <text class="loading-text">{{ text }}</text>
    </view>
  </view>
</template>

<script setup>
defineProps({
  show: { type: Boolean, default: false },
  text: { type: String, default: '转换中，请稍候...' }
})
</script>

<style scoped>
.loading-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(255, 255, 255, 0.85);
  z-index: 998;
  display: flex;
  align-items: center;
  justify-content: center;
}
.loading-box {
  display: flex;
  flex-direction: column;
  align-items: center;
}
.spinner {
  width: 64rpx;
  height: 64rpx;
  border: 4rpx solid #e8e8e8;
  border-top-color: #1677ff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
.loading-text {
  margin-top: 24rpx;
  font-size: 28rpx;
  color: #666;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
