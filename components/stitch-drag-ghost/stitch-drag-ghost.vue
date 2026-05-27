<template>
	<view v-show="visible" class="drag-ghost" :style="styleText">
		<image class="ghost-img" :src="src" mode="aspectFill" />
	</view>
</template>

<script>
export default {
	name: 'StitchDragGhost',
	props: {
		visible: { type: Boolean, default: false },
		src: { type: String, default: '' },
		size: { type: Number, default: 0 }
	},
	data() {
		return {
			x: 0,
			y: 0
		}
	},
	computed: {
		styleText() {
			const size = this.size ? `${this.size}px` : '200rpx'
			return `width:${size};height:${size};transform:translate3d(${this.x}px,${this.y}px,0) translate(-50%,-50%) scale(1.04);`
		}
	},
	methods: {
		move(x, y) {
			this.x = x
			this.y = y
		},
		reset() {
			this.x = 0
			this.y = 0
		}
	}
}
</script>

<style scoped>
.drag-ghost {
	position: fixed;
	left: 0;
	top: 0;
	z-index: 1000;
	border-radius: 16rpx;
	overflow: hidden;
	pointer-events: none;
	box-shadow: 0 12rpx 40rpx rgba(0, 0, 0, 0.22);
	will-change: transform;
}

.ghost-img {
	width: 100%;
	height: 100%;
}
</style>
