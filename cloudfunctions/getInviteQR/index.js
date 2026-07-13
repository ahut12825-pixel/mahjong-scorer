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

  try {
    // 使用 wxacode.get，path 直接携带 roomCode 查询参数
    const result = await cloud.openapi.wxacode.get({
      path: `pages/room/room?roomCode=${roomCode}`,
      width: 280
    })

    if (result.buffer) {
      const upload = await cloud.uploadFile({
        cloudPath: `invite-qr/${roomCode}_${Date.now()}.png`,
        fileContent: result.buffer
      })
      // 服务端用 cloud.getTempFileURL（非 wx.cloud）
      const tmpRes = await cloud.getTempFileURL({
        fileList: [upload.fileID]
      })
      const tempURL = tmpRes.fileList && tmpRes.fileList[0] && tmpRes.fileList[0].tempFileURL
      return {
        code: 0,
        fileID: upload.fileID,
        tempFileURL: tempURL || upload.fileID
      }
    }

    return { code: 500, message: '生成二维码失败' }
  } catch (err) {
    console.error('getInviteQR error:', err)
    return { code: 500, message: err.message }
  }
}
