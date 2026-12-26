# 球员逐项复核

2026-12-26 覆盖 581 张卡。资料更新、外观、身材、语音、专属和可选性分别判定。新增 2 人，另修订原有 18 人的造型。多人盲认、不同设备听感、个人臂展与手脚尺寸的缺证项留在复核队列。

![新增两张卡的绑定效果](newcomers.png)

![静态改前改后，18 人调整与两人保留](changed.png)

## 核验方式

使用 Node 22、Python 3、Playwright 及 Chromium。按需设置 PH_PLAYWRIGHT、PH_CHROME 和 CHROME_PATH。OUT 是本地审核输出目录，LAB 是本地已核对照片及测量的工作目录。个人照片、原始比赛、听审材料及汇总看板留在本地。广州只读核验时给浏览器检查命令添加 PH_GUANGZHOU=1。

~~~sh
PH_SHOTS="$OUT" node qa/roster-picker-browser.cjs
node qa/audit-face.cjs "$OUT" "$LAB"
node qa/audit-voice.cjs "$OUT"
node qa/audit-skill-rules.cjs
node qa/audit-skill-curry-check.cjs
node qa/audit-skill-curry.cjs "$OUT/curry" 36 4
node qa/audit-skill.cjs "$OUT" 6 4
PH_REPORT=1 node qa/audit-skill.cjs "$OUT" 6
~~~

复测以实际名单为准。首轮专属样本使用 2d3db1c 旧引擎，此后校准了身高，并修正团队比赛中库里的专属蓄力未计入。不同版本结果分开存放。触发场次、主招、被动和分支不可相互替代。仅听过单句不能视为整包通过。

在同一目录放入独立身材和选人复核结果 body.json、selection.json。每项按球员键提供 status、note 和 evidence。选人证据要包括 team 和 ovr，身材证据包括 listedCm、listedKg。后续逐项复核在 followups.jsonl 中追加 key、at、area、note、evidence。执行以下命令生成 index.html、roster.csv、roster.json 和 queue.json。名单缺人、选人归队与引擎不一致或试听素材缺失均中止汇总。

~~~sh
node qa/audit-roster.cjs "$OUT"
~~~
