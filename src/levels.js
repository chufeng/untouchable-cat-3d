export const LEVELS = [
  {
    id: 0,
    name: "Lv.1 大橘为重",
    firmware: "CatOS v1.0-Orange",
    duration: 35,
    sandbox: false,
    skin: "orange",
    evadeSpeed: 1.0,
    singleKibbleVulnerable: true,
    canBellyTrap: false,
    canShadowSlide: false,
    props: { kibble: 3, wipe: 2, spray: 2, tape: 1 },
    tip: "💡 <b>真实猫咪反应</b>：摸爪子会<b>缩手藏胸口</b>、摸头会<b>低头压飞机耳</b>、摸腰会<b>收腰弓背/侧凹</b>、摸尾巴会<b>卷收贴身</b>、摸背会<b>揣手伏地成猫饼</b>！用道具卡死底层代码再趁硬直摸它！"
  },
  {
    id: 1,
    name: "Lv.2 神经奶牛猫",
    firmware: "CatOS v2.0-PsychoCow",
    duration: 35,
    sandbox: false,
    skin: "cow",
    evadeSpeed: 1.28,
    singleKibbleVulnerable: false,
    canBellyTrap: true,
    canShadowSlide: false,
    props: { kibble: 2, wipe: 2, spray: 2, tape: 1 },
    tip: "⚠️ <b>奶牛猫警告</b>：它会<b>边嚼猫粮边缩头躲手</b>，还会假装<b>翻肚皮钓鱼执法</b>（直接摸扣3秒）！必须用【湿纸巾 + 猫粮】双线程死锁卡出 <b>FATAL ERROR</b>，或用【喷水】炸毛定格后从上方抓捕！"
  },
  {
    id: 2,
    name: "Lv.3 虚空液态黑猫",
    firmware: "CatOS v3.0-PureLiquid",
    duration: 40,
    sandbox: false,
    skin: "void",
    evadeSpeed: 1.45,
    singleKibbleVulnerable: false,
    canBellyTrap: true,
    canShadowSlide: true,
    props: { kibble: 2, wipe: 2, spray: 2, tape: 1 },
    tip: "🕳️ <b>虚空黑猫</b>：手一靠近就会贴着桌垫滑走！先贴【4 红胶带画圈】触发猫见圈必钻的底层代码锁死走位，再用【湿纸巾+猫粮】或【喷水炸毛】拿下它！"
  },
  {
    id: 3,
    name: "自由调戏沙盒",
    firmware: "CatOS Sandbox-Toy",
    duration: Infinity,
    sandbox: true,
    skin: "calico",
    evadeSpeed: 1.1,
    singleKibbleVulnerable: true,
    canBellyTrap: false,
    canShadowSlide: false,
    props: { kibble: 99, wipe: 99, spray: 99, tape: 99 },
    tip: "🧸 <b>自由试探模式</b>：无限时间 & 无限道具！慢慢把手指移到猫咪的<b>小爪子、脑袋、腰腹、后背、尾巴</b>上，观察每处骨骼的真实猫科反应！"
  }
];

export const TAUNT_LINES = {
  paw: [
    "🐾 休想碰本喵的肉垫！缩手！",
    "爪子是禁区！唰一下揣回胸口~",
    "别摸我小手！已迅速藏好肉垫"
  ],
  head: [
    "🐱 休想摸头杀！低头缩脖 + 飞机耳！",
    "一低头你的手就从我头顶划过去咯~",
    "禁止搓狗头式撸猫！已开启飞机耳"
  ],
  tail: [
    "🌀 尾巴不给摸！光速卷起来藏好！",
    "想薅我尾巴？已贴身收紧！",
    "尾巴有自己的想法，已自动收纳~"
  ],
  waist: [
    "✨ 优雅收起小蛮腰，你的手滑过去咯~",
    "腰身一弯，完美让开半厘米！",
    "丝滑猫科侧凹走位，气不气？"
  ],
  archA: [
    "▲ 弓背收腰 A 起来！摸空气好玩吗？",
    "腰好，一收腹你直接从肚皮底下穿过咯~",
    "经典弓背闪避！免谈！"
  ],
  pancake: [
    "🥞 揣手伏地变猫饼！骨头已折叠收纳~",
    "趴得比你手掌还低，拍不着~",
    "标准母鸡蹲猫饼形态，休想得逞！"
  ],
  neck: [
    "低头缩脖躲过一劫~",
    "禁止戳脑门！飞机耳启动！"
  ],
  slide: [
    "溜了溜了，黑水滑步~",
    "虚空平移！没有红圈休想困住我",
    "连我的影子都摸不到~"
  ],
  chewDodge: [
    "嚼嚼嚼…边吃边躲，双核驱动！",
    "单靠一粒猫粮就想骗奶牛猫？天真！"
  ],
  idleMock: [
    "（歪头死鱼眼）就这手速？",
    "（优雅舔爪）手酸了吗铲屎官？",
    "OIIA OIIA~ 转圈嘲讽你~",
    "给你个眼神自己体会 ￢_￢"
  ],
  bellyTrapBait: [
    "☆ω☆ 肚皮软乎乎的，快摸我呀~(绝对不抓你)",
    "主动翻肚皮福利！不摸白不摸哦~"
  ],
  bellyTrapSpring: [
    "哈哈哈上当了吧！捕兽夹启动！(-3s)",
    "钓鱼执法成功！猫爪拍手背！(-3s)"
  ]
};
