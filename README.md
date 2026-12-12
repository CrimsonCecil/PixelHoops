# 像素斗牛 · 从天台单挑到主场决胜

![十座球场](courts.png)

![18 帧实机分镜](preview.png)

![五对五双机位](full.png)

## 重录

在游戏仓库 267d92a 或对应合并版本的根目录运行。需 Node.js 22、Playwright 和支持 libx264 的 FFmpeg。PH_CHROME 可指定本机 Chrome。片尾标志取自已有提交 4dc4868。浅克隆需有该提交。

```sh
studio=$(mktemp -d)
git archive origin/review-assets/courtside-opener-1212 | tar -xf - -C "$studio"
npm install --prefix "$studio" playwright@1.66.0
bash "$studio/render.sh"
node "$studio/full.cjs"
```

输出在临时目录内，包括 opening.mp4、opening-cover.png、preview.png、courts.png 和 full.png。声音和粒子有随机噪声。分镜素材、逐帧画布和音轨不进入网站包。检查回合可执行 bash "$studio/sheet.sh" pair big shot。

## 回合与剪辑

- 从天台推进至持球特写，转身摆脱后接底线反篮。夜场依次是追防封盖、欧洲步错开起跳时机、大个子正面接触后双手扣篮。旧分镜代号 lob、pair、mill 保留，三段动作均从自己持球开始。
- 主场第一攻从 8 比 9 到 10 比 9。分成 impact、slam、big 三镜，连续模拟帧 0–52、53–108、109–164，突破起跳、分球、再击地给空切队友，迎着补防单手扣进。第二攻从 10 比 11 到 13 比 11。最后 2.5 秒为真实的进攻时限，handle、shot 两镜从同一初始状态分别推进至第 86 帧和第 87–373 帧。弧顶接球后迎着扑防出手，球触筐两次。比分来自游戏判定，scene.js 对每次终结核对比分。
- 输入与场上站位在 situations.js。scene.js 在录制时给自创街球队员更换球衣和外观，保留游戏的碰撞、身高、动作及投篮判定。cinema 模式使用三对三场边字样。cards.cjs 沿用游戏中的静态球员展示，转场遮罩取前后镜头的边界帧。five.cjs 用五对五跳球、分站两侧的十人和两队剪影收尾。
- 单帧为 480×270，成片使用最近邻放大到 960×540。order.json 记录放映顺序。tempo.js 控制切点、变速、镜头和音乐拍长。全片 1095 帧、30 fps，每拍从 24 帧缩短到 10 帧。music.js 负责主题动机与鼓组，mix.cjs 从游戏音频总线导出事件音效并跟随变速，assemble.cjs 编码与抽取预览图。
