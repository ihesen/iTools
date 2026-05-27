<script>
export default {
	onLaunch() {
		console.log('图片工具箱启动')
	}
}
</script>

<style>
@import '@/styles/format-theme.css';
@import '@/styles/image-tools-theme.css';

/* 全局工具风样式 */
page {
	background-color: #f5f6f8;
	font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, 'PingFang SC',
		'Microsoft YaHei', sans-serif;
	font-size: 28rpx;
	color: #333;
	box-sizing: border-box;
}

view,
text,
image,
button {
	box-sizing: border-box;
}

/* 去除 button 默认边框 */
button::after {
	border: none;
}

button {
	margin: 0;
}
</style>
