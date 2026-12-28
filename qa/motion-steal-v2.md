# 抢断触球

## 对照依据

- [USA Basketball · Jamming](https://www.usab.com/news/2014/01/jamming) 建议侧移保持髋部对位，用离球近的手跟球，举球后封住投篮与传球路线。这里把跨步、出手侧和掌心检查绑在一起，近身屈肘，高球起身抬肩。
- [USA Basketball · Defending a Squared-Up Player](https://www.usab.com/news/2014/01/defending-a-squared-up-player) 说明运球侧、背身护球与封传线的关系。测试包含同一身位露球、隔身藏球和临触球换手。
- [USA Basketball · Maryland Anticipation Drill](https://www.usab.com/news/2014/01/the-maryland-anticipation-basketball-drill) 训练先读传线、再跨入传线接球。[Passing With Touch](https://www.usab.com/news/2014/01/3-tips-for-passing-with-touch) 区分胸前、过顶和击地线路。主动截传按来球高低改变手路，五对五被动截传也要先伸手。
- [Jr. NBA · MVP Practice Plans](https://jr.nba.com/basketball-practice-plans/mvp/page/10/) 把碰偏与断获分开计分。游戏沿用现有的干净掏断、捅成散球和拿稳截传三套记账时点。
- [EA SPORTS NBA LIVE Mobile 官方说明](https://www.ea.com/games/ea-sports-nba/nba-live-mobile/news/new-nba-live-mobile-season-tips-off) 强调读对手和按抢断键的时机。[2K 官方 NBA 2K23 玩法介绍](https://newsroom.2k.com/news/nbar-2k23-unveils-new-gameplay-enhancements) 将持球防守、抢断、切球列入防守更新。只参考公开描述，以下时刻和距离均来自 PixelHoops 测量或本模块设计。

## 具体回合与验收规则

基线为 `ab2be97`。在独立工作树根目录运行 `node qa/motion-steal-v2.cjs --baseline` 读取该提交的源码作对照。运行 `node qa/motion-steal-v2.cjs` 做完整断言，`--trace` 输出分支样本，`--quick` 跳过全名单。

莱尔斯持球，穆雷站在运球侧 0.94 米，种子 77。60 Hz 下依次令运球相位为 0、1、2、3。旧版先用人距和概率结算，再做手臂引导，四次干净掏断时可见手心距原球心为 0.670、0.862、0.709、0.679 米，球的初始脱手高度还被改写为 0.6 米。新版对应距离为 0.078、0.083、0.072、0.072 米。

验收以实际绘制的 `PH.dishRig` 为准。起手后伸手侧固定，有前摇、执行和回收，出手时仍由原对手持球，手心与球心三维距离不超过球半径 0.135 米才允许结算。干净球向防守方弹，捅球向外弹，触球帧保留球心，空挥或没抓稳不能提前易手。以下距离均为米。测试在独立进程中强制成功、捅球或失败来隔离几何条件，不代表真实命中概率。

| 验收样本 | 基线 | 当前结果 |
| --- | --- | --- |
| 30、60、120 Hz × 双侧 × 4 个相位 × 掏断、捅球、未抢成，共 72 回合 | 48 次成功的手心均在球外，最远 0.8923 | 48/48 接触，最远 0.086，24 次失败保留球权 |
| 触球当帧与脱手前球心位移 | 最大 0.5079 | 0 |
| 60 Hz 起手至触球后 90 毫秒的最大相邻帧位移 | 手腕 0.3278，手肘 0.1900 | 手腕 0.1733，手肘 0.1837 |
| 同一只手、跨帧穿过手侧的两条平行传线，左右各两次 | 0.08 和 0.20 都能抓住 | 仅 0.08 触球，0.20 继续飞行 |
| 五对五被动截传，双侧三档帧率共 30 回合 | 远球、过顶球合计误断 12 次 | 误断 0，接稳和拨出 12 次最大手球距 0.0791，眩晕不触发 |
| 全名单同一露球点，交替左右手 | — | 581 人，身高 1.778 至 2.286，4,648 帧，全部实际触球，上臂与前臂长度偏差小于 1e-5 |
| 三对三卡鲁索切加福德，交换更新顺序 | — | 8 次最大可见手球距 0.1185。第 12 至 14 帧起手切收步，第 15 帧起手切举球。两次到点才改上篮均挥空 |

## 实现和边界

1. `js/game.js` 在原有动作选择上加手路。近身短掏、低位上撩、高位下切、侧向横抹、远端直刺。相同中位露球点用既有抢断倾向区分短刺和横抹，单独换倾向 0.25 与 1，两条轨迹均能完成触球。全名单固定站位得到横抹 556 人、直刺 25 人。换站位或球高会重选动作。动作本身不额外掷数。
2. `js/render.js` 用局部手位和前一拍肘位解算两段手臂。髋随重心前移，肩带额外转动，主手顺势回收，副手平衡。脚步和身体碰撞坐标分开。空挥只执行原轨迹，球传走、隔身、高到够不着或末帧换到另一边均不补判。
3. 第一拍从起手前的手腕、肘尖出发。持球判定帧在防守人更新肩位后检查当时的球。切上篮继续等本帧收步或举球的球位确定。若挥向运球后持球人才开始上篮，临时转向最多按 8 米/秒走完这帧，低于计划内挥臂的 10.4 米/秒，不能直接重定向到新球位。收步捅球由防守方拿稳后记抢断与失误，举球切落归投篮、盖帽和篮板。训练反馈新增人距内手没碰到球。球星抢断技能的发动条件和冷却保留，实际夺球也要碰到球。
4. 主动截传保留原跨步、视野、时间窗、握球概率和单次判定。手路在原交点附近最多修正 0.22 米，触球容差取手部配置与球半径的较小值。五对五被动截传在 `js/team5.js` 原定交点前 0.11 秒开始迎球，接稳和拨出共用同一只手的触点，不重复尝试。三对三原有被动截传、进攻传接球、运球与盖帽判定未改。
5. 30 Hz 下腕、肘相邻帧位移峰值从 0.4655、0.3955 降到 0.3467、0.3299。120 Hz 下腕从 0.1581 降到 0.0867，肘从 0.1080 升到 0.1451。三档帧率均验手球接触和动作连续性，腕位单帧位移小于 11 米/秒乘帧长，肘位按 30、60、120 Hz 分别限于 0.36、0.21、0.16 米内。这些限制用于回归检测，未做人体运动学标定。上述为本地逻辑帧与可见骨架实测，未做线上或浏览器画面验收。

## 复测入口

- 抢断时机、读招、训练、技能和收球用 `node qa/steal-timing.cjs`、`node qa/steal-drill.cjs`、`node qa/pump-fake-steal.cjs`、`node qa/poke-steal.cjs`、`node qa/layup-fumble.cjs`、`node qa/legend-moves.cjs`、`node qa/audit-skill-rules.cjs`。
- 切球用 `node qa/brain-layup-strip.cjs`、`node qa/brain-swipe-rate.cjs --n 8`。关节长度快速复测在 PowerShell 设置 `$env:LIMB_QUICK='1'` 后运行 `node qa/limb-length.cjs`。
- 截传与后续球权用 `node qa/pass-steal.cjs`、`node qa/interception-feedback.cjs`、`node qa/interception-recovery.cjs`、`node qa/steal-pace.cjs`、`node qa/t3-pass-contact.cjs`、`node qa/pass-rating.cjs`。
