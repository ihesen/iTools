<template>
	<view class="home">
		<view class="header">
			<text class="subtitle">省心小工具，办公生活好帮手</text>
		</view>

		<view class="card-list">
			<view class="tool-card" @tap="onFormatConvert">
				<view class="card-icon card-icon--format">
					<view class="icon-format" aria-hidden="true">
						<view class="icon-format-doc icon-format-doc--left" />
						<view class="icon-format-arrow" />
						<view class="icon-format-doc icon-format-doc--right" />
					</view>
				</view>
				<view class="card-body">
					<text class="card-title">格式互转</text>
					<text class="card-desc">图片转pdf，pdf转图片，word转pdf等</text>
				</view>
			</view>

			<view class="tool-card" @tap="onImageTools">
				<view class="card-icon card-icon--image">
					<view class="icon-image" aria-hidden="true">
						<view class="icon-image-frame" />
						<view class="icon-image-sun" />
						<view class="icon-image-mountain" />
					</view>
				</view>
				<view class="card-body">
					<text class="card-title">图片处理</text>
					<text class="card-desc">图片压缩，比例裁切，格式转换，图片拼接</text>
				</view>
			</view>
		</view>

		<view class="footer-tip">
			<text>更多工具，敬请期待…</text>
		</view>
	</view>
</template>

<script>
export default {
	methods: {
		onFormatConvert() {
			uni.navigateTo({
				url: '/pages/format/index'
			})
		},
		onImageTools() {
			uni.switchTab({
				url: '/pages/compress/compress'
			})
		}
	}
}
</script>

<style scoped>
.home {
	min-height: 100vh;
	display: flex;
	flex-direction: column;
	padding: 24rpx 40rpx calc(48rpx + env(safe-area-inset-bottom));
	background: linear-gradient(160deg, #fff8e8 0%, #f5f9ff 45%, #eef6ff 100%);
	box-sizing: border-box;
}

.header {
	margin-bottom: 48rpx;
}

.subtitle {
	display: block;
	font-size: 28rpx;
	color: #666;
	line-height: 1.5;
	text-align: left;
}

.card-list {
	flex: 1;
	display: flex;
	flex-direction: column;
	gap: 32rpx;
}

.tool-card {
	display: flex;
	align-items: center;
	padding: 36rpx 32rpx;
	background: #fff;
	border-radius: 24rpx;
	box-shadow: 0 8rpx 32rpx rgba(0, 0, 0, 0.06);
}

.tool-card:active {
	opacity: 0.92;
}

.card-icon {
	flex-shrink: 0;
	width: 96rpx;
	height: 96rpx;
	margin-right: 28rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 20rpx;
}

.card-icon--format {
	background: linear-gradient(145deg, #5b8def 0%, #2b6fe8 100%);
}

.card-icon--image {
	background: linear-gradient(145deg, #3ecf8e 0%, #07c160 100%);
}

/* 格式互转：双文档 + 转换箭头 */
.icon-format {
	position: relative;
	width: 52rpx;
	height: 44rpx;
}

.icon-format-doc {
	position: absolute;
	width: 22rpx;
	height: 28rpx;
	border: 3rpx solid #fff;
	border-radius: 4rpx;
	box-sizing: border-box;
}

.icon-format-doc--left {
	left: 0;
	top: 8rpx;
}

.icon-format-doc--left::after {
	content: '';
	position: absolute;
	left: 4rpx;
	top: 6rpx;
	width: 10rpx;
	height: 3rpx;
	background: #fff;
	border-radius: 2rpx;
	box-shadow: 0 6rpx 0 #fff;
}

.icon-format-doc--right {
	right: 0;
	top: 4rpx;
}

.icon-format-doc--right::after {
	content: '';
	position: absolute;
	left: 4rpx;
	top: 6rpx;
	width: 10rpx;
	height: 3rpx;
	background: #fff;
	border-radius: 2rpx;
	box-shadow: 0 6rpx 0 #fff;
}

.icon-format-arrow {
	position: absolute;
	left: 50%;
	top: 50%;
	width: 14rpx;
	height: 14rpx;
	margin-left: -7rpx;
	margin-top: -7rpx;
	border-top: 3rpx solid #fff;
	border-right: 3rpx solid #fff;
	transform: rotate(45deg);
	box-sizing: border-box;
}

/* 图片处理：相册风景图标 */
.icon-image {
	position: relative;
	width: 48rpx;
	height: 40rpx;
}

.icon-image-frame {
	position: absolute;
	left: 0;
	top: 0;
	width: 48rpx;
	height: 40rpx;
	border: 3rpx solid #fff;
	border-radius: 6rpx;
	box-sizing: border-box;
}

.icon-image-sun {
	position: absolute;
	right: 8rpx;
	top: 8rpx;
	width: 10rpx;
	height: 10rpx;
	background: #fff;
	border-radius: 50%;
}

.icon-image-mountain {
	position: absolute;
	left: 4rpx;
	bottom: 5rpx;
	width: 0;
	height: 0;
	border-left: 16rpx solid transparent;
	border-right: 16rpx solid transparent;
	border-bottom: 18rpx solid #fff;
}

.icon-image-mountain::after {
	content: '';
	position: absolute;
	left: 10rpx;
	top: 4rpx;
	width: 0;
	height: 0;
	border-left: 9rpx solid transparent;
	border-right: 9rpx solid transparent;
	border-bottom: 11rpx solid rgba(255, 255, 255, 0.75);
}

.card-body {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 12rpx;
}

.card-title {
	font-size: 34rpx;
	font-weight: 600;
	color: #1a1a1a;
	line-height: 1.3;
}

.card-desc {
	font-size: 26rpx;
	color: #888;
	line-height: 1.5;
}

.footer-tip {
	text-align: center;
	padding: 48rpx 0 16rpx;
	margin-top: auto;
}

.footer-tip text {
	font-size: 24rpx;
	color: #aaa;
	line-height: 1.5;
}
</style>
