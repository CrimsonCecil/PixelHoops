# 2026-12-28 投篮手复核

投篮包标明球员自身的左、右手，按比赛中跳投的出手手别记录。镜头正对球员时，屏幕左右与球员左右相反。开局控球、跳投、假投和常规罚篮从同一份球员资料取手向。临场变向、近筐换手和勾手仍按动作与防守空间选手。

## 资料与口径

- 5,184 名独立球员中，4,891 人匹配到 [Basketball Reference 球员资料整理表](https://github.com/atousat/basketball-reference-players-scraper/blob/fc8d69c8597e34b34ec87635d073d6538f3fd2ae/Dataset/Players_info.xlsx) 的单一 Shoots 记录。用[生涯索引](https://www.kaggle.com/datasets/sumitrodatta/nba-aba-baa-stats)还原英文名和编号，再按名字和生日或首季核对。例子包括同名的 [1999 年出生的 Nate Williams](https://www.basketball-reference.com/players/w/willije02.html) 与 [1950 年出生的 Nate Williams](https://www.basketball-reference.com/players/w/willina01.html)，两人出手方向相反。
- 补查 271 人的 Basketball Reference 球员页或逐场记录。另有 20 人用 SalarySwish 球员资料补充，例如 [Luca Vildoza](https://www.salaryswish.com/players/luca-vildoza) 和 [Ernest Udeh Jr.](https://www.salaryswish.com/players/ernest-udeh-jr)。剩余两人曾更换投篮手。
- [特里斯坦·汤普森](https://www.nbcsports.com/nba/news/tristan-thompson-talks-switch-from-left-to-right-handed-shooter)从 2013–14 赛季开始投右手，2012–13 代表卡仍为左手。[梅森·普拉姆利](https://www.si.com/college/duke/nba-blue-devils/duke-basketball-mason-plumlee-making-changes)在 2022 年 3 月换用左手罚球，[后来也用左手跳投](https://abc7.com/post/the-nba-vet-and-rookie-whove-embraced-their-unusual-shooting-forms/12657144/)。卡片精度为整季，2021–22 按该季主要用手保留右手，2022–23 起用左手。
- [克努佩尔](https://www.basketball-reference.com/players/k/knuepko01.html)保留右手。[阿夫迪亚](https://www.basketball-reference.com/players/a/avdijde01.html)改为右手。[大卫·罗宾逊](https://www.basketball-reference.com/players/r/robinda01.html)、[比尔·拉塞尔](https://www.basketball-reference.com/players/r/russebi01.html)等 347 人补为左手。共 378 人用左手，4,806 人用右手。

## 规则与复测

旧名单有分散的标记，后加入的历史卡大多默认右手。现在由 `shootsLeft` 按基础球员标识和赛季结束年统一解析，赛季版沿用同一入口。投篮包负责起手姿态与时钟，投篮手决定主辅手和出球侧。罚篮接稳后由画面中的双手共同定位球心，假投从当前球位开始，落回原持球侧的三威胁位置。命中判定、能力和 AI 选招规则保留原值。

运行 `node qa/shooting-hands.cjs --all`。逐一用非投篮侧控球启动跳投，比较实际可见的掌心、球心和离手坐标，另查 28,845 张赛季卡，以及 30、60、120 Hz 的罚篮和假投。用 `node qa/lefty-shooters.cjs` 检查肩部朝向，用 `node qa/motion-release.cjs` 核对空位与贴防的时钟和干扰。新增球员时要查证 Shoots 并按球员唯一标识更新，遇到换手再核对相应赛季。

# 2026-12-12 名单与平衡

30 支球队共 529 名现役和 28 名传奇。本次加入 193 名现役球员。名单来源、基准与近况算法、缺号说明、复算步骤见[赛季与近况](qa/form/README.md)。专属触发、胜场、能力分布和极端对局见[平衡测试](BALANCE-2026-12-12.md)。下方保留过去版本的记录。

# 2026-12-03 球员名单与能力复核

游戏名单从 314 增至 364 张：300 张现役卡和 14 张原有传奇卡逐张复核，再加入 36 名现役和 14 名传奇。现役新增来自 25 队；传奇覆盖五个位置，和现役名单各自独立，避免把老皮蓬、韦德与现役小皮蓬、迪恩·韦德混在同一张卡上。

## 资料与能力口径

- [ESPN 各队名单](https://www.espn.com/nba/teams)决定现役归属、已公布的球衣号码和新卡体型。德章泰·穆雷归太阳，杰伦·格林归鹈鹕。球员刚换队时，如果队表还没刊出新号码，暂用已有号码。
- [ESPN 2026–27 常规赛](https://www.espn.com/nba/stats/player/_/season/2027/seasontype/2)与 [2025–26 常规赛](https://www.espn.com/nba/stats/player/_/season/2026/seasontype/2)使用 30 队逐队数据。转队球员合并分队样本；三分同时看两季出手数、命中率和每 36 分钟出手。小样本向原能力收缩，低产内线不能靠少量命中变成外线射手。罚球按实际出手平滑；造犯规参考罚球与投篮出手的比例。防守、篮板量按同位置比较，抢断和盖帽不代替全部防守能力。
- [NBA 2KLab 12 月 2 日能力页](https://www.nba2klab.com/nba2k-player-ratings)用来对照中投、移动、传球意识等公开比赛统计不能单独说明的能力。以游戏原有能力为锚点限幅调整。未匹配到 2K 的人优先用可查的实际比赛和保留的原卡能力，不用推算冒充实测。扣篮资格等玩法阈值不因小幅调分无故翻转。
- 现役采用当前角色与赛季样本；传奇采用选定的代表赛季，参考 [NBA 官方球员档案](https://www.nba.com/stats/players)和 [篮球名人堂](https://www.hoophall.com/hall-of-famers/)，保留时代差异。乔丹采用 1990–91，诺维茨基采用 2006–07。传奇动作沿用合适的投篮、运球和扣篮包；技能和徽章保持各自玩法限制，不为新增名人合成声音。
- 新增 50 张球员卡均有逐季数据和荣誉链接。常规赛、季后赛分开；有些老赛季或 NBA/ABA 拆分用 [StatsCrew 逐季表](https://www.statscrew.com/basketball/stats/)交叉补齐，NBA 官方档案用于荣誉。未记录的统计留空。

## 在游戏中如何使用

`js/roster.js` 底部保存新增球员及已审定的最终数值；复核层在旧卡的档位处理之后应用，避免对审定值再压一次。逐年资料在 `js/career-data.js`；罚球、组织与跑动的参考维度仍由 `js/r5.js`、`js/r2k.js` 和 `js/measurements.js` 提供。

全部球员可在 1V1、3V3 和训练的名单中选择。5V5 按现役的 30 队组织首发和替补，传奇卡不混入真实球队。旧球员的标识保留，录像仍按原标识读取。联机两端使用同版名单，以免一侧无法识别新增卡。

多孙姆三分从 64 调到 85：2026–27 为 51/117（43.6%），2025–26 合计 123/280（43.9%）。游戏里的 85 是能力值，不是命中率。用录像 4:50 的原站位验证：更新后射程内真正放空时会接投；被贴住、或换成戈贝尔时仍不会贸然出手。

吹杨罚球用 [NBA 官方逐季数据](https://www.nba.com/stats/player/1629027/traditional) 校准。2024–25 至 2026–27（截至 12 月 7 日）合计 696/805（86.5%），比仅看 2025–26 的 97 次罚球更稳。电脑罚球以 86% 为基准。
