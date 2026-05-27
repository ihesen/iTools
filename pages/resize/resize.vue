<template>

	<view class="page img-page">

		<tool-nav-bar title="尺寸修改" />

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



		<view v-if="imageInfo" class="img-info-text">

			原图 {{ imageInfo.width }} × {{ imageInfo.height }} px

			<text v-if="resultPath"> → 输出 {{ targetWidth }} × {{ targetHeight }} px</text>

		</view>



		<!-- 预设尺寸 -->

		<view class="img-card">

			<view class="img-section-title">常用证件照尺寸</view>

			<view class="preset-grid">

				<view

					v-for="item in presets"

					:key="item.id"

					class="img-chip preset-chip"

					:class="{ active: selectedPreset === item.id }"

					@tap="selectPreset(item)"

				>

					<text class="img-chip-name">{{ item.name }}</text>

					<text class="img-chip-sub">{{ item.width }}×{{ item.height }}</text>

				</view>

			</view>

		</view>



		<!-- 自定义尺寸 -->

		<view class="img-card">

			<view class="img-section-title">自定义尺寸（px）</view>

			<view class="input-row">

				<input

					class="img-input"

					type="number"

					v-model="customWidth"

					placeholder="宽"

					@input="onCustomInput"

				/>

				<text class="x">×</text>

				<input

					class="img-input"

					type="number"

					v-model="customHeight"

					placeholder="高"

					@input="onCustomInput"

				/>

			</view>

			<view class="img-switch-row">

				<text>居中裁剪（填满目标比例）</text>

				<switch :checked="enableCrop" color="#07c160" @change="onCropToggle" />

			</view>

		</view>



		<view class="img-btn-group">

			<button class="img-btn img-btn-outline" @tap="onChoose">重新选择</button>

			<button class="img-btn img-btn-primary" :disabled="!srcPath || processing" @tap="onApply">

				{{ processing ? '处理中...' : '应用尺寸' }}

			</button>

			<button class="img-btn img-btn-secondary" :disabled="!resultPath || processing" @tap="onSave">

				保存到相册

			</button>

		</view>



		<canvas

			:canvas-id="canvasId"

			:id="canvasId"

			class="img-hidden-canvas"

			:style="{ width: canvasW + 'px', height: canvasH + 'px' }"

			:width="String(canvasW)"

			:height="String(canvasH)"

		/>

	</view>

</template>



<script>

import { CANVAS_ID, ID_PHOTO_PRESETS } from '@/utils/constants.js'

import {

	chooseImages,

	getImageInfo,

	resizeImage,

	calcCenterCrop,

	showLoading,

	hideLoading,

	showError

} from '@/utils/imageProcessor.js'

import { saveImageToAlbum } from '@/utils/permission.js'



export default {

	data() {

		return {

			canvasId: CANVAS_ID,

			presets: ID_PHOTO_PRESETS,

			srcPath: '',

			resultPath: '',

			imageInfo: null,

			selectedPreset: '1inch',

			customWidth: '295',

			customHeight: '413',

			targetWidth: 295,

			targetHeight: 413,

			enableCrop: true,

			processing: false,

			canvasW: 10,

			canvasH: 10

		}

	},

	onLoad() {

		const first = this.presets[0]

		if (first) this.selectPreset(first)

	},

	methods: {

		selectPreset(item) {

			this.selectedPreset = item.id

			this.targetWidth = item.width

			this.targetHeight = item.height

			this.customWidth = String(item.width)

			this.customHeight = String(item.height)

			this.canvasW = item.width

			this.canvasH = item.height

		},

		onCustomInput() {

			this.selectedPreset = ''

			const w = parseInt(this.customWidth, 10)

			const h = parseInt(this.customHeight, 10)

			if (w > 0 && h > 0) {

				this.targetWidth = w

				this.targetHeight = h

				this.canvasW = w

				this.canvasH = h

			}

		},

		onCropToggle(e) {

			this.enableCrop = e.detail.value

		},

		async onChoose() {

			try {

				const picked = await chooseImages(1)

				if (!picked.length) return

				this.srcPath = picked[0].path

				this.resultPath = ''

				this.imageInfo = await getImageInfo(this.srcPath)

			} catch (e) {

				showError(e)

			}

		},

		async onApply() {

			if (!this.srcPath || this.processing) return

			if (this.targetWidth < 1 || this.targetHeight < 1) {

				uni.showToast({ title: '请输入有效尺寸', icon: 'none' })

				return

			}

			this.processing = true

			showLoading('处理中...')

			try {

				const info = this.imageInfo || (await getImageInfo(this.srcPath))

				let crop = null

				if (this.enableCrop) {

					crop = calcCenterCrop(info.width, info.height, this.targetWidth, this.targetHeight)

				}

				this.canvasW = this.targetWidth

				this.canvasH = this.targetHeight

				await this.$nextTick()

				this.resultPath = await resizeImage(this.srcPath, {

					destWidth: this.targetWidth,

					destHeight: this.targetHeight,

					crop,

					quality: 0.92,

					fileType: 'jpg',

					canvasId: this.canvasId,

					componentInstance: this

				})

				uni.showToast({ title: '处理完成', icon: 'success' })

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

.preset-grid {

	display: flex;

	flex-wrap: wrap;

	gap: 16rpx;

}



.preset-chip {

	width: calc(50% - 8rpx);

}



.input-row {

	display: flex;

	align-items: center;

	gap: 16rpx;

}



.x {

	color: #999;

	font-size: 28rpx;

}

</style>


