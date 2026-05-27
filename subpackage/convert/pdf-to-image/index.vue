<template>
  <view class="page fmt-page">
    <view class="section-card" @tap="choosePdf">
      <view v-if="!pdfPath" class="upload-tip">
        <text class="upload-icon">+</text>
        <text>点击上传 PDF 文件</text>
        <text class="sub">单个文件不超过 {{ maxMb }}MB</text>
      </view>
      <view v-else class="file-info">
        <text class="file-icon">📄</text>
        <view class="file-meta">
          <text class="file-name">{{ pdfName }}</text>
          <text class="file-size">{{ pdfSizeText }}</text>
        </view>
        <text class="change" @tap.stop="choosePdf">更换</text>
      </view>
    </view>

    <view class="section-card" v-if="pdfPath && totalPages > 0">
      <view class="label">导出范围</view>
      <radio-group @change="onRangeChange" class="radio-row">
        <label class="radio-item">
          <radio value="all" :checked="exportRange === 'all'" color="#1677ff" />
          <text>全部页面（共 {{ totalPages }} 页，最多 {{ maxExportPages }} 页）</text>
        </label>
        <label class="radio-item">
          <radio value="single" :checked="exportRange === 'single'" color="#1677ff" />
          <text>指定页面</text>
        </label>
      </radio-group>
      <view v-if="exportRange === 'single'" class="page-input-wrap">
        <input
          class="page-input"
          type="number"
          v-model="singlePage"
          placeholder="输入页码，如 1"
        />
      </view>
    </view>

    <view class="action-wrap" v-if="pdfPath">
      <button class="btn-primary" :disabled="loading" @tap="onConvert">一键转换</button>
    </view>

    <PrivacyTip />
    <LoadingOverlay :show="loading" :text="loadingText" />
  </view>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { preloadCommonPdfCmaps, ensurePdfFontAssetsReady } from '../utils/pdfFontConfig.js'
import { LIMITS, CONVERT_TYPES } from '@/config/formatConstants.js'
import { readFileAsArrayBuffer, getFileInfo, bytesToMB } from '@/utils/file.js'
import {
  loadPdfDocument,
  convertPdfToImages,
  clearPdfDocumentCache
} from '../utils/pdfToImage.js'
import { tryShowInterstitial } from '@/utils/ad.js'
import { addHistory } from '@/utils/history.js'
import PrivacyTip from '@/components/PrivacyTip.vue'
import LoadingOverlay from '@/components/LoadingOverlay.vue'
import { goPreviewPage } from '@/utils/previewCache.js'
import { isPdfFile } from '../utils/fileHelper.js'

onMounted(() => {
  preloadCommonPdfCmaps()
  ensurePdfFontAssetsReady().catch((e) => {
    console.warn('pdf font assets', e)
  })
})

onUnmounted(() => {
  clearPdfDocumentCache()
  pdfBuffer.value = null
})

const maxMb = LIMITS.PDF_MAX_SIZE_MB
const maxExportPages = LIMITS.PDF_MAX_EXPORT_PAGES
const pdfPath = ref('')
const pdfName = ref('')
const pdfSizeText = ref('')
const pdfBuffer = ref(null)
const totalPages = ref(0)
const exportRange = ref('all')
const singlePage = ref('1')
const loading = ref(false)
const loadingText = ref('转换中，请稍候...')

function choosePdf() {
  // #ifdef MP-WEIXIN
  uni.chooseMessageFile({
    count: 1,
    type: 'file',
    extension: ['pdf'],
    success: async (res) => {
      await handleFile(res.tempFiles[0])
    }
  })
  // #endif
  // #ifndef MP-WEIXIN
  uni.chooseFile({
    count: 1,
    extension: ['.pdf'],
    success: async (res) => {
      const f = res.tempFiles[0]
      await handleFile(f)
    }
  })
  // #endif
}

async function handleFile(file) {
  if (!isPdfFile(file)) {
    uni.showToast({ title: '请选择 PDF 文件', icon: 'none' })
    return
  }
  try {
    const info = await getFileInfo(file.path)
    const mb = bytesToMB(info.size)
    if (mb > maxMb) {
      uni.showToast({ title: `文件不能超过${maxMb}MB`, icon: 'none' })
      return
    }
    clearPdfDocumentCache()
    pdfPath.value = file.path
    pdfName.value = file.name || 'document.pdf'
    pdfSizeText.value = `${mb.toFixed(2)} MB`
    loading.value = true
    loadingText.value = '解析 PDF 中...'
    const buf = await readFileAsArrayBuffer(file.path)
    pdfBuffer.value = buf
    const pdf = await loadPdfDocument(buf)
    const pages = pdf.numPages
    const maxSelect = LIMITS.PDF_MAX_SELECT_PAGES || 80
    if (pages > maxSelect) {
      uni.showToast({
        title: `页数过多（${pages}页），请拆分或指定单页`,
        icon: 'none',
        duration: 3500
      })
      pdfPath.value = ''
      pdfBuffer.value = null
      return
    }
    totalPages.value = pages
    if (pages > (LIMITS.PDF_WARN_EXPORT_PAGES || 8)) {
      uni.showToast({
        title: `共 ${pages} 页，建议指定单页或分批（最多 ${LIMITS.PDF_MAX_EXPORT_PAGES} 页）`,
        icon: 'none',
        duration: 3500
      })
    }
  } catch (e) {
    const msg = (e && e.message) || '文件读取失败'
    const tip =
      msg.includes('PDF 引擎') || msg.includes('module') || msg.includes('pdf.js')
        ? 'PDF 引擎加载失败'
        : msg
    uni.showToast({ title: tip, icon: 'none', duration: 3000 })
    pdfPath.value = ''
  } finally {
    loading.value = false
    loadingText.value = '转换中，请稍候...'
  }
}

function onRangeChange(e) {
  exportRange.value = e.detail.value
}

async function onConvert() {
  if (!pdfBuffer.value) return
  const scale = 2.2
  const jpegQuality = 0.94

  let pageIndexes = null
  if (exportRange.value === 'single') {
    const n = parseInt(singlePage.value, 10)
    if (!n || n < 1 || n > totalPages.value) {
      uni.showToast({ title: '请输入有效页码', icon: 'none' })
      return
    }
    pageIndexes = [n]
  } else if (totalPages.value > LIMITS.PDF_MAX_EXPORT_PAGES) {
    uni.showToast({
      title: `页数过多，请指定页码（最多 ${LIMITS.PDF_MAX_EXPORT_PAGES} 页）`,
      icon: 'none',
      duration: 3000
    })
    return
  }

  loading.value = true
  loadingText.value = '准备转换...'
  try {
    const { paths } = await convertPdfToImages(pdfBuffer.value, {
      scale,
      jpegQuality,
      qualityTier: 'normal',
      pageIndexes,
      onProgress: ({ current, total, page, phase, subphase }) => {
        if (phase === 'load') {
          loadingText.value = `加载第 ${page} 页（${current}/${total}）...`
        } else if (phase === 'parse') {
          loadingText.value = `解析第 ${page} 页（${current}/${total}）...`
        } else if (phase === 'render') {
          loadingText.value = subphase
            ? `渲染第 ${page} 页·${subphase}...`
            : `渲染第 ${page} 页（${current}/${total}）...`
        } else {
          loadingText.value = `正在转换第 ${page} 页（${current}/${total}）...`
        }
      }
    })
    addHistory({
      type: CONVERT_TYPES.PDF_TO_IMAGE,
      thumb: paths[0],
      outputPaths: paths,
      outputPath: paths[0],
      meta: { count: paths.length, quality: 'normal' }
    })
    tryShowInterstitial()
    goPreviewPage({
      type: CONVERT_TYPES.PDF_TO_IMAGE,
      paths,
      thumb: paths[0]
    })
  } catch (e) {
    uni.showToast({ title: e.message || '转换失败', icon: 'none', duration: 3500 })
  } finally {
    loading.value = false
    clearPdfDocumentCache()
  }
}
</script>

<style scoped>
.page-input-wrap {
  margin-top: 20rpx;
}
</style>
