# 像素斗牛 · 最后一投

![按时间顺序选取的 18 帧](preview.png)

本分支保留一分钟版的剪辑、镜头和混音脚本。游戏运行时只播放导出的成片。

## 重录

在 PixelHoops 的 f070c8c 版本根目录执行。需要 Node.js 22、Playwright、Chromium 和带 libx264 的 FFmpeg。用 PH_CHROME 指定 Chrome 可执行文件，或使用 Playwright 安装的 Chromium。需要保留 4dc4868 原片及 review-assets/t3-intro-voice-sync 的 37270c0。另传入本项目测试结果里的 T6-3V3回放.webm 原文件，脚本只截取约 3.8 秒，全段不随本仓库发布。

```sh
studio=$(mktemp -d)
git archive origin/review-assets/courtside-opener-1212 | tar -xf - -C "$studio"
npm install --prefix "$studio" playwright@1.66.0
bash "$studio/render.sh" /path/to/T6-3V3回放.webm
```

在临时目录生成 opening.mp4、opening-cover.png 和 preview.png。音色和粒子含随机成分。可用 bash "$studio/sheet.sh" pair big shot 导出每段的十帧缩略图。

## 分镜

- order.json 按放映顺序记录 18 段帧数，共 1800 帧。游戏以 480×270 绘制，再按整数倍放大。
- engine.cjs 和 situations.js 使用项目 QA 场景、球员能力、比赛输入和结算。scene.js 设置街球人物、队服和赛场，关掉操作提示并精简远处角色。base.js 和 moves.js 控制拍摄机位与变速。若修改 t3-alley-palm.cjs 等测试的结构，需要复查场景提取。
- stock.sh 截取项目原有库里、詹姆斯入场、三对三录像和旧片最后三秒。cards.cjs 使用游戏球员展示界面绘制两组静态人物，背景速度线随节拍变化。
- 最后一攻的 handle 和 shot 使用相同输入和随机种子，在第 84 个模拟帧衔接。10 比 11，读秒从 2.5 开始，出手、终场、碰筐三次和进球由引擎结算。镜头速度随球的位置变化。
- mix.cjs 调用游戏音频总线离线合成音乐和音效，按比赛事件帧对齐。最后一攻留出终场声和篮筐回响。assemble.cjs 完成编码，生成分镜图。
