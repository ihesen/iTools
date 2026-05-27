<template>
	<view class="page img-page">
		<tool-nav-bar title="图片压缩" />
		<view class="img-privacy-tip">
			<text class="img-privacy-icon">🔒</text>
			<text>图片均在本地处理，不会上传服务器</text>
		</view>

		<!-- 图片列表 -->
		<view class="img-section img-card">
			<view class="img-section-header">
				<text class="img-section-title">已选图片（{{ images.length }}/{{ maxCount }}）</text>
				<view v-if="images.length" class="section-actions">
					<text class="img-link-btn" @tap="onRemoveCurrent">删除当前</text>
					<text class="img-link-btn img-link-danger" @tap="onClearAll">清空重选</text>
				</view>
			</view>
			<scroll-view v-if="images.length" scroll-x class="thumb-scroll">
				<view
					v-for="(item, index) in images"
					:key="'img-' + index + '-' + item.path"
					class="thumb-item"
					:class="{ active: currentIndex === index }"
					@tap="currentIndex = index"
				>
					<image class="thumb" :src="item.path" mode="aspectFill" />
					<view class="thumb-del" @tap.stop="onRemove(index)">×</view>
					<view v-if="item.resultPath" class="badge">已压</view>
				</view>
				<view
					v-if="images.length < maxCount"
					class="thumb-item thumb-add"
					@tap="onChoose"
				>
					<text class="add-icon">+</text>
				</view>
			</scroll-view>
			<view v-else class="img-empty-box img-empty-box--lg" @tap="onChoose">
				<text class="img-empty-icon">+</text>
				<text class="img-empty-text">点击选择图片（最多 {{ maxCount }} 张）</text>
			</view>
		</view>

		<!-- 预览 -->
		<view v-if="currentImage" class="img-preview-box img-preview-box--compact">
			<image
				class="img-preview-img img-preview-img--tall"
				:key="previewImageKey"
				:src="previewPath"
				mode="aspectFit"
				@tap="previewLarge"
			/>
			<view v-if="currentImage" class="size-row">
				<text>原图 {{ currentImage.originSizeText }}</text>
				<template v-if="currentImage.resultPath">
					<text class="arrow">→</text>
					<text class="img-highlight">压缩后 {{ currentImage.resultSizeText }}</text>
					<text v-if="currentImage.keptOriginal" class="size-hint">（未减小，已保留原图）</text>
				</template>
			</view>
		</view>

		<!-- 参数 -->
		<view class="img-card">
			<view class="img-row">
				<text class="img-label">压缩质量</text>
				<text class="img-value">{{ quality }}%</text>
			</view>
			<slider
				:value="quality"
				min="10"
				max="100"
				step="5"
				activeColor="#07c160"
				@changing="onQualityChange"
				@change="onQualityChange"
			/>
			<view class="img-row">
				<text class="img-label">尺寸缩放</text>
				<text class="img-value">{{ scale }}%</text>
			</view>
			<slider
				:value="scale"
				min="10"
				max="100"
				step="5"
				activeColor="#07c160"
				@changing="onScaleChange"
				@change="onScaleChange"
			/>
		</view>

		<!-- 操作按钮 -->
		<view class="img-btn-group">
			<button class="img-btn img-btn-outline" @tap="onChoose">
				{{ images.length ? (canAddMore ? '继续添加' : '已达上限') : '选择图片' }}
			</button>
			<button class="img-btn img-btn-primary" :disabled="!images.length || processing" @tap="onCompress">
				{{ processing ? '压缩中...' : '开始压缩' }}
			</button>
			<button
				class="img-btn img-btn-secondary"
				:disabled="!hasResult || processing"
				@tap="onSaveCurrent"
			>
				保存当前到相册
			</button>
			<button
				class="img-btn img-btn-secondary"
				:disabled="!hasResult || processing"
				@tap="onSaveAll"
			>
				保存全部到相册
			</button>
		</view>

		<!-- 隐藏画布 -->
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
import { CANVAS_ID, MAX_IMAGE_COUNT } from '@/utils/constants.js'
import {
	chooseImages,
	compressImage,
	getImageInfo,
	getFileSize,
	formatFileSize,
	showLoading,
	hideLoading,
	showError
} from '@/utils/imageProcessor.js'
import { saveImageToAlbum } from '@/utils/permission.js'

export default {
	data() {
		return {
			canvasId: CANVAS_ID,
			maxCount: MAX_IMAGE_COUNT,
			images: [],
			currentIndex: 0,
			quality: 60,
			scale: 100,
			processing: false,
			canvasW: 10,
			canvasH: 10
		}
	},
	computed: {
		currentImage() {
			return this.images[this.currentIndex] || null
		},
		previewPath() {
			if (!this.currentImage) return ''
			return this.currentImage.resultPath || this.currentImage.path
		},
		previewImageKey() {
			if (!this.currentImage) return ''
			return `${this.currentIndex}-${this.currentImage.resultPath || this.currentImage.path}`
		},
		hasResult() {
			return this.images.some((i) => i.resultPath)
		},
		canAddMore() {
			return this.images.length < this.maxCount
		}
	},
	methods: {
		onQualityChange(e) {
			this.quality = e.detail.value
		},
		onScaleChange(e) {
			this.scale = e.detail.value
		},
		/** 删除指定下标图片 */
		onRemove(index) {
			if (index < 0 || index >= this.images.length) return
			this.images.splice(index, 1)
			this.fixCurrentIndex(index)
		},
		/** 删除当前预览的图片 */
		onRemoveCurrent() {
			if (!this.images.length) return
			uni.showModal({
				title: '删除图片',
				content: '确定删除当前这张图片吗？',
				success: (res) => {
					if (res.confirm) {
						this.onRemove(this.currentIndex)
						uni.showToast({ title: '已删除', icon: 'none' })
					}
				}
			})
		},
		/** 清空全部并支持重新选择 */
		onClearAll() {
			if (!this.images.length) return
			uni.showModal({
				title: '清空重选',
				content: '将清空全部已选图片，可重新选择，是否继续？',
				success: (res) => {
					if (res.confirm) {
						this.images = []
						this.currentIndex = 0
						uni.showToast({ title: '已清空', icon: 'none' })
					}
				}
			})
		},
		/** 删除后校正当前选中下标 */
		fixCurrentIndex(removedIndex) {
			if (!this.images.length) {
				this.currentIndex = 0
				return
			}
			if (this.currentIndex > removedIndex) {
				this.currentIndex--
			} else if (this.currentIndex >= this.images.length) {
				this.currentIndex = this.images.length - 1
			}
		},
		async onChoose() {
			try {
				const remain = this.maxCount - this.images.length
				if (remain <= 0) {
					uni.showToast({ title: `最多 ${this.maxCount} 张，请先删除再添加`, icon: 'none' })
					return
				}
				const picked = await chooseImages(remain)
				for (const item of picked) {
					this.images.push({
						path: item.path,
						resultPath: '',
						keptOriginal: false,
						originSize: item.size,
						originSizeText: formatFileSize(item.size),
						resultSize: 0,
						resultSizeText: ''
					})
				}
				if (this.currentIndex >= this.images.length) {
					this.currentIndex = 0
				}
			} catch (e) {
				showError(e)
			}
		},
		/** 同步隐藏 canvas 尺寸（须与导出尺寸一致，否则竖图等会导出空白） */
		async syncCanvasSize(filePath) {
			const info = await getImageInfo(filePath)
			const ratio = this.scale / 100
			let w = Math.max(1, Math.round(info.width * ratio))
			let h = Math.max(1, Math.round(info.height * ratio))
			const maxSide = 4096
			if (w > maxSide || h > maxSide) {
				const r = Math.min(maxSide / w, maxSide / h)
				w = Math.round(w * r)
				h = Math.round(h * r)
			}
			this.canvasW = w
			this.canvasH = h
			await this.$nextTick()
			await new Promise((resolve) => setTimeout(resolve, 150))
		},
		async onCompress() {
			if (!this.images.length || this.processing) return
			this.processing = true
			showLoading('压缩中...')
			try {
				let keptCount = 0
				for (let i = 0; i < this.images.length; i++) {
					const item = this.images[i]
					await this.syncCanvasSize(item.path)
					const { path: resultPath, keptOriginal } = await compressImage(item.path, {
						quality: this.quality,
						scale: this.scale,
						canvasId: this.canvasId,
						componentInstance: this
					})
					if (keptOriginal) keptCount++
					const resultSize = await getFileSize(resultPath)
					const updated = {
						...item,
						resultPath,
						keptOriginal,
						resultSize,
						resultSizeText: formatFileSize(resultSize)
					}
					this.images.splice(i, 1, updated)
					await this.$nextTick()
				}
				const msg =
					keptCount > 0
						? `完成，${keptCount} 张未减小已保留原图`
						: '压缩完成'
				uni.showToast({ title: msg, icon: keptCount > 0 ? 'none' : 'success' })
			} catch (e) {
				showError(e)
			} finally {
				this.processing = false
				hideLoading()
			}
		},
		previewLarge() {
			const urls = this.images.map((i) => i.resultPath || i.path)
			uni.previewImage({ urls, current: urls[this.currentIndex] })
		},
		async onSaveCurrent() {
			const item = this.currentImage
			if (!item || !item.resultPath) return
			await this.saveOne(item.resultPath)
		},
		async onSaveAll() {
			const list = this.images.filter((i) => i.resultPath)
			if (!list.length) return
			showLoading('保存中...')
			let ok = 0
			try {
				for (const item of list) {
					try {
						await saveImageToAlbum(item.resultPath)
						ok++
					} catch (e) {
						showError(e)
						break
					}
				}
				if (ok > 0) {
					uni.showToast({ title: `已保存 ${ok} 张`, icon: 'success' })
				}
			} finally {
				hideLoading()
			}
		},
		async saveOne(path) {
			showLoading('保存中...')
			try {
				await saveImageToAlbum(path)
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
.img-section-header .img-section-title {
	margin-bottom: 0;
}

.section-actions {
	display: flex;
	gap: 24rpx;
}

.thumb-scroll {
	white-space: nowrap;
}

.thumb-item {
	display: inline-block;
	width: 140rpx;
	height: 140rpx;
	margin-right: 16rpx;
	border-radius: 14rpx;
	overflow: hidden;
	position: relative;
	border: 4rpx solid transparent;
	vertical-align: top;
	box-shadow: 0 4rpx 12rpx rgba(7, 193, 96, 0.08);
}

.thumb-item.active {
	border-color: #07c160;
}

.thumb {
	width: 100%;
	height: 100%;
}

.thumb-del {
	position: absolute;
	top: 0;
	right: 0;
	width: 40rpx;
	height: 40rpx;
	background: rgba(0, 0, 0, 0.55);
	color: #fff;
	font-size: 32rpx;
	line-height: 36rpx;
	text-align: center;
	border-radius: 0 14rpx 0 12rpx;
	z-index: 2;
}

.thumb-add {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	background: #f6fffa;
	border: 2rpx dashed #b7eb8f;
	vertical-align: top;
}

.thumb-add .add-icon {
	font-size: 48rpx;
	color: #07c160;
	line-height: 1;
}

.badge {
	position: absolute;
	right: 0;
	bottom: 0;
	background: #07c160;
	color: #fff;
	font-size: 20rpx;
	padding: 4rpx 8rpx;
	border-radius: 8rpx 0 0 0;
	z-index: 1;
}

.size-row {
	display: flex;
	justify-content: center;
	align-items: center;
	flex-wrap: wrap;
	font-size: 24rpx;
	color: #666;
	margin-top: 16rpx;
	gap: 12rpx;
}

.arrow {
	color: #ccc;
}

.size-hint {
	font-size: 22rpx;
	color: #e6a23c;
}
</style>
