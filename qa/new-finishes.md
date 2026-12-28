# 篮下三招

朝篮筐正面跑动，先按投篮，进入收球步再把移动方向横拨到底，持续至起跳（至少约 50 毫秒）。以下按右手收球举例，左手反向。

| 动作 | 输入 | 识别点 |
| --- | --- | --- |
| 空中换手挑篮 `switch` | 普通上篮，按住投篮后横拨左，照原时机松手 | 右手先举，落到腰前换手、换膝，左手挑出 |
| 绕肩托篮 `halo` | 普通上篮，按住投篮后横拨右，照原时机松手 | 双手绕左肩，经额前转到右侧，单手托出 |
| 背后换手扣篮 `behind` | 空道冲刺，轻按投篮后松开，横拨左 | 右手绕髋，腰后交接，左手抡起压筐 |

全员共用手动输入。上篮须进入普通正面分支。背后换手须具备跑扣资格、跑速系数至少 0.55，且原扣篮包选中单手、战斧或滑翔。持续直推、双手扣、指定扣法、招牌技、躲帽和空接保留原路线。空中再按投篮仍可转拉杆。未改 AI、能力、随机抽选或命中公式。

## 对照和录制

运行 `node qa/new-finishes.cjs`。脚本只读 `git show 699544c:js/game.js`，与当前版分别在 Node VM 中用同一输入推进。输出三个默认样例，数组依次是名称、起跳至出手的 26%、40%、52%、73% 处的球位和持球权重、结算。球位按初始手侧、前向、高度记录，单位米，权重 1 为原手。

```js
const {scene,loadVersion} = require('./qa/new-finishes.cjs');
for (const before of [true,false]) {
  const PH = loadVersion(before);
  const s = scene(PH,'behind',{hz:60,side:1}); // 也可用 switch、halo
  for (let f; (f=s.step()); ) {
    // 在这里同步渲染或复制 s.G、s.p、s.b。f.i 从 1 开始，f.u < 0 是收球，f.done 表示已经出球。
  }
  console.log(s.G.lastShot.name);
}
```

浏览器在对应版本的游戏脚本加载完后暂停主循环，把本脚本按普通 JS 注入，用 `window.NewFinishes.scene(window.PH,'switch',{hz:60})` 创建同一场景。只用 `s.step()` 推进，每次返回后画一帧，返回 null 停止。对齐起手帧，较早落地的一边保留末帧。默认三对分别为 59、59、100 帧。个别体型在挂筐落地时有帧差。

## 实测

- 8 种档案 × 双侧 × 30、60、120 Hz × 3 招，共 144 对。起手至出球的输入、原路线、出球帧、时机误差、概率和进球结果一致。另验早放、晚放、扣失和 10 组反例。
- 3,960 帧空中持球。逐帧核对实球和回放球心。最近手距最大 0.108 米，球心与头部中心最小间距 0.287 米。换手收球下落至少 0.352 米，绕肩横移至少 0.537 米，背后交接位于身后至少 0.218 米。
- 默认旧版两次上篮都是绕臂挑篮，扣篮为滑翔单手扣。新版本在扣篮进程 40% 时球心由身前 0.266 米改到身后 0.335 米，仍在第 53 帧压筐，命中概率 0.9656。
- `node qa/motion-finish-v2.cjs --roster` 通过 236 回合和 34,029 条档案的原起手资格回归。另通过 motion-contact、motion-release、rim-finishes、double-clutch、euro-tempo、t3-finish-style、t3-drive-finish、t3-handle-finish、finish-modes、brain-layup-strip、rim-foul-contact、dunk-air-contact、hard-dunk。

动作依据见 NBA 的[空中换手上篮回顾](https://www.nba.com/news/history-finals-moments-michael-jordan-layup-1991-finals)和[背后扣篮回顾](https://www.nba.com/news/looking-back-5-memorable-dunk-contests)。[2K 官方玩法说明](https://newsroom.2k.com/news/nbar-2k26-debuts-new-gen-9-gameplay-improvements-including-an-all-new-dynamic-motion-engine-powered-by-proplay)介绍了按情境细分上篮风格的做法。绕肩托篮的路线和三招按法为本项目设计。
