<template>

	<view class="page img-page">

		<tool-nav-bar title="格式转换" />

		<view class="img-privacy-tip">

			<text class="img-privacy-icon">🔒</text>

			<text>图片均在本地处理，不会上传服务器</text>

		</view>



		<view v-if="srcPath" class="img-preview-box" @tap="onChoose">

			<image

				class="img-preview-img"

				:src="resultPath || srcPath"

				mode="aspectFit"

			/>

		</view>

		<view v-else class="img-card" @tap="onChoose">

			<view class="img-empty-box img-empty-box--lg">

				<text class="img-empty-icon">+</text>

				<text class="img-empty-text">选择一张图片</text>

			</view>

		</view>



		<view v-if="srcPath" class="img-info-text">

			目标格式：<text class="img-highlight">{{ currentFormatLabel }}</text>

			<text v-if="actualFormat" class="actual-format">

				（已转换：{{ actualFormatLabel }}）

			</text>

		</view>



		<!-- 格式选择 -->

		<view class="img-card">

			<view class="img-section-title">目标格式</view>

			<view class="format-row">

				<view

					v-for="fmt in formats"

					:key="fmt.id"

					class="img-format-chip"

					:class="{ active: targetFormat === fmt.id }"

					@tap="targetFormat = fmt.id"

				>

					{{ fmt.label }}

				</view>

			</view>

			<view class="img-hint">支持 JPG、PNG、JPEG，均在本地转换</view>

		</view>



		<view class="img-card">

			<view class="img-row">

				<text class="img-label">输出质量</text>

				<text class="img-value">{{ quality }}%</text>

			</view>

			<slider

				:value="quality"

				min="50"

				max="100"

				step="5"

				activeColor="#07c160"

				@changing="onQualityChange"

				@change="onQualityChange"

			/>

		</view>



		<view class="img-btn-group">

			<button class="img-btn img-btn-outline" @tap="onChoose">重新选择</button>

			<button class="img-btn img-btn-primary" :disabled="!srcPath || processing" @tap="onConvert">

				{{ processing ? '转换中...' : '开始转换' }}

			</button>

			<button class="img-btn img-btn-secondary" :disabled="!resultPath || processing" @tap="onSave">

				保存到相册

			</button>

		</view>



		<!-- Canvas 2D：微信小程序格式导出 -->

		<canvas type="2d" :id="canvas2dId" class="img-hidden-canvas" />

	</view>

</template>



<script>

import { CONVERT_CANVAS_2D_ID, IMAGE_FORMATS } from '@/utils/constants.js'

import {

	chooseImages,

	convertFormat,

	showLoading,

	hideLoading,

	showError

} from '@/utils/imageProcessor.js'

import { saveImageToAlbum } from '@/utils/permission.js'



export default {

	data() {

		return {

			canvas2dId: CONVERT_CANVAS_2D_ID,

			formats: IMAGE_FORMATS,

			srcPath: '',

			resultPath: '',

			actualFormat: '',

			targetFormat: 'jpg',

			quality: 90,

			processing: false

		}

	},

	computed: {

		currentFormatLabel() {

			const f = this.formats.find((i) => i.id === this.targetFormat)

			return f ? f.label : ''

		},

		actualFormatLabel() {

			const f = this.formats.find((i) => i.id === this.actualFormat)

			return f ? f.label : (this.actualFormat || '').toUpperCase()

		}

	},

	methods: {

		onQualityChange(e) {

			this.quality = e.detail.value

		},

		async onChoose() {

			try {

				const picked = await chooseImages(1)

				if (!picked.length) return

				this.srcPath = picked[0].path

				this.resultPath = ''

				this.actualFormat = ''

			} catch (e) {

				showError(e)

			}

		},

		async onConvert() {

			if (!this.srcPath || this.processing) return

			const fmt = this.formats.find((f) => f.id === this.targetFormat)

			if (!fmt) return



			this.processing = true

			showLoading('转换中...')

			try {

				await this.$nextTick()

				const result = await convertFormat(this.srcPath, fmt.fileType, {

					quality: this.quality / 100,

					canvas2dId: this.canvas2dId,

					componentInstance: this

				})

				this.resultPath = result.path

				this.actualFormat = result.format

				const tip =

					result.format === fmt.fileType

						? '转换完成'

						: `已导出为 ${this.actualFormatLabel}`

				uni.showToast({ title: tip, icon: 'success' })

			} catch (e) {

				showError(e)

			} finally {

				this.processing = false

				hideLoading()

			}

		},

		async onSave() {

			if (!this.resultPath) return

			showLoading('保存中...')

			try {

				await saveImageToAlbum(this.resultPath)

				uni.showToast({ title: '已保存到相册', icon: 'success' })

			} catch (e) {

				showError(e)

			} finally {

				hideLoading()

			}

		}

	}

}

</script>



<style scoped>

.format-row {

	display: flex;

	gap: 20rpx;

}



.actual-format {

	color: #666;

	font-size: 24rpx;

}

</style>


