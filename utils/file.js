/**
 * 文件读写与权限（纯本地，无上传）
 */

/** 读取本地文件为 ArrayBuffer */
export function readFileAsArrayBuffer(filePath) {
  return new Promise((resolve, reject) => {
    const fs = uni.getFileSystemManager()
    fs.readFile({
      filePath,
      success: (res) => resolve(res.data),
      fail: (err) => reject(new Error(err.errMsg || '读取文件失败'))
    })
  })
}

/** 读取为 base64（不含 data: 前缀） */
export function readFileAsBase64(filePath) {
  return new Promise((resolve, reject) => {
    const fs = uni.getFileSystemManager()
    fs.readFile({
      filePath,
      encoding: 'base64',
      success: (res) => resolve(res.data),
      fail: (err) => reject(new Error(err.errMsg || '读取文件失败'))
    })
  })
}

/** 获取文件信息（大小等） */
export function getFileInfo(filePath) {
  return new Promise((resolve, reject) => {
    const fs = uni.getFileSystemManager()
    fs.getFileInfo({
      filePath,
      success: resolve,
      fail: (err) => reject(new Error(err.errMsg || '获取文件信息失败'))
    })
  })
}

/** 字节转 MB */
export function bytesToMB(bytes) {
  return bytes / (1024 * 1024)
}

function getUserDataPath() {
  // #ifdef MP-WEIXIN
  return wx.env.USER_DATA_PATH
  // #endif
  // #ifndef MP-WEIXIN
  return uni.env.USER_DATA_PATH || '_doc'
  // #endif
}

/** 写入临时文件 */
export function writeTempFile(arrayBuffer, fileName) {
  return new Promise((resolve, reject) => {
    const fs = uni.getFileSystemManager()
    const filePath = `${getUserDataPath()}/${fileName}`
    fs.writeFile({
      filePath,
      data: arrayBuffer,
      success: () => resolve(filePath),
      fail: (err) => reject(new Error(err.errMsg || '写入文件失败'))
    })
  })
}

/** 保存 ArrayBuffer 到用户目录 */
export function saveArrayBuffer(arrayBuffer, fileName) {
  return new Promise((resolve, reject) => {
    const fs = uni.getFileSystemManager()
    const filePath = `${getUserDataPath()}/${fileName}`
    fs.writeFile({
      filePath,
      data: arrayBuffer,
      success: () => resolve(filePath),
      fail: (err) => reject(new Error(err.errMsg || '保存文件失败'))
    })
  })
}

/** 申请相册权限提示 */
export function ensureAlbumAuth() {
  return new Promise((resolve) => {
    uni.getSetting({
      success: (res) => {
        if (res.authSetting['scope.writePhotosAlbum']) {
          resolve(true)
          return
        }
        uni.authorize({
          scope: 'scope.writePhotosAlbum',
          success: () => resolve(true),
          fail: () => {
            uni.showModal({
              title: '权限提示',
              content: '为了保存文件到相册，请允许访问相册',
              confirmText: '去设置',
              success: (m) => {
                if (m.confirm) {
                  uni.openSetting({
                    success: (s) => resolve(!!s.authSetting['scope.writePhotosAlbum'])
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
  })
}

/** 保存图片到相册 */
export function saveImageToAlbum(filePath) {
  return new Promise((resolve, reject) => {
    uni.saveImageToPhotosAlbum({
      filePath,
      success: () => resolve(),
      fail: (err) => reject(new Error(err.errMsg || '保存失败'))
    })
  })
}

/** 打开文档预览（PDF 等） */
export function openDocument(filePath) {
  return new Promise((resolve, reject) => {
    uni.openDocument({
      filePath,
      showMenu: true,
      success: () => resolve(),
      fail: (err) => reject(new Error(err.errMsg || '无法打开文件'))
    })
  })
}

/** 保存 PDF 等文件到手机存储（微信小程序，主要支持 Android） */
export function saveFileToDisk(filePath) {
  return new Promise((resolve, reject) => {
    // #ifdef MP-WEIXIN
    if (typeof wx.saveFileToDisk === 'function') {
      wx.saveFileToDisk({
        filePath,
        success: () => resolve(),
        fail: (err) => {
          const msg = err.errMsg || '保存失败'
          if (msg.includes('cancel')) {
            reject(new Error('用户取消保存'))
          } else {
            reject(new Error(msg))
          }
        }
      })
      return
    }
    reject(new Error('UNSUPPORTED_SAVE_TO_DISK'))
    // #endif
    // #ifndef MP-WEIXIN
    reject(new Error('请在微信小程序中使用'))
    // #endif
  })
}

/** 保存 PDF 到手机：优先写入系统存储，不支持时引导预览页菜单保存 */
export async function savePdfToPhone(filePath) {
  try {
    await saveFileToDisk(filePath)
    return { method: 'disk' }
  } catch (e) {
    if (e.message === '用户取消保存') throw e
    await openDocument(filePath)
    return { method: 'preview' }
  }
}

/** 分享文件 */
export function shareFile(filePath, title = '转换结果') {
  // #ifdef MP-WEIXIN
  return new Promise((resolve, reject) => {
    wx.shareFileMessage({
      filePath,
      fileName: title,
      success: () => resolve(),
      fail: (err) => reject(new Error(err.errMsg || '分享失败'))
    })
  })
  // #endif
  // #ifndef MP-WEIXIN
  uni.showToast({ title: '请在微信小程序中使用分享', icon: 'none' })
  return Promise.resolve()
  // #endif
}
