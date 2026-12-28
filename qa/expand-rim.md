# 篮下动作扩充

## 球员详情接口

`PH.game.personalFinishes(arch)` 接收球员档案对象或档案 key，返回本轮新增动作的数组。无效参数返回空数组。基础与历史卡同一入口，按 `id` 去重。旧版横拨三招和原动作不计入。以下为字段示意。

```js
[{ id:'rim_run_0_0', name:'提膝高挑', trigger:'空位上篮，收步拨右前', type:'layup', family:'run', command:'run:FR' }]
```

`name`、`trigger` 为中文，可以直接展示。`type` 为 `layup` 或 `dunk`。`family` 包括普通上篮 `run`、上篮收步追加速 `burst`、近防上篮 `guard`、双脚强起 `power`、单手跑扣 `single` 和双手跑扣 `double`。动作选中时 `player.action.finishMove` 对应 `id`。不同球员可共用动作。相同 `command` 表示相同的操作，防守和扣篮包分支不增加指令数。

## 怎么出招

先朝篮筐按投篮。收球后移动杆新拨到右前、左前、右后、左后、正后之一（篮筐为前），保持到起跳，至少 65 毫秒。四个斜向决定出手侧，正后保留原手。在起手前就按住同一斜向、轻拨、瞬拨和直推均不选新招。纯横拨按原规则出空中换手、绕肩托篮或背后换手扣篮。

| 起手条件 | 五种方向依次对应 | 动作变化 | 指令数 |
| --- | --- | ---: | ---: |
| 普通上篮，按住投篮，按原时机松手 | 高挑、低捞、侧勾、折叠挑篮、后摆抛篮 | 空位 30、近防 30 | 5 |
| 普通上篮收球后再加按加速 | 同五种放球，改用第二套腾空姿势 | 30 | 5 |
| 近筐低速或静止双脚强起 | 双脚起跳再做五种放球 | 30 | 5 |
| 空道加速轻按投篮，收步前松开投篮 | 单手直砸、横摆、折肘、换腿、仰身或双手压、扭腰、抱膝、摆肩、挺腹 | 单手 30、双手 30 | 5 |

**共 20 组操作，180 个动作变化。** 36 条起势各接 5 条路径，包含 120 种上篮和 60 种跑扣。动作复用分段关键帧。只统计不同的完整运动轨迹。每个家族按既有终结习惯、身材和技术选用一种起势。低控球且上篮较弱的卡有稳球、夹护、压低重心等路线。以收步右前为例，空位提膝高挑遇近防会改成藏胯高挑，偏好运球突破的球员空位会用绕肘高挑。脚步差别体现在提膝、换腿、收腿、分腿、蹬伸，地面路点和步数不变。

实际出招以原比赛先选定的路线为准。普通上篮保留侧身、拉杆和躲帽优先权，近防使用原有收球时的防守位置判定。只在空道且原扣篮包选中单手、战斧、滑翔或双手扣时增加跑扣动作。体力、距离、技能、长按花扣、原地扣、隔扣及空接仍走原规则。未增加 AI 决策或概率抽选。

## 复现和验收

`node qa/expand-rim.cjs` 只读 `git show 1cec278:js/game.js` 作基线。两版用相同输入逐帧推进，未强制选招。可用以下入口录制对照。

```js
const {loadVersion,scene} = require('./qa/expand-rim.cjs');
for (const before of [true,false]) {
  const PH = loadVersion(before);
  const s = scene(PH,'guard',0,{hz:60,seed:17}); // 方向下标 0..4，同表中顺序
  for (let f; (f=s.step()); ) {
    // 同步读取 s.G、s.p、s.b 和 f.a.finishMove。f.u < 0 是收步，f.done 表示已出球。
  }
}
```

默认档案下 `run / burst / guard / power / double` 可用种子 17，`single` 用 1。

- 扫描 34,029 张基础和历史档案。8,140 张各 20 个上篮变化。25,889 张各 30 个变化，全部在 3.35 米、速度 4.8、满体力条件下通过原跑扣资格。另用上篮 48、跑扣 46 的历史卡实打全部 20 个上篮变化。
- 180 招各试 30、60、120 Hz，共 540 对同输入回合。出手路线、时机误差、出球帧、命中概率与结果一致。14,500 帧空中持球的实球和回放球心一致。最近手距最大 0.111 米，球与头部中心间距最小 0.255 米，持球峰速 21.22 米/秒。每招相对基线的最大球位差至少 0.214 米。
- 60 Hz 下取 11 个腾空时点，球员位置作原点，统一到右手，再做左右镜像、交换左右关节。每两招至少有一刻球心相差超过 0.12 米，且有一刻手、膝、足或头的位置相差超过 0.20 米。真实体型和标准等高等臂骨架各比 32,220 次，排除镜像及身材差异。
- 控制组覆盖原三招、保留直推、起手已有斜向、短拨、轻拨、无扣篮资格、长按、特殊扣篮、拉杆、早放晚放和扣失。额外回归包括 new-finishes、motion-finish-v2 --roster、motion-contact、motion-release、rim-finishes、double-clutch、euro-tempo、t3-finish-style、t3-drive-finish、t3-handle-finish、finish-modes、brain-layup-strip、rim-foul-contact、dunk-air-contact、hard-dunk、sprint-drive-finish、replay-record（含 demo、3V3 和 5V5）。

参考 [Jr. NBA 上篮教学](https://jr.nba.com/what-is-a-layup/)的双侧双手训练、[NBA 录像中的双手摇篮扣](https://www.nba.com/watch/video/nbahistory-michael-jordan-two-hand-rock-the-cradle-dunk-vs-mil-in-1984)、[空中换手](https://www.nba.com/news/history-finals-moments-michael-jordan-layup-1991-finals)及 [2K 官方关于分情境上篮风格的介绍](https://newsroom.2k.com/news/nbar-2k26-debuts-new-gen-9-gameplay-improvements-including-an-all-new-dynamic-motion-engine-powered-by-proplay)。关键帧、组合、指令和阈值均为本项目设计。
