<template>
  <view class="privacy-tip">
    <text class="icon">🔒</text>
    <text class="text">{{ text }}</text>
  </view>
</template>

<script setup>
defineProps({
  text: {
    type: String,
    default: '所有文件均在本地处理，不上传云端，保护您的隐私'
  }
})
</script>

<style scoped>
.privacy-tip {
  box-sizing: border-box;
}
</style>
