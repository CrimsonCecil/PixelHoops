# 历史球员和球队

## 收录口径

2026 年 12 月 26 日版本按独立球员计有 5,184 人。保留旧标识 581 个，新增 4,603 个。现役 526 人按 [NBA 30 队页面](https://www.nba.com/teams)与[双向合同名单](https://gleague.nba.com/twowayplayers)核对。离队池另保留 5 人，表示本次不在 NBA 30 队名册中。

- 历史出场以 [NBA Stats](https://www.kaggle.com/datasets/sumitrodatta/nba-aba-baa-stats) 的 Player Totals 与 Player Career Info 为准，使用 2026 年 12 月的资料快照。沿用原数据中的球员编号。收录 BAA 和 NBA 常规赛实际出场，包括赛季中转队的球员。跨队合计不计为球队，排除纯 ABA、季前赛、未激活和仅签约未出赛的条目。
- 经典球队覆盖 1946–47 至 2025–26 全部 80 个完整赛季，计 1,724 支球队、28,845 条效力记录，其中常规赛 28,826 条。年代按赛季结束年划分。2026–27 赛季只用于球员查漏，现役以在队名单为准。首页的精选阵容是 25 支推荐队，可切换年代查看全量。队服采用像素配色，部分球队沿用同队现代配色。
- [季后赛补表](playoffs.json)收录 19 条该队当季只有季后赛出场的记录。依据[逐场比赛记录](https://www.kaggle.com/datasets/eoinamoore/historical-nba-data-and-player-box-scores)，按球员、赛季、球队查缺，再与赛季合计核对。早年逐场记录不完整，不能据此断言已囊括所有季后赛球员。号码有分歧时仍留空，如 1966 年湖人 Tom Hoover。
- 18 人复用原球员，含 2013 年马刺的麦迪。新增的[卢卡·维尔多萨](https://www.nba.com/bucks/news/milwaukee-bucks-request-waivers-on-luca-vildoza)是 2022 年雄鹿季后赛轮换，未列入现役和传奇。补表总计依次为场次、分钟、得分、篮板、助攻，均为该队季后赛数据。这批 1–8 场的小样本统一以 72 分轮换档加入，沿用既有身材、动作和专属。未纳入常规赛分位或荣誉计算。
- 传奇保留原 50 人。历史球员第一批入选条件为 [NBA 75 周年名单](https://www.nba.com/news/nba-75th-anniversary-team-announced)、名人堂标记且至少 250 场、至少 5 次全明星、至少 3 次最佳阵容、常规赛 MVP 或最佳防守球员，任一即可。名人堂标记包含后来担任教练的人，单凭这个标记不提高总评。第一批入选 147 人。75 周年入口包括并列入选者及在役球员，共 76 人，不额外计数。
- 在已有历史球员中再选出 32 人，条件为至少一次[总决赛 MVP](https://www.nba.com/news/history-finals-mvp-winners)、两次[最佳第六人](https://www.nba.com/news/history-sixth-man-of-the-year-winners)、五次[最佳防守阵容](https://www.nba.com/news/history-all-defensive-team)，或至少三次全明星且入选过[最佳阵容](https://www.nba.com/news/history-all-nba-teams)。满足一项即可，沿用原来的能力、徽章与打法。本轮未增加独立球员数，也未给这 32 名传奇额外的总评下限。
- 选人默认现役。在传奇入口可按组织传球、外线接投、急停中投、突破终结、内线进攻、外线防守、协防护筐、卡位篮板筛选，也能按专属名查找。229 位传奇各归入一类。
- 球衣号码依据 [APBR 历史档案](https://www.apbr.org/)、[公开名册数据](https://github.com/llimllib/nba_data)、[Basketball Reference](https://www.basketball-reference.com/teams/) 与 [Land of Basketball](https://www.landofbasketball.com/) 等来源按赛季、球队和人核对。保存原字符串以区分 0 和 00。28,476 条历史效力记录含号码，369 条空缺或有冲突，界面留空。新增传奇代表卡 179 人均有号码。本轮补入 378 条，逐年核对球队名册与号码历史，保留同队因人员更替而重复使用的号码，遇到多号或分歧未解时仍留空。
- 经典球队可直接搜索人名、别名、赛季或球队组合。比如「麦迪 马刺」「2013 SAS McGrady」「2001 76人 艾弗森」。有本队结果时优先显示，点“所有赛季”展开。清空搜索回原球队，位置筛选保留。五人局同样按全队实际名单检索，含替补与仅季后赛出场者。
- 4,603 名新增球员均可用中文名或英文名检索。别名和译名仅供游戏检索，英文原名全部保留。John Tschogl、Mike Bytzura 和 Ray Radziszewski 的中文名为暂译。345 位入选过全明星的新增球员均有造型参考，部分为黑白照片或其他年龄段的资料。754 人缺头像参考，使用临时像素造型。正脸测量与手工选型覆盖有重叠。球员共享已有普通话语音，不模拟真人声音。

## 实现

每人只在 ROSTER 注册一次。历史球队对原有球队枚举不可见。赛季键由 y、结束年、队码、下划线和原球员键组成，例如 y1996CHI_jordan。按需在 ARCH 建立赛季卡，用 baseKey 继承人物外观、声音、动作包和专属，保留当年的位置、号码和球队。赛季版本不继承基础卡算出的徽章缓存。周更仍只作用于旧有现代球员池。房间协议 4 阻止旧客户端把新键误识别成其他球员。

### 2027 年 1 月 2 日历史评分校准

4,653 张历史代表卡包括 50 张原有手工传奇和 4,603 张历史卡。28,845 张球队赛季卡包含现役球员的过往赛季。526 张现役基础卡与周更独立，5 张离队卡不进入经理人新抽取。

- [NBA / BAA 数据集](https://www.kaggle.com/datasets/sumitrodatta/nba-aba-baa-stats)取 2027 年 1 月 1 日快照。按球员编号、赛季结束年、队码匹配 Player Totals、Advanced、Player Shooting 和 Player Play By Play。保留至 2026 年的完整赛季。2027 年名单只用于身份核对。
- grades.py 在每季内比较得分效率、上场时间、篮板、组织、失误、防守贡献、BPM 和每 48 分钟胜利贡献值。短赛季和少分钟向轮换档收缩。至少出场 15 次才应用该季的荣誉下限。常规赛数据充足时优先选高分赛季，同分取更多上场时间。ratings.py 列明原手工传奇的代表年、个别巅峰赛季和总评修订。早期阵容、荣誉覆盖与现代不同，跨时代总评是游戏估值。
- 24 个单项和 8 个团队属性按赛季计算。投篮分距离与出手量，三分和罚球对小样本参考前后两年。跑扣、站扣从 1996–97 起参考实扣次数、扣篮出手占比与受助攻比例，结合体型、年龄、弹跳估计。缺测时使用位置、身材和当季表现估算。三分线出现前的远投、早期护筐、滞空和背身技术等均有不确定性。19 个仅季后赛队次保留 72 总评，参考附近赛季并收缩。维尔多萨只有极少样本，使用低分钟控卫中位数。
- vertical.csv 来自[联合试训归档](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_draft_combine)的 draftcombinestats 文件，按项目 footwork/combine.csv 已核对的 NBA 编号和试训年匹配。原地与最大弹跳、臂展、卧推和冲刺作为有限参考。复算可执行 `python3 qa/history/combine.py '/path/to/draftcombinestats_*.parquet'`，需要 duckdb。scouting.json 为 103 名具有明显特色的球员提供巅峰单项估值，包含现役球员历史版本。其余赛季按时间、总评差与实际表现调整。
- 每张赛季卡的 32 个值按 fields 与 R5.F 顺序加 35 编为等长字符串，和 clubs 行序一致。预览与实战读取同一行。跑扣等内部值按百分制保存，界面乘 99 四舍五入。代表卡和赛季卡共享球员身份、体型、专属与动作偏好，按各自属性重新计算动作资格、派生项与徽章档位。保留 5V5 原排阵规则。
- 3V3 经理人首发、补强及重抽先按现役与历史分组抽取代表卡。每组三人随机一席保底现役，其余两席分别按 25% 概率选现役，整体期望占比 50%，各组之间不轮换。优先满足对应位置与原总评区间，缺人时优先同组最近档。同一身份去重，旧候选包沿用。比例只针对提供的候选人。

新增球员按数据与位置分配打法，179 名代表人物使用独立名称，复用 18 种专属判定。三人局的组织传球就绪提示按实际传球对象判定。接应跑空与接投出手分别提示接应质量和命中率加成，仍共用冷却。专属沿用单挑和三人局规则，五人局使用团队徽章与战术。21 人另外覆盖特定终结选择权重，沿用主线防守判断与命中结算。勾手类低位专属在其他动作触发时，角标显示实际的跳投、上篮或扣篮名称，专属计数仍按原技能统计。

## 复算和测试

原始 CSV 放在仓库外。仓库只保留编译数据、个别对照表、运行时代码和测试。更新资料日期时同时检查身份对应、人数、缺测和快照测试。

~~~sh
python3 qa/history/build.py /path/to/unpacked-csv
node qa/history/verify.cjs
node qa/history/ratings.cjs
node qa/manager-team-draw.cjs
node qa/manager-curve.cjs
node qa/history-skills.cjs --engine
node qa/history-finish.cjs
node qa/history-post-cues.cjs
node qa/history-voice.cjs --browser
node qa/history-picker-browser.cjs
node qa/street-experience.cjs
~~~

浏览器测试通过 PH_PLAYWRIGHT 和 CHROME_PATH 指定本地依赖。发布后按 AGENTS.md 逐文件比对，再用 PH_GUANGZHOU=1 运行 history-picker-browser.cjs。同源 GET 与 HEAD 之外的请求会被拦截。

## 历史外线防守

按当年防守荣誉、入选次数、年龄与位置区分外线盯防和内线护筐。鲍文等球员的外防与抢断独立标定。用 `node qa/history/ratings.cjs` 核对防守、组织、投射、篮板、扣篮包及代表年一致性。
