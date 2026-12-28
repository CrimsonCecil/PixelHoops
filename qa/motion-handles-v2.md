# 运球换手验收

分支 `codex/motion-handles`，起点 `ab2be97`。运行时改动集中在 `js/game.js`。目录共 **54 条**，本轮编排 33 条招式和 12 条常规控球，另收录 9 条原有动作。计数按跨身通道、落点、出球与接球顺序、支撑脚和肩髋动作区分。镜像、单改速度、同轨改名不重复计数。同一球员受既有动作包和控球、力量门槛约束。

## 资料与判断

- [USA Basketball · The Speed Dribble](https://www.usab.com/news/2014/01/the-speed-dribble) 讲解从原地向下拍到加速前推、减速收近。直线冲刺沿用模型身高档与步频，落点随推进从侧前移到更远处，高点回手。
- [USA Basketball · The Stop And Go Dribble](https://www.usab.com/news/2014/01/the-stop-and-go-dribble) 提到制动时前后脚错开、膝旁低拍、紧接加速。对应刹步、同手拖拽、犹豫接压步。
- [USA Basketball · Driving Past an Opponent](https://www.usab.com/news/2014/01/driving-past-an-opponent) 讨论遇封路时体前或背后换向，以及过肩后隔人。对应防守在正面与身后时的不同控球空间。
- [Jr. NBA · Starter 12](https://jr.nba.com/basketball-practice-plans/starter/page/12/) 与 [All-Star 9](https://jr.nba.com/basketball-practice-plans/all-star/page/9/) 分开训练体前、胯下、背后及连续换手。用实际触地点和两拍之间的接球手识别，不以屏幕文案识别。
- [2K 官方 · NBA 2K25 Gameplay Enhancements](https://newsroom.2k.com/news/nbar-2k25-reveals-new-gen-gameplay-enhancements-powered-by-proplay) 介绍动态运球与球员动作差异。这里按自有骨架和球场坐标编排动作，沿用 PixelHoops 操作。文中没有本项目的时序和参数，那些取自本地回合与实测。

## 基线回合与验收口径

同一 3V3 半场，种子 7，球员在 (0, 5.6)，右手，防守人正前 4 米，120 Hz。用 `spin-footwork.cjs` 的 `stage`，开拍前设 `drib=0`，球在 (0.34, 5.93, 0.13)。快拨后采每帧世界球心、双脚、手掌和拍地音。基线的跨手动作按固定曲线起手，退出时沿用旧拍相，声音只检查半程一次。问题集中在执行和交接，故保留选招、距离、体力及结果结算。

| 实际回合 | 基线首帧 / 收招跳距 m | 本轮首帧 / 收招跳距 m | 基线 → 本轮拍地声 |
| --- | --- | --- | --- |
| Joe 反手横拨胯下 | 0.58 / 0.56 | 0.02 / 0.11 | 1 → 1 |
| Curry 同手横拨胯下接背后 | 0.56 / 0.56 | 0.02 / 0.10 | 0 → 2 |
| Curry 反手斜后背运后撤 | 0.60 / 0.89 | 0.02 / 0.06 | 0 → 1 |
| Joe 正后跳步 | 0.64 / 0.92 | 0.02 / 0.03 | 0 → 1 |

目标是超过 40 条可触发动作。对本轮编排的 33 条主动招式，单拍只发一次声，双拍两次，每次声响时球心为 0.13 米，距理论落点不超过半帧。实持手在过线才切换，缓存输入以执行帧为准。回掌时球心至掌心与球半径的差小于 2 厘米，双拍间接回小于 3.5 厘米。首帧与收招世界跳距上限分别取 0.04 + 10 / Hz 与 0.055 + 15 / Hz 米，含人物在该帧的位移。

## 接入和复现

```js
console.table(PH.game.handleCatalog)
const p = PH.game.G.players[PH.game.G.ball.holder]
if (p) console.log(PH.game.handleId(p), p.action?.t, p.action?.T, p.hand)
```

`handleCatalog` 提供 id、family、name、trigger，含触地时序的招式另有 hits，按 0 到 1 的动作进度记录。普通拍球取 `p.carryId`，新编排招式取 `p.action.handle`。无球、背打、合球等未收录状态返回空。原有普通转身仍走默认动作，不占这 54 条。主动路线在起招时锁定，普通控球在压腕时选下一拍，避免球已离手却临时改线。全程沿用 `dribbleSlot → mvPick → comboOf` 的结果，保留取消、接招和晃人窗口。未添加额外的能力加成、独立按键或命中修正。

| 族 | 动作与典型触发，均可镜像 |
| --- | --- |
| 原地 4 | Joe 定点拍 pound、Kyrie 横向单手 sideV、Luka 前后 rocker，正面贴防时收髋 pocket |
| 移动 5 | 左杆正常前进 probe、冲刺前推 lead、同侧横滑 slide、后退 escape、迎防隔人 fend |
| 自然换手 3 | 左杆持续往反侧走 carryX，能做胯下且身前受压走 carryLeg，可背运且边退边换走 carryBack |
| 体前 8 | Joe 跑动反横 front、反斜前推远 pushCross、贴防剪步 scissor，Luka 反斜前悬扫 rockCross，Kyrie 跑动反横 killer，犹豫松开切反侧 counter，Shaq 反斜后退切 rockBack、站定反横宽架 powerCross |
| 胯下 5 | 站定反横 Joe 剪步 split、迎防倒剪 reverseLeg、Curry 横开 boxLeg、Kyrie 拉腿 dragLeg，Curry 跑动反横跨步 strideLeg |
| 背后 4 | Kyrie 反斜前跨步 wrap、贴防贴髋 hipWrap，Joe 跑动被堵反横 shieldBack、反斜后 escapeBack |
| 同手 5 | LeBron 斜前肩扛 shoulder、受压隔人 shield、跑动横向 bump，Joe 横拨挂球 hang，经理人迎防制动拖拽 drag |
| 退运与后撤 7 | Shaq 正后 retreat、同侧斜后 sideRetreat，Joe 正后 hop、同侧斜后 sideHop，Kobe 同侧斜后 pull，Curry 反侧斜后 backHop，横向来回再顺末侧斜后 snatch |
| 连招 4 | 横反横再横 twice、Curry 站定同手横拨 throughBack、横向来回再顺末侧斜前 sham、犹豫接斜前 go |
| 已有 9 | 同手斜前 snap / lift / sweep / guard，跑动正前 quick / pause / power，站定正前 prep，回中运球键 hesi |

`node qa/motion-handles-v2.cjs --table` 输出球员、拨角、位移、首尾跳距、掌面误差与实际落点。取 0° 为前，正角朝右。脚本先用真实输入锁定路线，再移开防守人量完整动作，另保留 1.15 米正面实碰撞中断、失衡和身后追防作反例。拖拽另用 `brain-handles.cjs` 的真实经理人回合验证。Luka 前进 3 m/s，领防在前方 1.6 米往左移 2.2 m/s，先向右拖拽 1.03 米再后撤。

## 结果

- 54 条全部触发。33 条主动招式 × 双手 × 30 / 60 / 120 Hz，另加极端身高及赛季卡 6 例，共 204 次，216 个触地声、138 次实持手切换。120 Hz 首帧与收招最大世界跳距 0.103 / 0.131 米，最后回掌及双拍中间掌面误差四舍五入到毫米均为 0。
- 对 33 条主动招式在 120 Hz 统一身高、起手侧和进度，每条采 17 个时间点。528 对中，各对的最大三维球位差至少 0.167 米。肩倾、转体、髋高、足位与步宽合成的姿态分量差范数最小 0.182，混合量纲只用于排查完全同形。另按实际落点断言体前、胯下、背后的纵向通道。
- 常规控球 76 回合覆盖无技能耗体、低控球回退、弱侧横移、迎防与后退，以及落地点和回弹掌距。原地分别测相邻高点的横向和纵向变化。Curry 在双拍 16%、45%、83% 时输入，前两次实际接招用反手，末次回原手。16% 的输入跨过 30% 取消死区才执行。
- 34,029 张卡逐一检查 14 个方向槽。完整骨架另跑 1.6002 米与 2.3114 米的球员、赛季卡和常见体型。没有逐张模拟整场，也没有浏览器录像或线上验收。

### 已有回归

下列 27 个脚本逐个执行 `node qa/<名称>.cjs` 通过。

```text
dribble-hands dribble-stick-exit motion-handles sprint-dribble-tiers hesitation
dribble-combo combo-window move-cancel-guard gather-dribble front-prep-spin
spin-direction spin-footwork run-spin-feint rs-debounce rs-latency rs-finish-hold
motion-roster brain-handles dribble-drill t3-dribble-rebound t3-handle-finish
brain-drive-choice brain-drive-reads legend-moves sprint-drive-finish post-moves steal-timing
```

`qa/move-ratings.cjs:142` 的背打假投换向计数预期 0、实得 1。在同一工作树内只用 `git show ab2be97:js/game.js` 的内容替代内存加载的运行时源码，原样复现。未修改背打或放宽断言。`steal-timing` 的 3,000 个电脑回合本轮通过。基线对照曾有一次回合超时，不能据此归因于本次修改。

独立审核、合并及发布由根会话统一处理。
