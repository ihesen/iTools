<template>
	<view class="tool-nav-root">
		<view class="tool-nav-fixed" :style="{ paddingTop: statusBarHeight + 'px' }">
			<view class="tool-nav-inner">
				<view class="back-btn" @tap="onBack">
					<text class="back-arrow">‹</text>
					<text class="back-text">返回</text>
				</view>
				<text class="nav-title">{{ title }}</text>
				<view class="nav-right" />
			</view>
		</view>
		<view class="tool-nav-placeholder" :style="{ height: navTotalHeight + 'px' }" />
	</view>
</template>

<script>
const NAV_INNER_HEIGHT = 44

export default {
	props: {
		title: {
			type: String,
			default: ''
		}
	},
	data() {
		return {
			statusBarHeight: 20,
			navTotalHeight: 64
		}
	},
	created() {
		const sys = uni.getSystemInfoSync()
		this.statusBarHeight = sys.statusBarHeight || 20
		this.navTotalHeight = this.statusBarHeight + NAV_INNER_HEIGHT
	},
	methods: {
		onBack() {
			uni.reLaunch({
				url: '/pages/index/index'
			})
		}
	}
}
</script>

<style scoped>
.tool-nav-fixed {
	position: fixed;
	top: 0;
	left: 0;
	right: 0;
	z-index: 999;
	background: #ffffff;
	border-bottom: 1rpx solid #eee;
}

.tool-nav-inner {
	display: flex;
	align-items: center;
	height: 44px;
	padding: 0 24rpx;
}

.back-btn {
	min-width: 120rpx;
	height: 72rpx;
	margin-left: -12rpx;
	padding-right: 16rpx;
	display: flex;
	align-items: center;
	justify-content: flex-start;
}

.back-btn:active {
	opacity: 0.6;
}

.back-arrow {
	font-size: 48rpx;
	font-weight: 300;
	color: #1a1a1a;
	line-height: 1;
	margin-right: 4rpx;
	margin-top: -2rpx;
}

.back-text {
	font-size: 30rpx;
	color: #1a1a1a;
}

.nav-title {
	flex: 1;
	text-align: center;
	font-size: 34rpx;
	font-weight: 600;
	color: #1a1a1a;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.nav-right {
	min-width: 120rpx;
	flex-shrink: 0;
}
</style>
