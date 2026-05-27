<template>
	<view class="page img-page--fixed">
		<tool-nav-bar title="图片拼接" />

		<scroll-view
			class="page-scroll"
			:scroll-y="!dragging"
			:show-scrollbar="false"
			:enable-back-to-top="false"
		>
			<view class="img-main-card">
				<view class="card-head">
					<view class="card-head-text">
						<text class="card-title">图片拼接</text>
						<text class="card-sub">多图合一 · 自由排版</text>
					</view>
					<view class="steps">
						<view class="step" :class="{ active: stepIndex >= 1 }">
							<text class="step-num">1</text>
							<text class="step-label">选图</text>
						</view>
						<view class="step-line" />
						<view class="step" :class="{ active: stepIndex >= 2 }">
							<text class="step-num">2</text>
							<text class="step-label">拼接</text>
						</view>
						<view class="step-line" />
						<view class="step" :class="{ active: stepIndex >= 3 }">
							<text class="step-num">3</text>
							<text class="step-label">保存</text>
						</view>
					</view>
				</view>

				<!-- 编辑态 -->
				<block v-if="!previewMode">
				<view v-if="!images.length" class="pick-empty" @tap="showPickSheet">
					<view class="pick-icon-wrap">
						<text class="pick-icon">↑</text>
					</view>
					<text class="pick-title">点击选择图片</text>
					<text class="pick-hint">至少选择 {{ minCount }} 张，最多 {{ maxCount }} 张</text>
				</view>

				<block v-else>
					<view class="list-bar">
						<text class="list-count">{{ images.length }}/{{ maxCount }}</text>
						<text class="list-tip">点击看大图，长按拖动排序</text>
						<text class="list-clear" @tap="onClearAll">清空</text>
					</view>

					<view class="thumb-grid" :class="{ 'is-dragging': dragging }">
						<view
							v-for="(item, index) in images"
							:key="item.id"
							class="thumb-item"
							:class="{ 'is-drag-slot': dragging && dragIndex === index }"
						>
							<view class="thumb-body">
								<image
									class="thumb-img"
									:src="item.path"
									mode="aspectFill"
									:show-menu-by-longpress="false"
								/>
								<view
									class="thumb-touch"
									@tap.stop="onThumbTap(index)"
									@touchstart="onThumbTouchStart(index, $event)"
									@touchmove="onThumbTouchMove"
									@touchend="onThumbTouchEnd"
									@touchcancel="onThumbTouchEnd"
								/>
							</view>
							<view class="thumb-del" @tap.stop="onDelTap(index)">
								×
							</view>
						</view>
					</view>

					<view
						v-if="images.length < maxCount"
						class="btn-add-more"
						@tap="showPickSheet"
					>
						<text class="btn-add-icon">+</text>
						<text>继续添加图片</text>
					</view>

					<view class="dir-tabs">
						<view
							class="dir-tab"
							:class="{ active: direction === 'horizontal' }"
							@tap="direction = 'horizontal'"
						>
							横向拼接
						</view>
						<view
							class="dir-tab"
							:class="{ active: direction === 'vertical' }"
							@tap="direction = 'vertical'"
						>
							竖向拼接
						</view>
					</view>

					<view class="gap-row">
						<text class="gap-label">图片间距</text>
						<text class="gap-value">{{ gap }}px</text>
					</view>
					<slider
						:value="gap"
						min="0"
						max="80"
						step="2"
						activeColor="#07c160"
						backgroundColor="#e8f8ef"
						block-size="18"
						@changing="onGapChange"
						@change="onGapChange"
					/>

					<view class="info-banner">
						<text class="info-icon">i</text>
						<text class="info-text">建议从相册选择原图；会话导入可能是压缩图。点击看大图，长按拖动排序</text>
					</view>
				</block>
				</block>

				<!-- 预览态 -->
				<block v-else>
					<view class="preview-wrap">
						<image
							class="preview-result"
							:src="resultPath"
							mode="widthFix"
							@tap="onPreviewLarge"
						/>
					</view>
					<text class="preview-tip">点击图片全屏查看；输出尺寸 {{ resultMeta.width || '—' }}×{{ resultMeta.height || '—' }} px</text>
				</block>
			</view>
		</scroll-view>

		<stitch-drag-ghost
			ref="dragGhost"
			:visible="dragging"
			:src="ghostPath"
			:size="ghostSize"
		/>

		<view
			v-if="dragging"
			class="drag-mask"
			@touchmove.stop.prevent="onMaskTouchMove"
			@touchend.stop="onThumbTouchEnd"
			@touchcancel.stop="onThumbTouchEnd"
		/>

		<view class="img-bottom-bar">
			<block v-if="!previewMode">
				<button class="img-bar-btn img-bar-btn-outline" @tap="showPickSheet">
					<text class="bar-btn-icon">🖼</text>
					<text>添加图片</text>
				</button>
				<button
					class="img-bar-btn img-bar-btn-primary"
					:disabled="images.length < minCount || stitching"
					@tap="onPreview"
				>
					<text class="bar-btn-icon">👁</text>
					<text>{{ stitching ? '生成中...' : '预览效果' }}</text>
				</button>
			</block>
			<block v-else>
				<button class="img-bar-btn img-bar-btn-outline" @tap="onRemake">重新制作</button>
				<button class="img-bar-btn img-bar-btn-primary" :disabled="!resultPath" @tap="onSave">
					保存图片
				</button>
			</block>
		</view>

		<canvas
			type="2d"
			:id="canvasId"
			class="img-hidden-canvas"
		/>
	</view>
</template>

<script>
import {
	STITCH_MIN_COUNT,
	STITCH_MAX_COUNT,
	STITCH_CANVAS_2D_ID,
	loadImageInfos,
	computePlacements,
	stitchToTempFile,
	analyzeSourceResolution
} from '@/utils/imageStitch.js'
import { showLoading, hideLoading, showError } from '@/utils/imageProcessor.js'
import { saveImageToAlbum } from '@/utils/permission.js'
import StitchDragGhost from '@/components/stitch-drag-ghost/stitch-drag-ghost.vue'

let uid = 0
function nextId() {
	uid += 1
	return `stitch-${Date.now()}-${uid}`
}

export default {
	components: { StitchDragGhost },
	data() {
		return {
			canvasId: STITCH_CANVAS_2D_ID,
			minCount: STITCH_MIN_COUNT,
			maxCount: STITCH_MAX_COUNT,
			images: [],
			direction: 'vertical',
			gap: 0,
			previewMode: false,
			resultPath: '',
			resultMeta: { width: 0, height: 0 },
			stitching: false,
			dragging: false,
			dragIndex: -1,
			ghostPath: '',
			ghostSize: 0,
			gridMetrics: null,
			_pressTimer: null,
			_pressIndex: -1,
			_pressX: 0,
			_pressY: 0,
			_suppressTap: false,
			_longPressTriggered: false,
			_lastTouch: null,
			_reorderScheduled: false,
			_pendingTouch: null
		}
	},
	computed: {
		stepIndex() {
			if (this.previewMode) return 3
			if (this.images.length >= this.minCount) return 2
			return 1
		}
	},
	watch: {
		direction() {
			this.resetPreview()
		},
		gap() {
			this.resetPreview()
		}
	},
	methods: {
		resetPreview() {
			this.previewMode = false
			this.resultPath = ''
			this.resultMeta = { width: 0, height: 0 }
		},
		onGapChange(e) {
			this.gap = e.detail.value
		},
		showPickSheet() {
			const remain = this.maxCount - this.images.length
			if (remain <= 0) {
				uni.showToast({ title: `最多 ${this.maxCount} 张`, icon: 'none' })
				return
			}
			uni.showActionSheet({
				itemList: ['从相册选择', '从微信会话导入', '拍照'],
				success: (res) => {
					if (res.tapIndex === 0) this.pickFromAlbum(remain)
					else if (res.tapIndex === 1) this.pickFromWeChat(remain)
					else if (res.tapIndex === 2) this.pickFromCamera()
				}
			})
		},
		pickFromAlbum(count) {
			uni.chooseImage({
				count,
				sizeType: ['original'],
				sourceType: ['album'],
				success: (res) => this.appendPaths(res.tempFilePaths || [])
			})
		},
		pickFromCamera() {
			if (this.images.length >= this.maxCount) return
			uni.chooseImage({
				count: 1,
				sizeType: ['original'],
				sourceType: ['camera'],
				success: (res) => this.appendPaths(res.tempFilePaths || [])
			})
		},
		pickFromWeChat(count) {
			// #ifdef MP-WEIXIN
			uni.chooseMessageFile({
				count,
				type: 'image',
				success: (res) => {
					const paths = (res.tempFiles || []).map((f) => f.path)
					this.appendPaths(paths)
				},
				fail: (err) => {
					if (err && String(err.errMsg).indexOf('cancel') === -1) {
						showError(err, '导入失败')
					}
				}
			})
			// #endif
			// #ifndef MP-WEIXIN
			uni.showToast({ title: '请在微信小程序中使用', icon: 'none' })
			// #endif
		},
		appendPaths(paths) {
			const remain = this.maxCount - this.images.length
			const add = paths.slice(0, remain).map((path) => ({ id: nextId(), path }))
			this.images = this.images.concat(add)
			if (paths.length > remain) {
				uni.showToast({ title: `最多 ${this.maxCount} 张`, icon: 'none' })
			}
		},
		onRemove(index) {
			this.clearPressTimer()
			this.images.splice(index, 1)
			if (this.previewMode) this.previewMode = false
			this.resultPath = ''
			this.resultMeta = { width: 0, height: 0 }
		},
		onDelTap(index) {
			if (this.dragging) return
			this.onRemove(index)
		},
		onThumbTap(index) {
			if (this.dragging || this._suppressTap || this._longPressTriggered) return
			const urls = this.images.map((i) => i.path)
			if (!urls.length || index < 0 || index >= urls.length) return
			uni.previewImage({
				urls,
				current: urls[index]
			})
		},
		onClearAll() {
			if (!this.images.length) return
			uni.showModal({
				title: '清空图片',
				content: '确定清空已选图片吗？',
				success: (res) => {
					if (res.confirm) {
						this.images = []
						this.previewMode = false
						this.resultPath = ''
						this.resultMeta = { width: 0, height: 0 }
					}
				}
			})
		},
		measureGrid() {
			return new Promise((resolve) => {
				const query = uni.createSelectorQuery().in(this)
				query.select('.thumb-grid').boundingClientRect()
				query.select('.thumb-item').boundingClientRect()
				query.exec((res) => {
					const grid = res && res[0]
					const cell = res && res[1]
					if (!grid || !cell) {
						this.gridMetrics = null
						resolve(null)
						return
					}
					const sys = uni.getSystemInfoSync()
					const gap = (16 / 750) * sys.windowWidth
					this.gridMetrics = {
						left: grid.left,
						top: grid.top,
						cellW: cell.width,
						cellH: cell.height,
						gap,
						cols: 3
					}
					resolve(this.gridMetrics)
				})
			})
		},
		clearPressTimer() {
			if (this._pressTimer) {
				clearTimeout(this._pressTimer)
				this._pressTimer = null
			}
		},
		onThumbTouchStart(index, e) {
			if (this.dragging) return
			const touch = e.touches && e.touches[0]
			if (!touch) return
			this.clearPressTimer()
			this._pressIndex = index
			this._pressX = touch.clientX
			this._pressY = touch.clientY
			this._longPressTriggered = false
			this.measureGrid()
			this._lastTouch = touch
			this._pressTimer = setTimeout(() => {
				this._pressTimer = null
				const t = this._lastTouch || touch
				this.beginDrag(index, t)
			}, 420)
		},
		beginDrag(index, touch) {
			const item = this.images[index]
			if (!item || !touch || this.dragging) return
			this._longPressTriggered = true
			this._suppressTap = true
			const m = this.gridMetrics
			this.ghostSize = m && m.cellW ? Math.round(m.cellW) : 0
			this.dragIndex = index
			this.ghostPath = item.path
			this.setGhostPosition(touch)
			this.dragging = true
			// #ifdef MP-WEIXIN
			uni.vibrateShort({ type: 'light' })
			// #endif
		},
		setGhostPosition(touch) {
			if (!touch) return
			const ghost = this.$refs.dragGhost
			if (ghost) ghost.move(touch.clientX, touch.clientY)
		},
		scheduleReorder(touch) {
			this._pendingTouch = touch
			if (this._reorderScheduled) return
			this._reorderScheduled = true
			const run = () => {
				this._reorderScheduled = false
				if (!this.dragging || !this._pendingTouch) return
				const over = this.getIndexFromTouch(this._pendingTouch)
				if (over !== this.dragIndex) {
					this.moveItem(this.dragIndex, over)
					this.dragIndex = over
				}
			}
			if (typeof requestAnimationFrame === 'function') {
				requestAnimationFrame(run)
			} else {
				setTimeout(run, 16)
			}
		},
		updateDragPosition(touch) {
			if (!touch) return
			this.setGhostPosition(touch)
			this.scheduleReorder(touch)
		},
		onThumbTouchMove(e) {
			const touch = e.touches && e.touches[0]
			if (!touch) return

			this._lastTouch = touch

			if (this.dragging) {
				this.updateDragPosition(touch)
				return
			}

			const dx = touch.clientX - this._pressX
			const dy = touch.clientY - this._pressY
			if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.3) {
				this.clearPressTimer()
			}
		},
		onMaskTouchMove(e) {
			if (!this.dragging) return
			const touch = e.touches && e.touches[0]
			this.updateDragPosition(touch)
		},
		onThumbTouchEnd() {
			this.clearPressTimer()
			if (this.dragging) {
				this.onDragEnd()
			}
		},
		getIndexFromTouch(touch) {
			const len = this.images.length
			if (!len || !touch) return this.dragIndex
			const m = this.gridMetrics
			if (!m || !m.cellW || !m.cellH) return this.dragIndex

			const stepX = m.cellW + m.gap
			const stepY = m.cellH + m.gap
			let col = Math.floor((touch.clientX - m.left + stepX * 0.5) / stepX)
			let row = Math.floor((touch.clientY - m.top + stepY * 0.5) / stepY)
			col = Math.max(0, Math.min(m.cols - 1, col))
			const maxRow = Math.max(0, Math.ceil(len / m.cols) - 1)
			row = Math.max(0, Math.min(maxRow, row))

			let idx = row * m.cols + col
			if (idx >= len) idx = len - 1
			return idx
		},
		moveItem(from, to) {
			if (from === to || from < 0 || to < 0 || from >= this.images.length || to >= this.images.length) {
				return
			}
			const [item] = this.images.splice(from, 1)
			this.images.splice(to, 0, item)
		},
		onDragEnd() {
			if (!this.dragging) return
			if (this._pendingTouch) {
				const over = this.getIndexFromTouch(this._pendingTouch)
				if (over !== this.dragIndex) {
					this.moveItem(this.dragIndex, over)
				}
			}
			this.dragging = false
			this.dragIndex = -1
			this.ghostPath = ''
			this.ghostSize = 0
			const ghost = this.$refs.dragGhost
			if (ghost) ghost.reset()
			this.gridMetrics = null
			this._pendingTouch = null
			this._reorderScheduled = false
			setTimeout(() => {
				this._suppressTap = false
				this._longPressTriggered = false
			}, 350)
		},
		async onPreview() {
			if (this.images.length < this.minCount || this.stitching) return
			this.stitching = true
			showLoading('拼接中...')
			try {
				const paths = this.images.map((i) => i.path)
				const infos = await loadImageInfos(paths)
				const sourceInfo = analyzeSourceResolution(infos)
				const { placements, totalWidth, totalHeight, wasScaled } = computePlacements(
					infos,
					this.direction,
					this.gap
				)
				const exportResult = await stitchToTempFile({
					placements,
					totalWidth,
					totalHeight,
					canvasId: this.canvasId,
					componentInstance: this,
					quality: 1
				})
				this.resultPath = exportResult.path
				this.resultMeta = {
					width: exportResult.width,
					height: exportResult.height
				}
				this.previewMode = true
				if (sourceInfo.isLow) {
					uni.showToast({
						title: '原图分辨率偏低，建议从相册选原图',
						icon: 'none',
						duration: 3000
					})
				} else if (wasScaled) {
					uni.showToast({
						title: `已适配画布上限 ${exportResult.width}×${exportResult.height}px`,
						icon: 'none',
						duration: 2800
					})
				}
			} catch (e) {
				showError(e)
			} finally {
				this.stitching = false
				hideLoading()
			}
		},
		onRemake() {
			this.previewMode = false
		},
		onPreviewLarge() {
			if (!this.resultPath) return
			uni.previewImage({
				urls: [this.resultPath],
				current: this.resultPath
			})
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
.page-scroll {
	flex: 1;
	height: 0;
}

.card-head {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	margin-bottom: 28rpx;
	gap: 16rpx;
}

.card-title {
	font-size: 36rpx;
	font-weight: 700;
	color: #1a1a1a;
	display: block;
}

.card-sub {
	font-size: 24rpx;
	color: #999;
	margin-top: 8rpx;
	display: block;
}

.steps {
	display: flex;
	align-items: center;
	flex-shrink: 0;
}

.step {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 6rpx;
}

.step-num {
	width: 40rpx;
	height: 40rpx;
	line-height: 40rpx;
	text-align: center;
	border-radius: 50%;
	font-size: 22rpx;
	background: #e8f8ef;
	color: #999;
}

.step.active .step-num {
	background: #07c160;
	color: #fff;
}

.step-label {
	font-size: 20rpx;
	color: #bbb;
}

.step.active .step-label {
	color: #333;
	font-weight: 500;
}

.step-line {
	width: 28rpx;
	height: 2rpx;
	background: #d9f7e8;
	margin: 0 6rpx;
	margin-bottom: 22rpx;
}

.pick-empty {
	min-height: 360rpx;
	border: 2rpx dashed #b7eb8f;
	border-radius: 16rpx;
	background: linear-gradient(180deg, #fafffe 0%, #f3fbf6 100%);
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
}

.pick-icon-wrap {
	width: 96rpx;
	height: 96rpx;
	background: linear-gradient(145deg, #39d57a 0%, #07c160 100%);
	border-radius: 20rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	margin-bottom: 24rpx;
	box-shadow: 0 8rpx 20rpx rgba(7, 193, 96, 0.25);
}

.pick-icon {
	font-size: 48rpx;
	color: #fff;
	font-weight: 300;
}

.pick-title {
	font-size: 30rpx;
	color: #333;
	margin-bottom: 12rpx;
}

.pick-hint {
	font-size: 24rpx;
	color: #999;
}

.list-bar {
	display: flex;
	align-items: center;
	margin-bottom: 16rpx;
}

.list-count {
	font-size: 28rpx;
	font-weight: 600;
	color: #333;
	margin-right: 16rpx;
}

.list-tip {
	flex: 1;
	font-size: 24rpx;
	color: #999;
}

.list-clear {
	font-size: 26rpx;
	color: #e64340;
}

.thumb-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 16rpx;
	padding: 8rpx 0 16rpx;
}

.thumb-grid.is-dragging .thumb-item {
	transition: none;
}

.thumb-item {
	position: relative;
	width: calc((100% - 32rpx) / 3);
	height: 0;
	padding-bottom: calc((100% - 32rpx) / 3);
	border-radius: 14rpx;
	overflow: hidden;
	box-sizing: border-box;
	border: 2rpx solid #e8f8ef;
	box-shadow: 0 4rpx 12rpx rgba(7, 193, 96, 0.06);
}

.thumb-item.is-drag-slot {
	background: #e8f8ef;
}

.thumb-item.is-drag-slot .thumb-body,
.thumb-item.is-drag-slot .thumb-del {
	visibility: hidden;
}

.thumb-body {
	position: absolute;
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
}

.thumb-img {
	position: absolute;
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
	z-index: 0;
}

.thumb-touch {
	position: absolute;
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
	z-index: 1;
}

.drag-mask {
	position: fixed;
	left: 0;
	top: 0;
	right: 0;
	bottom: 0;
	z-index: 999;
	pointer-events: auto;
}

.thumb-del {
	position: absolute;
	top: 0;
	right: 0;
	width: 56rpx;
	height: 56rpx;
	background: rgba(0, 0, 0, 0.55);
	color: #fff;
	font-size: 34rpx;
	line-height: 52rpx;
	text-align: center;
	z-index: 30;
}

.btn-add-more {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	padding: 22rpx;
	margin: 8rpx 0 28rpx;
	border: 2rpx dashed #b7eb8f;
	border-radius: 14rpx;
	font-size: 28rpx;
	color: #666;
	background: #f6fffa;
}

.btn-add-icon {
	font-size: 36rpx;
	color: #07c160;
}

.dir-tabs {
	display: flex;
	border-bottom: 2rpx solid #e8f8ef;
	margin-bottom: 28rpx;
}

.dir-tab {
	flex: 1;
	text-align: center;
	padding: 20rpx 0;
	font-size: 28rpx;
	color: #999;
	position: relative;
}

.dir-tab.active {
	color: #1a1a1a;
	font-weight: 600;
}

.dir-tab.active::after {
	content: '';
	position: absolute;
	left: 50%;
	bottom: 0;
	width: 48rpx;
	height: 6rpx;
	margin-left: -24rpx;
	background: #07c160;
	border-radius: 3rpx;
}

.gap-row {
	display: flex;
	justify-content: space-between;
	margin-bottom: 8rpx;
}

.gap-label,
.gap-value {
	font-size: 28rpx;
	color: #333;
}

.gap-value {
	color: #07c160;
	font-weight: 600;
}

.info-banner {
	display: flex;
	align-items: flex-start;
	gap: 12rpx;
	margin-top: 24rpx;
	padding: 20rpx;
	background: #f6ffed;
	border-radius: 14rpx;
	border: 2rpx solid #d9f7e8;
}

.info-icon {
	width: 32rpx;
	height: 32rpx;
	line-height: 32rpx;
	text-align: center;
	border-radius: 50%;
	background: #07c160;
	color: #fff;
	font-size: 22rpx;
	flex-shrink: 0;
}

.info-text {
	flex: 1;
	font-size: 24rpx;
	color: #389e0d;
	line-height: 1.5;
}

.preview-wrap {
	width: 100%;
	padding: 16rpx 0;
}

.preview-result {
	width: 100%;
	display: block;
	border-radius: 14rpx;
}

.preview-tip {
	display: block;
	text-align: center;
	font-size: 24rpx;
	color: #999;
	margin-top: 16rpx;
}

.bar-btn-icon {
	font-size: 28rpx;
}
</style>
