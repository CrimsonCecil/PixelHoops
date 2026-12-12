# 像素斗牛 · 从天台到主场

![光影调整](lighting.png)

![18 帧分镜](preview.png)

在游戏仓库 45de89d 版本根目录执行以下命令。需要 Node.js 22、Playwright 及带 libx264 的 FFmpeg。可设置 PH_CHROME 指定本机 Chrome，或安装 Playwright Chromium。原片尾来自已有提交 4dc4868，场景前后对照使用 755eff8。无须下载或传入录像文件。

```sh
studio=$(mktemp -d)
git archive origin/review-assets/courtside-opener-1212 | tar -xf - -C "$studio"
npm install --prefix "$studio" playwright@1.66.0
bash "$studio/render.sh"
```

输出在临时目录，包含 opening.mp4、opening-cover.png、preview.png 和 lighting.png。声音和粒子使用游戏现有随机噪声，二次录制可能存在细微差别。可执行 bash "$studio/sheet.sh" pair big shot 导出单回合十帧抽样。

## 画面

- engine.cjs 和 situations.js 调用游戏场景、球权结算、动作与测试输入。若游戏的 QA 场景源码结构变动，尤其是 t3-alley-palm.cjs，需要同步检查读取逻辑。scene.js 设定街球人物、场景、球衣配色和记分框，隐藏无关提示。蓝色 08 号贯穿转身、被封盖、回敬空接和最后一攻。
- base.js 和 moves.js 记录相机路径。tempo.js 重排拍摄时间，在最后一攻的第 84 个模拟帧衔接两段相同输入。终场声、碰筐三次、进球及比分均来自游戏结算。
- cards.cjs 使用游戏里已有的球员展示立绘制作三组对阵卡。人物保持静态。两侧斜切遮罩分别使用上一镜尾帧与下一镜首帧。升入主场后保持同一个球场。
- 比赛原生画布为 480×270，成片以最近邻放大到 960×540。compare.cjs 在同一帧同一视点分别加载旧版和新版的球场渲染器。

## 声音与节奏

- order.json 按放映顺序记录 17 段、1095 帧、每秒 30 帧。tempo.js 用每拍帧数同时驱动切点与音乐。每拍从 24 帧缩至 10 帧。music.js 用同一个 D 小调动机逐层加入低音、鼓、琶音和铜管音色，在最后几次碰筐停下鼓点。
- mix.cjs 从游戏音频总线导出事件音效，按各回合发生的模拟帧对齐变速后的画面。assemble.cjs 负责限幅、音视频编码和预览图。
