/**
 * 相册写入权限检测与申请（微信小程序）
 */

/**
 * 检查并申请保存到相册权限
 * @returns {Promise<boolean>} 是否已授权
 */
export function ensureAlbumPermission() {
	return new Promise((resolve) => {
		// #ifdef MP-WEIXIN
		uni.getSetting({
			success: (res) => {
				const auth = res.authSetting['scope.writePhotosAlbum']
				if (auth === true) {
					resolve(true)
					return
				}
				if (auth === false) {
					uni.showModal({
						title: '需要相册权限',
						content: '请在设置中开启「保存到相册」权限，以便保存处理后的图片',
						confirmText: '去设置',
						success: (modalRes) => {
							if (modalRes.confirm) {
								uni.openSetting({
									success: (settingRes) => {
										resolve(!!settingRes.authSetting['scope.writePhotosAlbum'])
									},
									fail: () => resolve(false)
								})
							} else {
								resolve(false)
							}
						}
					})
					return
				}
				uni.authorize({
					scope: 'scope.writePhotosAlbum',
					success: () => resolve(true),
					fail: () => {
						uni.showModal({
							title: '需要相册权限',
							content: '保存图片需要您授权访问相册',
							confirmText: '去设置',
							success: (modalRes) => {
								if (modalRes.confirm) {
									uni.openSetting({
										success: (settingRes) => {
											resolve(!!settingRes.authSetting['scope.writePhotosAlbum'])
										},
										fail: () => resolve(false)
									})
								} else {
									resolve(false)
								}
							}
						})
					}
				})
			},
			fail: () => resolve(false)
		})
		// #endif
		// #ifndef MP-WEIXIN
		resolve(true)
		// #endif
	})
}

/**
 * 保存图片到相册（含权限与错误提示）
 * @param {string} filePath 临时文件路径
 */
export async function saveImageToAlbum(filePath) {
	const ok = await ensureAlbumPermission()
	if (!ok) {
		throw new Error('未获得相册保存权限')
	}
	return new Promise((resolve, reject) => {
		uni.saveImageToPhotosAlbum({
			filePath,
			success: () => resolve(),
			fail: (err) => {
				const msg = (err && err.errMsg) || '保存失败'
				if (msg.indexOf('auth deny') !== -1 || msg.indexOf('authorize') !== -1) {
					reject(new Error('相册权限被拒绝'))
				} else {
					reject(new Error(msg))
				}
			}
		})
	})
}
