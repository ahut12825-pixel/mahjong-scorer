// utils/rulePresets.js - 地方玩法模板与规则数据
// 模板（名称、简介、快捷分）与规则（分区详情）分离，可独立维护

/**
 * 内置分类列表（按游戏类型分组，用于列表展示）
 */
const BUILTIN_CATEGORIES = [
  {
    category: '麻将地方玩法',
    icon: '🀄',
    id: 'mahjong',
    children: [
      { _id: 'sc_mahjong', name: '四川麻将', presetId: 'sc_mahjong', description: '血战到底，一家胡了继续打', quickScores: [10, 20, 50, 100] },
      { _id: 'gj_mahjong', name: '国标麻将', presetId: 'gj_mahjong', description: '81番种，按番计分', quickScores: [1, 2, 4, 8] },
      { _id: 'gd_mahjong', name: '广东麻将', presetId: 'gd_mahjong', description: '推倒胡，鸡平胡', quickScores: [5, 10, 20, 50] },
      { _id: 'hn_mahjong', name: '湖南麻将', presetId: 'hn_mahjong', description: '转转麻将，可抓鸟', quickScores: [10, 20, 50, 100] },
      { _id: 'fj_mahjong', name: '福建麻将', presetId: 'fj_mahjong', description: '游金、金龙', quickScores: [5, 10, 20, 50] },
      { _id: 'custom', name: '自由玩法', presetId: 'custom', description: '自定义规则', quickScores: [10, 20, 50, 100] }
    ]
  },
  {
    category: '德州扑克',
    icon: '🃏',
    id: 'poker',
    children: [
      { _id: 'texas_holdem', name: '德州扑克', presetId: 'texas_holdem', description: 'No Limit Hold\'em，比牌型大小', quickScores: [10, 50, 100, 500] }
    ]
  }
]

/**
 * 扁平模板列表（从 BUILTIN_CATEGORIES 展开，向后兼容）
 */
const BUILTIN_TEMPLATES = BUILTIN_CATEGORIES.reduce((arr, cat) => arr.concat(cat.children), [])

/**
 * 内置规则详情（按 presetId 索引，可独立增删改）
 * 每个规则包含 title（分区标题）和 items（条目列表）
 */
const BUILTIN_RULES = {
  sc_mahjong: [
    { title: '基本规则', items: [
      { text: '胡牌公式：3张×4组 + 2张对子 = 胡！（顺子、刻子均可）\n点炮：别人打出你需要的牌时胡\n自摸：自己摸到缺少的牌胡', img: '/images/tiles/sc_hu_formula.jpg' },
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
      '天和 / 地和（封顶）：见特殊番型'
    ]},
    { title: '叠加番型', subtitle: '可相互叠加，每种额外 ×2（+1 番）', items: [
      '自摸：自己摸到胡牌 ×2',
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
  texas_holdem: [
    { title: '基本规则', items: [
      { text: '德州扑克牌型与规则\n每人发 2 张底牌，从底牌 + 5 张公共牌中选 5 张组成最优牌型，牌型最大者赢', img: '/images/tiles/texas_hands.jpg' },
      '公共牌分三轮发：翻牌（Flop）3 张 → 转牌（Turn）1 张 → 河牌（River）1 张',
      '从 2 张底牌 + 5 张公共牌中选 5 张组成最优牌型',
      '四轮下注：翻前（Pre-Flop）→ 翻牌 → 转牌 → 河牌',
      '最后一轮下注结束后摊牌（Showdown），牌型最大者赢'
    ]},
    { title: '牌型排名', subtitle: '从高到低，5 张牌组成', items: [
      '皇家同花顺（Royal Flush）：A-K-Q-J-10 同花色，最强牌',
      '同花顺（Straight Flush）：五张同花色顺子',
      '四条（Four of a Kind）：四张相同点数',
      '葫芦（Full House）：三条 + 一对',
      '同花（Flush）：五张同花色（不顺）',
      '顺子（Straight）：五张连续点数（不同花色）',
      '三条（Three of a Kind）：三张相同点数',
      '两对（Two Pair）：两组一对',
      '一对（One Pair）：两张相同点数',
      '高牌（High Card）：无组合，比最大单牌'
    ]},
    { title: '下注规则', items: [
      '翻前：庄家左侧小盲（SB）和大盲（BB）先下盲注',
      '翻前下注顺序：枪口位（UTG）起顺时针，大盲最后行动',
      '翻牌/转牌/河牌：小盲起顺时针行动，庄家最后',
      '每轮可选操作：弃牌（Fold）、跟注（Call）、加注（Raise）、全押（All-In）、过牌（Check，当前无加注时）',
      '加注下限：不得低于大盲注金额；前一次加注的差额',
      '加注无上限（No Limit）：可随时全押（All-In）'
    ]},
    { title: '摊牌与比牌', items: [
      '最后一轮未弃牌的玩家亮牌比大小',
      '相同牌型比最大单牌（Kicker），如两对相同则比第五张',
      '顺子中 A 可作最大（A-K-Q-J-10）或最小（A-2-3-4-5），不允许环绕（Q-K-A-2-3）',
      '花色无大小之分，同牌型同点数则平分底池（Split Pot）',
      '全押（All-In）玩家参与主池（Main Pot），超出部分进入边池（Side Pot），边池仅余下玩家争夺'
    ]},
    { title: '常见策略提示', items: [
      '位置优势：越靠后行动信息越多，庄家位（Button）最有优势',
      '翻前起手牌：AA/KK/AK 为强牌，同花连张（如 8♠9♠）有潜力',
      '底池赔率（Pot Odds）：跟注金额 /（底池 + 跟注金额），判断追牌是否划算',
      '隐含赔率（Implied Odds）：除当前底池外预估后续可赢筹码',
      '半诈唬（Semi-Bluff）：用听牌（Draw）下注，既可能直接赢也可能中牌'
    ]}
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
  BUILTIN_CATEGORIES,
  BUILTIN_TEMPLATES,
  BUILTIN_RULES,
  getRulesByPresetId
}
