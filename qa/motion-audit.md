# 对抗和空中动作盘点

按 `e5d3b53` 的比赛代码归纳 **25 个可分别验收的场景**。每行按球员当时的任务和收势分组，同一回合可以先有抢板再有补扣。左右镜像、体型、卡面、模式和强弱档不重复计数。只看比赛动作，不含入场、庆祝、运镜和特效。

上版的跳投后摇有 **4 类**，即迈一步、连续跨步、踉跄和后坐撑地。常规原地屈膝回弹是保留项。横向并步与前后跨步属于同一类连续步，脚印不同。它们都在下表第 1 行。其余 24 行是扩展建议，建议先试 7 项，再试 9 项，另 8 项只需小幅加强。

按 `PH.game.ARCH` 的 5,184 张基础卡读取动作接口，`personalShot` 按 `base` 去重有 1,824 种下肢组合，按 `id` 去重有 4,164 套完整组合。另用 `movingShots`、`personalFinishes` 各自按 `id` 去重，有 36 种移动投和 180 种篮下终结。这些是已有动作库的规模，同一后摇可以接在不同出手后面。能否接入还取决于速度、方向、接触和空间。

## 逐场景建议

代码入口默认在 `js/game.js`。末列是可复用的 `qa/*.cjs` 脚本名，列出入口不代表已验证建议效果。

| # | 场景 | 现有动作和入口 | 建议表现与边界 | 顺序 | 回归入口 |
|---|---|---|---|---|---|
| 1 | 正面跳投 | `jumperStep`、`followShot` 按急停、漂移、后仰、深远投和接触选收势 | 有空间再走大步，跑动或追板立刻接管。普通定点保留回弹 | 本轮 | `jumper-follow` |
| 2 | 背身翻身、勾手 | `postShotVariant`、`hookMotion` 按转向和出手手别举球 | 翻身后让肩先回正，勾手落地展开护球臂。起跳前不挪轴脚 | 微调 | `post-turn` |
| 3 | 假投、虚点与跨步 | `pumpFake`、`upStepSpan` 区分贴地、腾空和背身假投 | 提踵和压肩做出虚实差，不延长骗跳窗口或多给一脚 | 微调 | `up-and-under` |
| 4 | 空中改传 | `beginDish`、`recoverDish` 保留撤扣惯性，碰撞后收臂救球 | 底线反向传球时让下肢稍滞后于肩，出球后再跨步扭回。不能延后出球 | 第二批 | `air-pass-motion` |
| 5 | 行进上篮、欧洲步、反篮与抛投 | `layFlow`、`floatPose`、`finishFollow` 已区分托举、摆腿和落地宽度 | 快攻冲过篮筐再刹车，欧洲步斜向换脚，反篮转肩回头。原地小抛投只垫步 | 首批 | `motion-finish-v2` |
| 6 | 拉杆、换手与扣改上 | `chooseAirFinish`、`startClutch`、`d2lAir` 可在空中换路线 | 收腹避手后再伸展，落地从缩腿侧卸力。出手前保留球和手掌的接触 | 第二批 | `double-clutch` |
| 7 | 扣篮和松框 | `dunkRise`、`dunkIK`、`finishFollow` 区分单手、双手、挂框和扣失 | 冲扣松框后沿摆动方向跨步，站扣双脚压低。扣失或掉球不补挂框 | 首批 | `motion-finish-v2` |
| 8 | 空接和自抛自接 | `startAlleyReach`、`finishTeamAlley`、`selfAlleyStep` 区分够球、接稳和漏接 | 漏接时伸手越过球后向侧方收两步。接稳后只执行实际终结的那次落地 | 首批 | `t3-alley-recovery` |
| 9 | 篮下迎撞与犯规 | `finContact`、`thruHit`、`foulRecoil` 区分扛住、被挤偏、撞退和倒地 | 扛住者沉肩，吃力方沿受力侧踉跄或撑地。只读既有碰撞结果，不能给同一接触再判一次 | 首批 | `dunk-air-contact`、`rim-foul-contact` |
| 10 | 持球突破、无球切入与封路 | `collide`、`braceBody`、`charge` 已按相对速度、体型和站位处理相撞 | 正撞时一退一撑，擦肩跑过只偏肩。造进攻犯规沿用原判，不能因夸张后仰多吹一次 | 第二批 | `two-sided-contact`、`fouls` |
| 11 | 背身靠打与转跨步 | `postFeet`、`moveDefense`、`collide` 处理贴背、转髋与顶退 | 进攻者顶完再开肩，防守者后脚补稳。重复背打不应逐次叠加位移 | 微调 | `motion-post-v2` |
| 12 | 变向、撤步运球与被晃 | `updateAction` 的 `stepback` 分支有腾空段。`moveDefense` 已有偏移、踉跄、转圈、坐倒四档 | 撤步时腿先落、球后收，被晃者反踩制动。保留原晃倒档和可操作时间 | 第二批 | `motion-handles-v2`、`spin-footwork` |
| 13 | 挡拆、手递手掩护与无球绕挡 | `team3.screenHit` 与 `render.js` 的 `PH.scr` 按实挡强弱分档 | 挡人者压髋，被挡者先绕肩再追。轻擦不停步，实挡不再结算普通撞击 | 第二批 | `screen-contact-balance` |
| 14 | 传球与受压接球 | `passSend`、`receiveHands`、`team3.catchHands`、`team5.catchPose` 按高低球迎接和缓冲 | 偏球用跨脚和转肩接稳，普通胸传短收臂。不能延迟接投或吸附原本够不到的球 | 微调 | `motion-pass-v2` |
| 15 | 站立举手与近身干扰 | `contestPose`、`contestReach` 按来球侧选手 | 近身抬肩、后脚撑住即可，不加起跳或扩大干扰半径 | 微调 | `motion-block-v2` |
| 16 | 扑防、追帽、垂直封盖 | `startBlock`、`challengePose`、`blockRecovery` 已有主手、平衡臂和落地屈膝 | 远扑落空沿原方向跨两步，追帽拨球后侧身过人，垂直起跳原地收膝。转争板立即接管 | 首批 | `block-flight`、`board-block-transition` |
| 17 | 进攻者被帽、被切落 | `contactBlock`、`blkReact`、`blkMove` 有受击与失衡恢复 | 强封盖带动出手肩回撤，轻擦只收腕。被盖后不再叠加正常跳投随挥 | 首批 | `blocked-shot-feet` |
| 18 | 对球掏抢、切收步 | `stealVariant`、`touchDribble`、`gatherSwipe` 区分高劈、低掏、远扑和切球 | 扑空伸手侧多压一拍，被切者手臂扑空后回收。保留切球和盖帽的记账分界 | 第二批 | `motion-steal-v2` |
| 19 | 截传、挡出与反抢 | `planPassSteal`、`passStrideFeet`、`passIntercept` 已有跨步截线和回收 | 截稳后把球带向安全侧，拨出去才转身追。不能缩短失衡期或改变可拿球时间 | 第二批 | `interception-recovery` |
| 20 | 地面卡位 | `boxBehind`、`poseTarget` 的 `box` 分支与 `collide` 处理背挡和重心 | 后脚顶地、前臂护空间，发生硬碰才明显偏移。不能扩大卡位体积 | 微调 | `t3-board-position` |
| 21 | 起跳摘板、空中碰撞与落地护球 | `boardJump3`、`boardImpact`、`carryBoardGather` 按落点伸手，空中接触按冲量分摊 | 冲抢后侧落护球，双人相撞向各自失衡侧垫步，原地篮板沉髋。不能延误二跳和出球 | 首批 | `motion-board-v2`、`t3-rebound-read` |
| 22 | 点板与连续起跳 | `tipBoard`、`rodTip` 改变球速，允许继续争抢 | 指尖挑出后短促收臂，落下立即蹬起。不能预分配球权或延长禁抢时间 | 微调 | `legend-rebounds` |
| 23 | 补篮和补扣 | `tryPutback`、`carryPutback` 区分补拨和扣入 | 单手点补短收腕，飞身补扣松框后再找重心。只留一次落地，不重复摘板收势 | 第二批 | `motion-board-v2` |
| 24 | 散球、鱼跃救球和滑行碰撞 | `pickDrop`、`diveTick`、`finishDiveGrab` 区分弯腰捞球、腾空滑行与碰人 | 扑空摊手撑地，抢到就抱胸侧滚。保留原滑行距离、拿球条件和起身时机 | 第二批 | `dive-recovery-input` |
| 25 | 五人场中圈跳球 | `team5.js` 的 `setupTip` 与 `tip` 阶段决定拨球方向和归属 | 双方错峰落地，拨球侧随腕。保留原结果和开表时刻 | 微调 | 建议新增起跳、触球与计时同步检查 |

## 怎么决定幅度

- **先看真实来势。** 首批从快攻上篮、扑空追帽、空中抢板三组开始。同一球员做静止、冲刺和中途推杆三次。冲得快才多走一步，没有冲量的动作保留短缓冲。跳投的 1.5 倍目标不能直接套到持球、卡位、挂框或争板。
- **一次落地只由一个动作接管。** 例如空接被帽后按被帽恢复，补扣后由松框动作接管。发生新输入、拿球、二跳或转罚球时停止追加位移，优先保证本次动作的接触和操作。
- **同一场面做正反例。** 以体型不同的两名球员重放左右两侧，比较无接触、擦碰与正撞。按 30、60、120 Hz 检查支撑脚、手球距离、受力方向和场地边界。对照得分、犯规、球权、触球帧及切换后首个可操作帧。对移动幅度会改变后续站位的动作，另测会不会凭空多拿篮板、抢断或干扰机会。
