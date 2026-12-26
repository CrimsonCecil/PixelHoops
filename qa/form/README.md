# 球员近况与赛季基准

2026-12-26 核对 [ESPN 30 队名单](https://www.espn.com/nba/teams) 和球队公告。当前可选 581 人，30 队 528 人，离队保留 3 人，传奇 50 人。离队卡沿用原有游戏标识和比赛记录，只进入自由选人，不进入球队阵容与斗牛之王现役池。可用中英文名、球队简称、中文全名或游戏标识搜索。新秀池取赛季表经验为零且上季没有出场记录的在队球员，现有 74 人。该身份不决定总评、奖池或牌色。传奇不参加近期表现更新。

- [猛龙签下泰里克·基并裁掉小凯文·麦卡勒](https://gleague.nba.com/news/raptors-sign-tyreke-key-to-two-way-contract)，[公牛裁掉德鲁·彼得森](https://www.nba.com/bulls/news/bulls-waive-drew-peterson)和[奥兰多·罗宾逊](https://www.nba.com/bulls/news/chicago-bulls-waive-orlando-robinson)。新卡彼得森和基使用位置基准、登记身高体重、双图复核的像素脸及现有共用录音。缺少完整赛季样本时，建卡不补造统计。
- 按[掘金和快船交易](https://www.nba.com/news/nuggets-clippers-aaron-gordon-trade)、[步行者签约](https://gleague.nba.com/news/indiana-pacers-sign-blake-wesley)以及[开拓者公告](https://www.nba.com/blazers/news/trail-blazers-sign-gary-trent-jr)调整七名原有球员。小加里·特伦特的 5 号与霍勒迪冲突，齐克·纳吉的 22 号与乔丹·米勒冲突，新入队球员号码暂留空。0 与 00 分开处理。
- 运动表现基准仍为 12 月 12 日。身高以登记英寸换算，原数值在半厘米取整误差内保留。名单生成只写开始和结束标记之间，保留人工修订的发型、五官、装备与肤色。每次发布前执行下列测试。

~~~sh
python3 qa/form/build.py --check
node qa/roster-form.cjs
node qa/roster-review.cjs
node qa/roster-picker-browser.cjs
node qa/audit-skill-curry-check.cjs
~~~

## 数据与复核

- season.json 的 columns 对应每行球员字段，fields 对应 current 和 prior 的统计顺序。来源为 [NBA 本季传统数据](https://www.nba.com/stats/players/traditional?Season=2026-27) 与 [上季数据](https://www.nba.com/stats/players/traditional?Season=2025-26)。按姓名与球员 ID 交叉整理，本季匹配到 486 人，上季 443 人，未匹配的样本留空。ESPN ID 用于日常更新，游戏内标识用于兼容旧录像与收藏。球队归属、新签约和赛季基准需单独复核。
- window.json 记录美东 2026-11-28 至 12-11 的 75 场[已结束比赛](https://www.espn.com/nba/scoreboard/_/date/20261211)及球员合计。415 人出场，285 人达到近况场次和分钟门槛，258 人在球员卡上有实际增减。统计时间按数据源的整分钟记录，最近 14 天与本季样本存在重叠。
- 赛季基准以分钟为权重，低样本适量参考上季，折算最多 450 分钟。用三分产量和效率、两分效率、助失、抢断、封盖和篮板调整玩法属性。现有卡单个赛季统计项通常最多调整 2 点。新卡的能力、位置细分与造型包含估算。两分命中率只能粗略反映终结，抢断和盖帽也无法代表完整防守。
- 独立调整低档角色。后卫优先补横移、外防和持球，内线补内防、力量和近投。位置保底对基础值的改动可能超过 2 点。总评设下限 72。身体尺寸和专属技不受近期表现影响。
- 近 14 天需要至少 3 场、48 分钟，基准至少 90 分钟。三分看三分命中率，近投参考两分命中率，各需近期 10 次和基准 25 次出手。前后场篮板、盖帽和抢断按每 36 分钟变化，五对五传球准度参考助攻减去 0.75 倍失误。传奇与总评不随近况浮动。
- 首期保留 12 月 12 日校准后的原始卡面及近况修正（最多 ±2）。此后的周报从上期实际卡面开始，每项单周最多 ±1，相对赛季基准累计最多 ±6，包含首期修正。卡面最高 99，保留位置下限。到达边界后不累计隐形分数。
- 新一期同时检验近 14 天和上期截止日后新增比赛。按比赛 ID 排除上期已有记录，新增样本至少 1 场、16 分钟，三分和近投各需至少 5 次对应出手。沿用按样本量缩减的统计公式。两组信号同为正或负时分别加减 1 分，同为中性时往基准回调 1 分。两者不一致或任一组样本不足时该项保持上期值。未出场的球员保留累计差值。
- 广州按北京时间每日 16:00 采集、周一 18:00 发布。赛季更替需复核名单、赛季基准、年度和人数校验后重建首期。系统遇到未完赛、错季或样本不足会保留上一期。

## 广州球星调整

在已配置自托管后端的广州实例上，三个单元文件随应用发布。它们以 pixelhoops 用户执行，仅把周更文件写入游戏数据目录的 form 子目录。广州使用 /usr/bin/python3.12、Node 22 和 curl。安装独立于代码同步，启用前核对实例、路径和已发布代码。

~~~sh
cd /opt/pixelhoops/app
install -d -o pixelhoops -g pixelhoops -m 0750 /opt/pixelhoops/data/form
install -m 0644 tencent/deploy/pixelhoops-form@.service tencent/deploy/pixelhoops-form-*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl start pixelhoops-form@seed.service
systemctl enable --now pixelhoops-form-collect.timer pixelhoops-form-publish.timer
systemctl list-timers --all 'pixelhoops-form*'
~~~

1. `seed` 首次安装时用内置快照生成报告，已有 current.json 时跳过。首期对比赛季基准。
2. `collect` 读取美东昨天为止的 14 天赛程，复用已结束的比赛，校验后原子写入 pending.json。它不改变玩家数值。
3. `publish` 只接受本次周一发布对应的美东周日快照。用游戏引擎检查调整和名单，先生成 reports/YYYY-MM-DD.md、归档前一期，再原子切换 current.json。重复执行同一期会跳过。数据缺失或异常时查看 `journalctl -u pixelhoops-form@collect -u pixelhoops-form@publish`。确认数据恢复且窗口仍对应本期时可依次启动这两个服务重试。停用时仅停用两个 timer，已发布结果仍保留。
4. 广州首页从同源 `/api/player-form` 读取快照。只在初始化时应用。离线回退到兼容的上次快照或内置值。球员详情显示相对赛季基准的累计差值，报告显示与上一期的差异。首期使用原格式，周更由 `advance.cjs` 生成版本 2，记录比赛 ID、上期和本期的卡面累计差值。发布前需要保留近 14 天的 box 缓存，用于核对采集汇总和提取新增比赛。
5. 初次进入首页在片头结束或跳过后显示焦点六人，浏览器按统计截止日记录已读。主页“球星调整”和 `/?form=1` 可回看。直达选人、回放或主动重播片头不自动覆盖。用 `python3 -B qa/form/test_weekly.py` 和 `node qa/form-browser.cjs` 本地验证，再用 `PH_GUANGZHOU=1 node qa/form-browser.cjs` 只读复验。

## 本地复算

在仓库根目录运行。需要 Python 3.9 以上、curl 和 Node。默认截止日为美东昨天。赛程未完赛、赛季不符、场次过少、重复比赛、统计不合法时停止。抓取仅写本地文件和缓存。

~~~sh
python3 -B qa/form/recent.py --output /tmp/ph-next.json
python3 -B qa/form/build.py --window /tmp/ph-next.json
~~~

以下写入用于重建赛季首期。已有赛季的正常周更通过 weekly.py 完成，保留原始 window.json。四个 JS 文件只更新生成标记下的内容。用 Git 差异确认改动，不要提交逐场缓存。

~~~sh
python3 -B qa/form/build.py --window /tmp/ph-next.json --apply
python3 -B qa/form/build.py --check
python3 -B qa/form/test_form.py
python3 -B qa/form/test_weekly.py
node qa/form/test-advance.cjs
node qa/roster-form.cjs
node qa/roster-review.cjs
node qa/player-looks.cjs
node qa/legend-skills.cjs
node qa/skill-scrimmage.cjs 16 > /tmp/ph-skills.jsonl
node qa/rating-duels.cjs > /tmp/ph-duels.jsonl
~~~

离线复查只需从 --check 开始。对比旧版时，两个对局脚本均可在最后加一个含 js 目录的旧版项目根路径，技能脚本须同时提供场次数。结果为每行一条 JSON。详见[平衡测试](../../BALANCE-2026-12-12.md)。
