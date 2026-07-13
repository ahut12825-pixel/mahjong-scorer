// 云函数：getInviteQR - 生成邀请用小程序码
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  const { roomCode } = event
  if (!roomCode) {
    return { code: 400, message: '缺少 roomCode' }
  }
  if (!/^\d{4}$/.test(roomCode)) {
    return { code: 400, message: '房间号格式错误' }
  }

  // 生成小程序码（先 getUnlimited，失败回退 wxacode.get）
  let buffer = null
  let methodUsed = ''

  // 方案 1: wxacode.getUnlimited（兼容开发版/体验版/正式版）
  try {
    const result = await cloud.openapi.wxacode.getUnlimited({
      scene: `roomCode=${roomCode}`,
      page: 'pages/room/room',
      width: 280
    })
    if (result.buffer) {
      buffer = result.buffer
      methodUsed = 'getUnlimited'
    }
  } catch (e1) {
    console.warn('getUnlimited 失败，尝试 wxacode.get:', e1.errCode, e1.message)
  }

  // 方案 2: wxacode.get（需要已发布，path 限 128 字符）
  if (!buffer) {
    try {
      const result = await cloud.openapi.wxacode.get({
        path: `pages/room/room?roomCode=${roomCode}`,
        width: 280
      })
      if (result.buffer) {
        buffer = result.buffer
        methodUsed = 'get'
      }
    } catch (e2) {
      console.error('wxacode.get 也失败:', e2.errCode, e2.message)
    }
  }

  if (!buffer) {
    return { code: 500, message: '两种方式均无法生成小程序码' }
  }

  try {
    const upload = await cloud.uploadFile({
      cloudPath: `invite-qr/${roomCode}_${Date.now()}.png`,
      fileContent: buffer
    })
    const tmpRes = await cloud.getTempFileURL({
      fileList: [upload.fileID]
    })
    const tempURL = tmpRes.fileList && tmpRes.fileList[0] && tmpRes.fileList[0].tempFileURL
    return {
      code: 0,
      fileID: upload.fileID,
      tempFileURL: tempURL || upload.fileID,
      method: methodUsed
    }
  } catch (uploadErr) {
    console.error('上传小程序码失败:', uploadErr)
    return { code: 500, message: `生成成功但上传失败: ${uploadErr.message}` }
  }
}
