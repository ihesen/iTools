/** 判断是否为 docx（微信选文件可能不带扩展名） */
export function isDocxFile(file) {
  const name = (file.name || '').toLowerCase()
  const path = (file.path || '').toLowerCase()
  const type = (file.type || '').toLowerCase()
  if (type.includes('docx') || type.includes('wordprocessingml')) return true
  if (name.endsWith('.docx') || path.endsWith('.docx')) return true
  if (/\.doc$/i.test(name) || /\.doc$/i.test(path)) return false
  // 微信聊天文件可能无扩展名，转换时用文件头 PK 校验
  if (!/\.[a-z0-9]{2,8}$/i.test(name) && !/\.[a-z0-9]{2,8}$/i.test(path)) return true
  return false
}

export function isPdfFile(file) {
  const name = (file.name || '').toLowerCase()
  const path = (file.path || '').toLowerCase()
  return name.endsWith('.pdf') || path.endsWith('.pdf')
}
