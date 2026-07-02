// 云函数：getPosterQR - 生成小程序码用于海报
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  try {
    // 生成小程序码（太阳码）
    // scene 参数可携带房间号等信息，用户扫码后通过 onLoad options.scene 获取
    const result = await cloud.openapi.wxacode.getUnlimited({
      scene: 'source=poster',
      page: 'pages/index/index',
      width: 280,
      autoColor: false,
      lineColor: { r: 229, g: 57, b: 53 },  // #e53935 品牌红
      isHyaline: false
    })

    if (result.buffer) {
      // 将二维码图片上传到临时文件
      const upload = await cloud.uploadFile({
        cloudPath: `poster-qr/${Date.now()}.png`,
        fileContent: result.buffer
      })
      return {
        code: 0,
        fileID: upload.fileID,
        tempFilePath: upload.fileID
      }
    }

    return { code: 500, message: '生成二维码失败' }
  } catch (err) {
    console.error('getPosterQR error:', err)
    return { code: 500, message: err.message }
  }
}
