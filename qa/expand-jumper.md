# 个人投篮包

## 球员详情接口

`PH.game.personalShot(arch)` 接受基础卡或赛季卡的 arch，返回只读对象。汇总与去重请直接使用 `id`，详情短标题用 `name`。以下为 `PH.game.personalShot(PH.game.ARCH.curry)` 实际结果。

```js
{
  id: 'hop-spring-heel/bow/float',    // 基础 / 收球上举 / 出手随挥
  name: '并步弹起勾踵·弓步引球·指尖长随',
  base: 'hop-spring-heel', baseName: '并步弹起勾踵',
  plant: 'hop', drive: 'spring', air: 'heel',
  upper: 'bow', upperName: '弓步引球',
  finish: 'float', finishName: '指尖长随',
  form: 'curry',             // 兼容时钟，即原 SF 包编号，不计入个人包去重
  rhythm: '连送'             // 或“两段”
}
```

`PH.game.personalShotCatalog` 提供 `base`、`upper`、`finish`、`plant`、`drive`、`air` 六个键，各为 `{[id]: 中文名}`。**基础动作请按 base 去重**，同一份起步、蹬伸和腾空姿态即同一基础，不含上身、随挥、左右手、身高或时钟差异。完整包按 id 去重。高接翻腕、低接横兜、提膝前送、拉弓急停仍用 `a.shotVariant` 表示，不额外计数。

## 已分配动作

|统计层级|实际数量|口径|
|---|---:|---|
|个人基础动作|1,824|20 种落脚、20 种蹬伸、20 种腾空出手姿态在名单上实际出现的组合|
|引球上举|20|收球点、引球弧线、定球位置和肘外展|
|离手随挥|12|离手点、主手伸展、辅手撤离方向、屈肘和留手节奏|
|上身组合|226|按 `upper + '/' + finish` 去重|
|完整个人投篮包|4,164|按 `id` 去重，多个球员可以共用|

这是游戏原创建模的程序化动作。每个下肢关键帧手工设定双髋、双膝、双腿外展、前倾、肩转和侧倾，按移重心、蹬伸、腾空和落地时序连续插值。动作以体型与移动特点、弹跳与制动、臂展与中距离技术分档。上身按控球、投射距离偏好、触球和伸展分配。卡片编号、总评分和左右手均不参与分档。赛季卡沿用 `baseKey` 对应动作，保留自己的身高和能力。没有采集其他游戏的模型、帧数据或球员动作表。

普通定点直接触发个人动作。弱侧低球横收，普通胸传接投缩短下沉，运后中速急停延长制动并向前捞球。原高低接投和高速急停四个情境优先。保留原 40 套 SF 的起跳和最佳松手时刻，投篮条与实际举球共用 `meter.beats`，离手用同一局部路径重建球心。技能、背身、漂移、后仰、后撤、上篮、扣篮和罚篮不接管。

[Jr. NBA 投篮教学](https://jr.nba.com/how-to-shoot-a-jump-shot/)用于校对双脚、屈膝、肘部与主辅手关系。[2K 官方玩法介绍](https://newsroom.2k.com/news/nbar-2k25-reveals-new-gen-gameplay-enhancements-powered-by-proplay)将节奏和视觉提示列为可调整维度。本作沿用原按键与时钟，动作分配是基于本地数据的风格推断，不能据此认定每位真人的动作完全一致。

## 复测

运行 `node qa/expand-jumper.cjs`。逐一让 5,184 张基础卡按原起投入口出手，含 378 名左手球员，核对持球净空、双手贴球、离手、撤手、无 action 回放和远景条。另遍历 28,845 张历史赛季卡核对身份继承。赛季卡不重复计入动作数量。

为排除体型、惯用手、旧包和时钟造成的差异，固定同一右手训练球员，逐次只替换待检层。在 30 Hz 第 4、6、8、10、12、15、18、20 帧测量真实骨架。基础层只取脚、膝、肩和头部，上身只取双手双肘。逐对检查至少有一帧一个关节相距 5 cm 或更远。完整包也单独跑同一项检查。

以 `1cec278` 为基线，7 名不同身高、投篮包及惯用手的球员分别复测空位、贴防、提前或延迟 65 ms、弱侧收球、胸传接投、中速和高速急停。共 56 对输入，逐对核对起跳、离手、干扰、绿窗、概率、命中结果和真实指针。典型样本如下。

|基础卡|完整包 id|定点关节最大变化|原最佳时刻|
|---|---|---:|---:|
|curry|hop-spring-heel/bow/float|19.2 cm|364 ms|
|harden|stamp-spring-arch/bow/float|26.2 cm|488.8 ms|
|shaq|wide-power-fan/basket/push|21.0 cm|650 ms|
|klay|wide-spring-arch/point/float|14.5 cm|457.6 ms|

`node qa/new-shots.cjs` 同时跑 `699544c`、`1cec278` 和本版。前两版反例仍须逐帧相同。后两版四个情境的球路、动作和离手点必须相同，普通投篮必须切到真实个人包。三版都核对原时钟和判定。另运行 `node qa/shot-forms.cjs`、`node qa/motion-shoot-v2.cjs --compare` 与 `node qa/motion-release.cjs`。
