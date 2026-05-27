<template>
  <!-- #ifdef MP-WEIXIN -->
  <view class="banner-wrap" v-if="showAd">
    <ad
      class="banner-ad"
      :unit-id="adUnitId"
      ad-intervals="30"
      @error="onError"
      @load="onLoad"
    ></ad>
  </view>
  <!-- #endif -->
</template>

<script setup>
import { ref, computed } from 'vue'
import { getBannerAdUnitId, isValidAdUnitId } from '@/utils/ad.js'

const adUnitId = getBannerAdUnitId()
const loaded = ref(false)
const failed = ref(false)

/** 未配置真实广告位时不渲染 <ad>，避免 wx://not-found */
const showAd = computed(() => isValidAdUnitId(adUnitId) && !failed.value)

function onError() {
  failed.value = true
}

function onLoad() {
  loaded.value = true
}
</script>

<style scoped>
.banner-wrap {
  width: 100%;
  min-height: 80rpx;
  background: #f5f7fa;
}
.banner-ad {
  width: 100%;
}
</style>
