// utils/rulePresets.js - 地方玩法模板与规则数据
// 模板（名称、简介、快捷分）与规则（分区详情）分离，可独立维护

/**
 * 内置模板列表（精简结构，用于列表展示）
 */
const BUILTIN_TEMPLATES = [
  { _id: 'sc_mahjong', name: '四川麻将', presetId: 'sc_mahjong', description: '血战到底，一家胡了继续打', quickScores: [10, 20, 50, 100] },
  { _id: 'gj_mahjong', name: '国标麻将', presetId: 'gj_mahjong', description: '81番种，按番计分', quickScores: [1, 2, 4, 8] },
  { _id: 'gd_mahjong', name: '广东麻将', presetId: 'gd_mahjong', description: '推倒胡，鸡平胡', quickScores: [5, 10, 20, 50] },
  { _id: 'hn_mahjong', name: '湖南麻将', presetId: 'hn_mahjong', description: '转转麻将，可抓鸟', quickScores: [10, 20, 50, 100] },
  { _id: 'fj_mahjong', name: '福建麻将', presetId: 'fj_mahjong', description: '游金、金龙', quickScores: [5, 10, 20, 50] },
  { _id: 'custom', name: '自由玩法', presetId: 'custom', description: '自定义规则', quickScores: [10, 20, 50, 100] }
]

/**
 * 内置规则详情（按 presetId 索引，可独立增删改）
 * 每个规则包含 title（分区标题）和 items（条目列表）
 */
const BUILTIN_RULES = {
  sc_mahjong: [
    { title: '基本规则', items: [
      '缺一门：手牌须缺万、条、筒中一门',
      '血战到底：一家胡牌后其余三家继续',
      '点炮 / 自摸均可胡，不可吃牌'
    ]},
    { title: '牌型与倍率', subtitle: '底分 × 倍率 = 得分，番数决定倍率', items: [
      { text: '平胡（0番 ×1）：基本胡牌牌型', img: '/images/tiles/sc_pinghu.jpg' },
      { text: '碰碰胡（1番 ×2）：全部由刻子 + 对子组成', img: '/images/tiles/sc_pengpeng.jpg' },
      { text: '七对（2番 ×4）：7 个对子', img: '/images/tiles/sc_qidui.jpg' },
      { text: '清一色（2番 ×4）：全部同一花色', img: '/images/tiles/sc_qingyise.jpg' },
      { text: '龙七对（3番 ×8）：七对 + 含 1 组四归一', img: '/images/tiles/sc_longqidui.jpg' },
      '金钩钓（3番 ×8）：4 组刻子 + 单钓将',
      { text: '清七对（4番 ×16）：七对 + 清一色', img: '/images/tiles/sc_qingqidui.jpg' },
      { text: '双龙七对（4番 ×16）：七对 + 2 组四归一', img: '/images/tiles/sc_shuanglong.jpg' },
      { text: '清金钩钓（4番 ×16）：金钩钓 + 清一色', img: '/images/tiles/sc_qingjingou.jpg' },
      { text: '三龙七对（5番 ×32）：七对 + 3 组四归一', img: '/images/tiles/sc_sanlong.jpg' },
      { text: '十八罗汉（5番 ×32）：4 组杠 + 对子', img: '/images/tiles/sc_shibaluohan.jpg' },
      { text: '清十八罗汉（6番 ×64）：十八罗汉 + 清一色', img: '/images/tiles/sc_qingsblh.jpg' },
      { text: '清三龙七对（6番 ×64）：三龙七对 + 清一色', img: '/images/tiles/sc_qingsanlong.jpg' },
      '天和 / 地和（封顶）：见特殊番型'
    ]},
    { title: '叠加番型', subtitle: '可相互叠加，每种额外 ×2（+1 番）', items: [
      { text: '自摸：自己摸到胡牌 ×2', img: '/images/tiles/sc_bonus.jpg' },
      '杠上花：开杠后摸到胡牌 ×2',
      '杠上炮：开杠后打出的牌被人胡 ×2',
      '抢杠胡：别人加杠时抢胡 ×2',
      '海底捞月：最后一张牌自摸胡牌 ×2',
      '根：每多一组四归一（4张同牌未杠）×2'
    ]},
    { title: '特殊番型', subtitle: '不与其他番型叠加，直接封顶', items: [
      '天胡：庄家起手 14 张即胡，封顶（不叠加）',
      '地胡：闲家首次摸牌即胡，封顶（不叠加）'
    ]},
    { title: '刮风下雨（杠分）', items: [
      '明杠（刮风）：放杠者独付 1 倍底分',
      '暗杠（下雨）：三家各付 2 倍底分',
      '加杠（补杠）：三家各付 1 倍底分',
      '杠分独立结算，不计入胡牌番数'
    ]},
    { title: '特殊规则', items: [
      '查大叫：流局时未听牌者赔付听牌者最大可能番数',
      '花猪：未打缺门者按封顶赔付三家',
      '退税：本局未胡牌者须退还杠分'
    ]}
  ],
  gj_mahjong: [
    { title: '基本规则', items: ['81 种官方番种，可吃可碰可杠', '起胡 8 番，不计花牌', '花牌补花后不计门前清'] },
    { title: '算分规则', items: ['大四喜 / 大三元 / 九莲宝灯：88 番', '清一色 / 小四喜 / 字一色：64 番', '七对 / 全带幺：32 番', '混一色 / 三同刻：12~16 番', '平和 / 断幺 / 门前清：2 番', '一般高 / 喜相逢：1 番'] },
    { title: '特殊规则', items: ['番种可叠加（不重复计算）', '自摸每家付，点炮放炮者独付', '补花后自摸不计天和/地和'] }
  ],
  gd_mahjong: [
    { title: '基本规则', items: ['鸡平胡：可吃可碰，推倒即胡', '推倒胡：不需要特定牌型即可胡', '允许一炮多响'] },
    { title: '算分规则', items: ['鸡胡（无番）：底分 ×1', '平胡：底分 ×2', '对对胡：底分 ×2', '混一色 / 清一色：底分 ×4~8', '十三幺 / 大四喜：封顶（辣辣）', '自摸：三家各付 ×2'] },
    { title: '特殊规则', items: ['抢杠胡：杠牌被胡，包赔三家', '买马：胡牌后翻牌加倍', '流局：听牌者收未听者分'] }
  ],
  hn_mahjong: [
    { title: '基本规则', items: ['转转麻将：可吃可碰可杠', '红中可作万能牌（癞子）', '支持抓鸟/扎鸟加倍'] },
    { title: '算分规则', items: ['平胡：底分 ×1', '自摸：三家各付 ×2', '对对胡 / 七对：底分 ×2~4', '清一色：底分 ×4', '抓中鸟：额外 ×2', '全中鸟：额外 ×4'] },
    { title: '特殊规则', items: ['扎鸟：胡牌后翻 N 张牌计加倍', '红中杠：红中开杠全桌加倍', '海底捞月：最后一张自摸 ×4'] }
  ],
  fj_mahjong: [
    { title: '基本规则', items: ['花牌参与算番', '金牌（翻牌指示的下一张）作万能牌', '游金：用金牌替换任意一张牌胡牌'] },
    { title: '算分规则', items: ['底分 × 番数', '游金：底分 ×2', '双游金：底分 ×4', '金龙（三张金牌）：底分 ×8', '天胡 / 地胡：底分 ×8', '自摸加倍'] },
    { title: '特殊规则', items: ['抢金：别家打出金牌可抢胡', '花牌额外加分', '补花后摸到金牌可再游'] }
  ],
  custom: [
    { title: '说明', items: ['自由定义规则和分数', '开房前约定好底分和番型', '适合朋友间自定义玩法'] }
  ]
}

/**
 * 根据 presetId 查找规则详情
 * @param {string} presetId - 预设ID
 * @returns {Array} 规则分区数组
 */
function getRulesByPresetId(presetId) {
  return BUILTIN_RULES[presetId] || []
}

module.exports = {
  BUILTIN_TEMPLATES,
  BUILTIN_RULES,
  getRulesByPresetId
}
