# 历史球员和球队

## 收录口径

2026 年 12 月 26 日版本按独立球员计有 5,183 人。保留旧标识 581 个，新增 4,602 个。现役 526 人按 [NBA 30 队页面](https://www.nba.com/teams)与[双向合同名单](https://gleague.nba.com/twowayplayers)核对。离队池另保留 5 人，表示本次不在 NBA 30 队名册中。

- 历史出场以 [NBA Stats](https://www.kaggle.com/datasets/sumitrodatta/nba-aba-baa-stats) 的 Player Totals 与 Player Career Info 为准，使用 2026 年 12 月的资料快照。沿用原数据中的球员编号。收录 BAA 和 NBA 常规赛实际出场，包括赛季中转队的球员。跨队合计不计为球队，纯 ABA、季前赛或只在季后赛上场的记录不在此表内。
- 经典球队覆盖 1946–47 至 2025–26 全部 80 个完整赛季，计 1,724 支球队、28,826 条效力记录。年代按赛季结束年划分。2026–27 赛季只用于球员查漏，现役以在队名单为准。首页的精选阵容是 25 支推荐队，可切换年代查看全量。队服采用像素配色，部分球队沿用同队现代配色。
- 传奇保留原 50 人。其余新增球员入选条件为 [NBA 75 周年名单](https://www.nba.com/news/nba-75th-anniversary-team-announced)、名人堂标记且至少 250 场、至少 5 次全明星、至少 3 次最佳阵容、常规赛 MVP 或最佳防守球员，任一即可。名人堂标记包含后来担任教练的人，单凭这个标记不提高总评。新增入选 147 人。75 周年入口包括并列入选者及在役球员，共 76 人，不额外计数。
- 球衣号码依据 [APBR 历史档案](https://www.apbr.org/)、[公开名册数据](https://github.com/llimllib/nba_data)、[Basketball Reference](https://www.basketball-reference.com/teams/) 与 [Land of Basketball](https://www.landofbasketball.com/) 等来源按赛季、球队和人核对。保存原字符串以区分 0 和 00。25,901 条历史效力记录含号码，2,925 条空缺或有冲突，界面留空。新增传奇代表卡 147 人均有号码。
- 4,594 名新增球员有中文名。别名和译名仅供游戏检索，英文原名全部保留。8 人尚无确认译名。1,420 人缺头像参考，使用临时像素造型。正脸测量与手工选型覆盖有重叠。球员共享已有普通话语音，不模拟真人声音。

## 实现

每人只在 ROSTER 注册一次。历史球队对原有球队枚举不可见。赛季键由 y、结束年、队码、下划线和原球员键组成，例如 y1996CHI_jordan。按需在 ARCH 建立赛季卡，用 baseKey 继承人物外观、声音、动作包和专属，保留当年的位置、号码和球队。赛季版本不继承基础卡算出的徽章缓存。周更仍只作用于旧有现代球员池。房间协议 3 阻止旧客户端把新键误识别成其他球员。

总评为游戏估值。以得分、篮板、助攻、抢断、封盖和上场时间构建贡献指数，在当季按百分位换算，小场次向轮换档收缩。至少出场 15 次才应用当年荣誉下限，包括一防 84、二防 82 和最佳防守 88。代表卡的选择和荣誉保底见 build.py。经典球队的分数依当季数据，实际能力从代表卡按总评差适度调整，力量与速度的改动较小。身高、体型和打法复用代表卡，无法复原每个年龄的细节。5V5 依位置和总评排阵，历史首发记录每 12 场给排阵优先级加 1，最多加 4，不修改上场后的能力。

新增球员按数据与位置分配打法，147 名代表人物使用独立名称，复用 18 种专属判定。专属沿用单挑和三人局规则，五人局使用团队徽章与战术。21 人另外覆盖特定终结选择权重，沿用主线防守判断与命中结算。

## 复算和测试

原始 CSV 放在仓库外。仓库只保留编译数据、个别对照表、运行时代码和测试。更新资料日期时同时检查身份对应、人数、缺测和快照测试。

~~~sh
python3 qa/history/build.py /path/to/unpacked-csv
node qa/history/verify.cjs
node qa/history-skills.cjs --engine
node qa/history-finish.cjs
node qa/history-voice.cjs --browser
node qa/history-picker-browser.cjs
node qa/street-experience.cjs
~~~

浏览器测试通过 PH_PLAYWRIGHT 和 CHROME_PATH 指定本地依赖。发布后按 AGENTS.md 逐文件比对，再用 PH_GUANGZHOU=1 运行 history-picker-browser.cjs。同源 GET 与 HEAD 之外的请求会被拦截。
