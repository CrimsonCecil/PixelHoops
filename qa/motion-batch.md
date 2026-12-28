# 全员动作验收

从 `ab2be97` 到本次整合版，先用相同球员、按键和防守位置找出差异，再换球员、换防守侧、换帧率。模块记录附篮球训练资料、同类游戏公开说明、改动前回合和可重复的正反例。表中是整合后的比赛逻辑和可见骨架测量，单项文档的初测数值可能因动作衔接而变化。

[改前分镜](https://raw.githubusercontent.com/CrimsonCecil/PixelHoops/04be773c76fb9e0e914e212e15d0c4538c574d02/before.png)　[改后分镜](https://raw.githubusercontent.com/CrimsonCecil/PixelHoops/04be773c76fb9e0e914e212e15d0c4538c574d02/after.png)　[球员详情改前](https://raw.githubusercontent.com/CrimsonCecil/PixelHoops/04be773c76fb9e0e914e212e15d0c4538c574d02/guide-before.png)　[球员详情改后](https://raw.githubusercontent.com/CrimsonCecil/PixelHoops/04be773c76fb9e0e914e212e15d0c4538c574d02/guide-after.png)

## 上手看哪些区别

- 打开「球员详情 → 动作·热区」，展开「移动与换手」。先用库里往非持球侧横移，再让防守人贴到正面，最后边退边横移。观察体前、胯下、绕背的过线位置。可用动作取决于球员和局面。
- 同一位置分别用库里、杜兰特原地投篮。短刻度表示离地，长刻度表示开始送球，按原有方式在绿区松手。固定 120 Hz、5.6 米样本的理想点分别为 364 和 468 毫秒，离手球高约 2.36 和 2.88 米。输入时间与个人出手包有关。
- 传给高个球员试击地接投，再试高吊接投。接低球时先收稳，接高球时直接上举。守方分别在收步和向上举球时出手，看捅成散球和切落盖帽的记账差别。

## 九个模块

| 模块和依据 | 触发与节奏 | 整合版的验收样本 |
| --- | --- | --- |
| [脚步](motion-feet-v2.md) | 用实际移动和胸口朝向选领步脚，侧移、后撤、急停分别处理 | 63 个回合，默认和 C1 的最差滑移比分别为 0.384 和 0.319，目标低于 0.63。高速追防仍有滑移 |
| [运球](motion-handles-v2.md) | 压腕选线，低拍触地，球过线后才换手，回掌再接招 | 54 条可触发球路，33 条主动招式与 12 条常规控球重新编排，另保留 9 条。33 条两两比较共 528 对，按相同身高和进度采样，各对最大球位差至少 16.7 厘米 |
| [跳投](motion-shoot-v2.md) | 弱侧收球、急停下沉、一段连送、两段定球和随挥共用个人节奏 | 重做现有 40 套，109 次出手，4,423 个持球帧，最大最近手球距 0.133 米。24 与 44 像素条均查绿区边缘，同身材同总时长换包时进度最多差 4 像素 |
| [篮板](motion-board-v2.md) | 卡位、屈膝、按落点伸单手或双手，触球后再保护、补进或起运 | 5,184 人的原地高球均等待，胸前球均拿稳。48 次高低板的 2,260 个持球帧中，最近手球距最大 0.134 米 |
| [抢断与截传](motion-steal-v2.md) | 近侧伸手，切收步与切举球分开结算，扑空不追新目标，转身捡球继续限速 | 72 个固定结果的几何回合中，48 次成功全部触球，24 次未抢成保留原球权。5v5 被动截传收稳、挡出再捡的最大手球距分别为 0.108、0.129 米。追梦隔身掏空不耗技能 |
| [篮下终结](motion-finish-v2.md) | 护球侧、步点和起跳方式决定托举和辅助手，扣入和扣失分别收势 | 236 次终结，12,347 个持球帧，最大手球距 0.108 米，挂框与落地分别检查 |
| [传接](motion-pass-v2.md) | 胸前、击地、长传和高吊分别确定前摇、引肩、送臂、迎球和缓冲 | 3v3、5v5 四种球各换传接人和帧率，离手、接稳最大手球距 0.106 和 0.104 米。另查击地接投与接偏球转身投 |
| [封盖](motion-block-v2.md) | 站立干扰看球侧，起跳时选手，远扑由另一臂平衡，落地屈膝 | 左右侧扑触球时主手距球心 0.218 和 0.206 米，使用原有球和手的合并半径 0.255 米。覆盖手到未盖、身后、超距和转争板 |
| [背身](motion-post-v2.md) | 贴背护球、封肩反晃、轴脚换步、前后转身、低高假投 | 151 次、3,613 帧，40 组右杆长推转跨步首帧球位变化最大 0.253 米。摇杆换向稳定前保留假投次数，确认后清零 |

## 口径和边界

基础及赛季卡共 34,029 张。逐卡核对方向槽、传接手位、上篮强起、背身起招和封盖姿势。抢断另跑 581 名球员的相同露球点。动态正反例用代表球员、左右手、不同防守和 30、60、120 Hz 组合取样。没有逐卡遍历每个动作和比赛局面。左右镜像、速度缩放不另计动作数。窄投篮窗在 30 Hz 仍可能跨帧。

原版 3v3 和 5v5 保留各自的选招与控制。经理人战术仍限于经理人。3v3 传球预判与实际起手共用按传球种类和距离计算的前摇。未调球员能力、投篮概率或云端参数。实际触球、传球到达和夺回球权的时刻会影响比赛结果。

## 复现

安装项目依赖，浏览器检查可用环境变量 `PH_PLAYWRIGHT` 指向本机 Playwright。九项核心检查在仓库根目录运行。追加全卡检查时对 block、finish、post、pass 传入 `--roster`。

```powershell
foreach ($name in 'feet','handles','shoot','board','steal','finish','pass','block','post') {
  node "qa/motion-$name-v2.cjs"
  if ($LASTEXITCODE) { throw $name }
}
node qa/motion-film.cjs --profile C1.json --out after.png --detail guide-after.png
node qa/manager-brain-browser.cjs
node qa/training-court-browser.cjs
```

分镜可省略本地调参文件，也可用 `--root` 指定基线目录。分镜在固定机位调用游戏绘制，记录 30 个时间点，不验证每台设备的帧率。正式站通过 `--live origin/main` 和变动的脚本路径核对浏览器实际加载的字节，屏蔽写请求和 WebSocket。

### 合并检查

本轮选取 127 个脚本，123 个通过。下列 4 个在基线和整合版同样失败，保留原断言。后续应分开核对数值目标和历史输入条件。

| 脚本 | 相同的失败 |
| --- | --- |
| `contact-dunk-quality` | 固定 2,000 个种子，邓恩对普里查德穿越触发率 24.7%，未超过历史参照 28.1% |
| `history-finish` | 帕克协防样本中，跑动抛投结算距筐未小于起手的 3.42 米 |
| `far-layup` | 完整历史 C1 样本要求和更早版本起跳点完全相同，6 米样本相差约 4 毫米 |
| `move-ratings` | 要求单帧反拨即清除假投计数，原有右杆换向过滤需要稳定 80 毫秒。补充的背身用例在三档帧率验证了确认前后计数 |

<details>
<summary>127 个脚本清单，文件位于 qa，扩展名为 .cjs</summary>

`tune-text` 另传入 `ab2be97`。全卡、浏览器分镜、同场切球反事实回放、C1 和重复复跑不重复计数。

```text
3v3 3v3-assist air-pass-contact air-pass-motion audit-skill-rules
block-contact block-drill block-feedback block-gather board-block-transition
brain-drive-choice brain-drive-reads brain-handles brain-layup-strip brain-pass
brain-roll-pass brain-swipe-rate contact-dunk-quality contact-protection contact-stamina
contest-feedback contested-layups dive-recovery-input dribble-combo dribble-drill
dribble-hands dribble-stick-exit drop-contact dunk-air-contact dunk-fouls
fade-contest far-layup finish-modes footwork footwork-matchup
gather gather-dribble gather-kick hard-contact-impact hard-dunk
history-finish interception-feedback interception-recovery jump-foul-contact layup-block-window
layup-fumble lefty-shooters legend-moves legend-rebounds manager-brain-browser
manager-coach manager-possession manager-rotation manager-skills-unit manager-stats
manager-tactics motion-block-v2 motion-board-v2 motion-contact motion-feet-v2
motion-finish-v2 motion-handles motion-handles-v2 motion-pass-v2 motion-post-v2
motion-rebound motion-release motion-roster motion-shoot-v2 motion-steal-v2
move-ratings pass-drill pass-rating pass-steal perfect-layup-contest
poke-steal post-fake-chain post-moves post-spin-release post-steps
post-turn pump-fake-steal rebound-audio rebound-hold rebound-input
replay-record replay-transition rim-foul-contact room-snapshots run-spin-feint
screen-contact-balance shooting-hands shot-drift-direction shot-forms shot-guard
shot-style spin-direction spin-footwork sprint-direction-shot sprint-dribble-tiers
sprint-drive-finish sprint-trail stance-slide standing-dunk steal-drill
steal-pace steal-timing t3-alley-catch-pose t3-alley-passer t3-catch-choices
t3-catch-reset t3-catch-shoot t3-center-release t3-dribble-rebound t3-drive-finish
t3-handle-finish t3-pass-catch t3-pass-contact t3-stick-pass t3-trae-catch
t5-air-pass-release team-contact-flow team-idle-facing team-pass-aim training-court-browser
tune-text winning-dunk-slow
```

</details>
