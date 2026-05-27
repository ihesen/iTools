<template>
  <view v-if="visible" class="guide-mask" @tap.stop>
    <view class="guide-box" @tap.stop>
      <view class="guide-title">使用指引</view>
      <view class="guide-steps">
        <view class="step" v-for="(s, i) in steps" :key="i">
          <view class="step-num">{{ i + 1 }}</view>
          <text class="step-text">{{ s }}</text>
        </view>
      </view>
      <button class="guide-btn" @tap="onClose">我知道了</button>
    </view>
  </view>
</template>

<script setup>
import { STORAGE_KEYS } from '@/config/formatConstants.js'

const props = defineProps({
  visible: { type: Boolean, default: false }
})
const emit = defineEmits(['update:visible', 'close'])

const steps = ['选择需要的转换功能', '上传文件（均在本地处理）', '一键转换后预览并保存']

function onClose() {
  uni.setStorageSync(STORAGE_KEYS.GUIDE_SHOWN, true)
  emit('update:visible', false)
  emit('close')
}
</script>

<style scoped>
.guide-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.45);
  z-index: 999;
  display: flex;
  align-items: center;
  justify-content: center;
}
.guide-box {
  width: 600rpx;
  background: #fff;
  border-radius: 24rpx;
  padding: 48rpx 40rpx 40rpx;
}
.guide-title {
  font-size: 36rpx;
  font-weight: 600;
  color: #333;
  text-align: center;
  margin-bottom: 32rpx;
}
.guide-steps {
  margin-bottom: 40rpx;
}
.step {
  display: flex;
  align-items: flex-start;
  margin-bottom: 24rpx;
}
.step-num {
  width: 44rpx;
  height: 44rpx;
  background: #1677ff;
  color: #fff;
  border-radius: 50%;
  font-size: 24rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-right: 20rpx;
}
.step-text {
  font-size: 28rpx;
  color: #666;
  line-height: 44rpx;
}
.guide-btn {
  background: #1677ff;
  color: #fff;
  border-radius: 12rpx;
  font-size: 30rpx;
  border: none;
}
</style>
