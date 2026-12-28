# 篮下终结动作验收

开发起点 `ab2be97`，分支 `codex/motion-finish`。只改 `js/game.js` 的上篮与扣篮段落。下列结果来自本地比赛逻辑和最终显示骨架 `PH.dishRig`，未做线上验收。

## 依据和回合差距

- [FIBA Europe《Basketball Terminology》Finishes，第 19 页](https://assets.fiba.basketball/image/upload/documents-corporate-regional-offices-europe-programs-fiba-europe-coaching-certificate-fiba-europe-basketball-terminology.pdf#page=19) 解释了同侧提膝、双脚强起时把球留在一侧并用另一臂保护，以及单、双手从框上往下扣。起点版本的强起一直双手夹球，出手臂固定偏右，单手和双手扣完都没有压腕。
- [FIBA WABC 二级教练手册 2.5.2，印刷页 141](https://assets.fiba.basketball/image/upload/documents-corporate-wabc-coaching-manual-level-2-eng.pdf#page=143) 将反篮与穿越篮筐的实际路线关联。保留原有过筐判断，用同一底线早放和延后放的回合检查转肩。
- [2K 官方 NBA 2K26 玩法介绍](https://newsroom.2k.com/news/nbar-2k26-debuts-new-gen-9-gameplay-improvements-including-an-all-new-dynamic-motion-engine-powered-by-proplay) 介绍可组合的上篮风格。[2K 官方 NBA 2K22 玩法介绍](https://newsroom.2k.com/news/nbar-2k22-unveils-new-gameplay-innovations) 介绍扣篮动作包。[PlayStation 对 2K 玩法工程师的访谈](https://blog.playstation.com/2010/09/08/nba-2k11-ps3-playstation-move/comment-page-3/) 还举了快攻和内线遭遇对抗时选不同扣法的例子。这里沿用 PixelHoops 已有的球员偏好、摇杆、收步和起跳选招，分开处理持球方式与最终动作。下列距离、相位和验收阈值是本游戏的实现选择。

## 实现边界

1. 收球时沿用 `finishGuard` 选出的防守人，在朝筐坐标里检查前后距离和侧向距离。近身另一侧来人时转肩藏球，正面或持球侧被封时收至下巴前。只有双脚强起会按来人方向换到远侧手。空位按体宽、有效臂展、既定上篮风格与支撑脚选择沉髋、高收或顺步，普通上篮的提球程度随控球水平连续变化。
2. 双脚强起和跳步先合球，再让非出手臂向外护球，主手向上送球。两手分离与球权重使用同一时间曲线。单脚跑扣提膝、从肩外带球，站扣双脚伸展，双手扣在额前举球。单手、双手、战斧各在不同阶段前压，保留风车等花式的原有环绕路径。
3. 按实际离手时刻压腕、随挥。扣失不做成功压腕。挂框时保持原有手位约束和摆动，松手后用距落地的剩余时间控制屈膝、落臂和身体前倾。修复普通挂框时第二个条件的 `else` 覆盖挂框姿势。
4. 没有增加随机抽取，没有改卡片属性、命中与干扰公式、投篮条、位移脚本、其他动作或公共骨架。真实手球位置会影响防守能否碰到球。低控球收步、原地单手扣的护球幅度已用原切球和先碰球判罚回归校正。空接、拉杆、受阻变体、上下步继续走各自的持球流程。

## 复现

在工作树根目录运行，使用 Node 24.19.0。

```powershell
node qa/motion-finish-v2.cjs --roster
node qa/motion-finish-v2.cjs --compare
node qa/motion-finish-v2.cjs --report
```

第一条跑动作和全卡起手检查。第二条只在内存里从 Git 载入起点的 `js/game.js`，与当前版本使用相同球员和渲染代码。第三条打印当前五个对照回合。默认种子 17，扣失反例为 41。上篮和冲刺扣篮从真实按键进入，跳步由 `startFinish` 的横向摇杆入口进入。为隔离单、双手及花式的动作差别，指定扣法的样本仅在通过比赛起扣资格后固定扣法。另测自然选招，库里冲刺回落到上篮，杰伦·格林进入跑扣。

### 改动前后

120 Hz，距离单位为米，角度为弧度。普通行进回合从正面 3.35 米、向筐速度 4.8 米/秒起步，强起从斜侧 1.8 米、站扣从正面 0.8 米起步。手高、起跳时球高均减去角色离地高度。下表各次出手都命中，概率和出手时钟不变。

| 回合 | 读数 | 起点 | 当前 |
|---|---|---:|---:|
| 锡安左手强起 | 离手前辅助手到球心 | 0.108 | 1.254 |
| 同一回合 | 落地时出手手高 / 辅助手高 | 1.779 / 1.857 | 1.073 / 0.970 |
| 杰伦·格林单手扣 | 落地时抬腿角 | 0.950 | 0.410 |
| 锡安双手扣 | 空中头部中心到球心最小距离 | 0.042 | 0.272 |
| 奥尼尔双手站扣 | 起跳时球高 | 1.324 | 1.410 |
| 文班亚马双手站扣 | 起跳时球高 | 1.163 | 1.606 |

### 验收结果

- 30、60、120 Hz 共 236 个完整回合，另有两个自然起手对照。12,347 个持球帧都检查球心、主手、双手合球、无 action 的回放手位及两节臂总长。持球手至球心最大 0.108 米，阈值为球半径加 0.001 米。回放手位和抓球前后臂长误差均小于 0.001 米。
- 单手、双手、战斧起跳后到离手前，头部中心与球心最小距离 0.261 米，要求大于 0.245 米。扣进后第一帧球心水平距筐心最大 0.155 米，要求小于 0.24 米。还核验了单手与双手压腕、挂筐中手高和松手后屈膝，扣失不挂筐。
- 正反对照包含左右镜像、迎面防守和身后追防、强起换侧与跑扣保留指定手、横向跳步、同侧早放和过筐反手、风车和战斧后引。跑扣只在选定收球姿势后移开防守人，隔离后续碰撞的影响。强起测试保留防守人。
- 另取 102 组同输入空位样本对比起点，出手手、起跳距离、时钟、命中概率和实际结果差异均为零。相邻持球帧球心位移乘帧率的峰值从 32.87 降至 23.21 米/秒，验收上限 24 米/秒。此读数含球员整体移动。
- 34,029 张基础及赛季卡全部通过普通上篮、强起的起手检测。普通上篮分为高收 10,488、顺步 17,319、沉髋 6,222。在相同测试站位满足跑扣条件的 25,889 张卡均正常起手。全卡只检查起手和步点，逐帧样本覆盖矮后卫、左手球员、重型内线、长臂球员及历史赛季卡。

## 既有回归

以下 27 项通过，均可用 `node qa/<名称>.cjs` 重跑。

- 姿势与接触包括 `motion-contact`、`motion-release`、`motion-roster`、`rim-finishes`、`rim-foul-contact`、`brain-layup-strip`、`air-pass-motion`。
- 扣篮和空接包括 `standing-dunk`、`dunk-air-contact`、`hard-dunk`、`dunk-fouls`、`winning-dunk-slow`、`alley-oop`、`t3-alley-catch-pose`。
- 上篮和选招包括 `layup-fumble`、`layup-block-window`、`contested-layups`、`perfect-layup-contest`、`double-clutch`、`euro-tempo`、`rs-finish-hold`、`sprint-drive-finish`、`finish-modes`、`t3-drive-finish`、`t3-handle-finish`、`t3-finish-style`、`legend-moves`。

三项旧测试仍失败。把 `js/game.js` 换成起点版本在内存中复跑，得到同样的失败与读数。保留原断言，不调整无关系统。

| 脚本 | 起点与本分支相同的失败 |
|---|---|
| `history-finish.cjs` | 帕克协防样本 seed 2，跑动抛投结算时距筐 3.521 米，要求小于 3.42 米。 |
| `far-layup.cjs` | 完整 C1 在 6 米收步样本测得起跳距离 4.41261 米，历史参照 `7d21115` 为 4.41664 米，精确相等断言失败。 |
| `contact-dunk-quality.cjs` | 2,000 个固定种子正面对抗样本中，邓恩对普里查德穿越触发率 24.7%，旧参照 `444770d` 为 28.1%，未达到旧脚本要求的上升。 |
