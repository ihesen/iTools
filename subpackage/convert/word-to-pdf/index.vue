<template>
  <view class="page fmt-page">
    <view class="section-card" @tap="chooseWord">
      <view v-if="!filePath" class="upload-tip">
        <text class="upload-icon">+</text>
        <text>点击上传 Word 文件</text>
        <text class="sub">仅支持 docx，不超过 {{ maxMb }}MB</text>
      </view>
      <view v-else class="file-info">
        <text class="file-icon">📝</text>
        <view class="file-meta">
          <text class="file-name">{{ fileName }}</text>
          <text class="file-size">{{ fileSizeText }}</text>
        </view>
        <text class="change" @tap.stop="chooseWord">更换</text>
      </view>
    </view>

    <view class="action-wrap" v-if="filePath">
      <button class="btn-primary" :disabled="loading" @tap="onConvert">一键转换</button>
    </view>

    <view v-if="largeFileTip" class="fmt-tip">
      <text>文件超过 {{ largeMb }}MB 需观看激励视频解锁</text>
    </view>

    <PrivacyTip />
    <LoadingOverlay :show="loading" />
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { LIMITS, CONVERT_TYPES, STORAGE_KEYS } from '@/config/formatConstants.js'
import { readFileAsArrayBuffer, getFileInfo, bytesToMB } from '@/utils/file.js'
import { convertWordToPdf } from '../utils/wordToPdf.js'
import { requireRewarded, tryShowInterstitial } from '@/utils/ad.js'
import { addHistory } from '@/utils/history.js'
import PrivacyTip from '@/components/PrivacyTip.vue'
import LoadingOverlay from '@/components/LoadingOverlay.vue'
import { goPreviewPage } from '@/utils/previewCache.js'
import { isDocxFile } from '../utils/fileHelper.js'

const maxMb = LIMITS.WORD_MAX_SIZE_MB
const largeMb = LIMITS.WORD_LARGE_MB
const filePath = ref('')
const fileName = ref('')
const fileSizeText = ref('')
const fileSizeMb = ref(0)
const loading = ref(false)

const largeFileTip = computed(() => fileSizeMb.value > largeMb)

function chooseWord() {
  // #ifdef MP-WEIXIN
  uni.chooseMessageFile({
    count: 1,
    type: 'file',
    extension: ['docx', '.docx'],
    success: (res) => handleFile(res.tempFiles[0])
  })
  // #endif
  // #ifndef MP-WEIXIN
  uni.chooseFile({
    count: 1,
    extension: ['.docx'],
    success: (res) => handleFile(res.tempFiles[0])
  })
  // #endif
}

async function handleFile(file) {
  const name = file.name || ''
  if (!isDocxFile(file)) {
    uni.showToast({ title: '请选择 .docx 文件', icon: 'none' })
    return
  }
  try {
    const info = await getFileInfo(file.path)
    const mb = bytesToMB(info.size)
    if (mb > maxMb) {
      uni.showToast({ title: `文件不能超过${maxMb}MB`, icon: 'none' })
      return
    }
    filePath.value = file.path
    fileName.value = name || 'document.docx'
    fileSizeText.value = `${mb.toFixed(2)} MB`
    fileSizeMb.value = mb
  } catch (e) {
    uni.showToast({ title: e.message || '读取失败', icon: 'none' })
  }
}

async function onConvert() {
  if (!filePath.value) return
  if (fileSizeMb.value > largeMb) {
    const ok = await requireRewarded(
      STORAGE_KEYS.UNLOCK_LARGE_WORD,
      `文件较大（${fileSizeMb.value.toFixed(1)}MB），观看短视频即可解锁转换`
    )
    if (!ok) return
  }

  loading.value = true
  try {
    const buf = await readFileAsArrayBuffer(filePath.value)
    const { filePath: outPath } = await convertWordToPdf(buf)
    addHistory({
      type: CONVERT_TYPES.WORD_TO_PDF,
      thumb: '',
      outputPath: outPath,
      meta: { fileName: fileName.value }
    })
    tryShowInterstitial()
    goPreviewPage({
      type: CONVERT_TYPES.WORD_TO_PDF,
      path: outPath
    })
  } catch (e) {
    uni.showToast({ title: e.message || '转换失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.page {
  box-sizing: border-box;
}
</style>

