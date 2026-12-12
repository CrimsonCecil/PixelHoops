# 球员近况与赛季基准

2026-12-12 更新。30 支球队的 529 张现役卡来自 [ESPN 各队名单](https://www.espn.com/nba/teams)，包含名单内的双向球员。另有 50 张传奇卡，共 579 张可选卡。传奇卡不参与近况更新。原有 336 张现役卡保留游戏标识，193 张新增卡使用位置模板、实测身高体重、像素风外观预设和已有动作包。没有为每人制作定制模型、独立配音、专属技或完整生涯档案。四个号码未公布或同队冲突，暂留空，分别为小迈克尔·波特、特伦斯·曼、拉斐尔·卡斯特罗和小凯文·麦卡勒。0 与 00 分开处理。

## 数据与复核

- season.json 的 columns 对应每行球员字段，fields 对应 current 和 prior 的统计顺序。来源为 [NBA 本季传统数据](https://www.nba.com/stats/players/traditional?Season=2026-27) 与 [上季数据](https://www.nba.com/stats/players/traditional?Season=2025-26)。按姓名与球员 ID 交叉整理，本季匹配到 486 人，上季 443 人，未匹配的样本留空。ESPN ID 用于日常更新，游戏内标识用于兼容旧录像与收藏。球队归属、新签约和赛季基准需单独复核。
- window.json 记录美东 2026-11-28 至 12-11 的 75 场[已结束比赛](https://www.espn.com/nba/scoreboard/_/date/20261211)及球员合计。415 人出场，285 人达到近况场次和分钟门槛，258 人在球员卡上有实际增减。统计时间按数据源的整分钟记录，最近 14 天与本季样本存在重叠。
- 赛季基准以分钟为权重，低样本适量参考上季，折算最多 450 分钟。用三分产量和效率、两分效率、助失、抢断、封盖和篮板调整玩法属性。现有卡单个赛季统计项通常最多调整 2 点。新卡的能力、位置细分与造型包含估算。两分命中率只能粗略反映终结，抢断和盖帽也无法代表完整防守。
- 独立调整低档角色。后卫优先补横移、外防和持球，内线补内防、力量和近投。位置保底对基础值的改动可能超过 2 点。总评设下限 72。身体尺寸和专属技不受近期表现影响。
- 滚动近况需要 3 场、48 分钟、基准至少 90 分钟。三分看三分命中率，近投参考两分命中率，各需近期 10 次和基准 25 次出手。近期少于 35 次出手时单项限 1 点。前后场篮板、盖帽和抢断按每 36 分钟变化，五对五传球准度参考助攻减去 0.75 倍失误。按样本量缩减后，每项相对基准限 ±2。缺席与小样本不扣分。传奇与总评不随近况浮动。
- 建议每日读取，周更前检查异常和对局，再统一发布固定版本。近况只取一次，无复利。对局中不联网请求第三方。当前没有定时发布。赛季更替应重建基准和名单后再更新窗口。

## 本地复算

在仓库根目录运行。需要 Python 3.9 以上、curl 和 Node。默认截止日为美东昨天。赛程未完赛、赛季不符、场次过少、重复比赛、统计不合法时停止。抓取仅写本地文件和缓存。

~~~sh
python3 -B qa/form/recent.py --output /tmp/ph-next.json
python3 -B qa/form/build.py --window /tmp/ph-next.json
~~~

检查预览后才执行写入。四个 JS 文件只更新生成标记下的内容。用 Git 差异确认改动，不要提交逐场缓存。

~~~sh
python3 -B qa/form/build.py --window /tmp/ph-next.json --apply
python3 -B qa/form/build.py --check
python3 -B qa/form/test_form.py
node qa/roster-form.cjs
node qa/roster-review.cjs
node qa/player-looks.cjs
node qa/legend-skills.cjs
node qa/skill-scrimmage.cjs 16 > /tmp/ph-skills.jsonl
node qa/rating-duels.cjs > /tmp/ph-duels.jsonl
~~~

离线复查只需从 --check 开始。对比旧版时，两个对局脚本均可在最后加一个含 js 目录的旧版项目根路径，技能脚本须同时提供场次数。结果为每行一条 JSON。详见[平衡测试](../../BALANCE-2026-12-12.md)。
