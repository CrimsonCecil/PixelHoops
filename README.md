# 实机开场重录

![上为旧片，下为实机重剪](preview.png)

本分支保留 13 秒开场的机位、帧表、音效和编码脚本。游戏分支只需要成片和封面。

在 PixelHoops 仓库 d32ba8d 的根目录执行下面的命令。需要 Node.js 22、Playwright、Chromium、带 libx264 的 FFmpeg 和旧片提交 4dc4868。可用环境变量 PH_CHROME 指定本机 Chrome。

```sh
studio=$(mktemp -d)
git archive origin/review-assets/courtside-opener-1212 | tar -xf - -C "$studio"
npm install --prefix "$studio" playwright@1.66.0
bash "$studio/render.sh"
```

未安装浏览器时可使用 Playwright 自带的安装命令。输出 opening.mp4、opening-cover.png 和 sample.jpg 都在临时目录。游戏音色合成含随机噪声，重复录制的音轨会有细微差异。

- film.cjs 读取三个实机测试的落位和操作，关闭界面提示，使用队服配色和街球角色。空接通过提取 t3-alley-palm.cjs 的准备与逐步输入函数复现。若调整该测试的源码结构，需复核这段提取。
- angles.js 使用各回合的游戏帧号控制镜头。输出每秒 30 帧。天台 120 帧、空接 90 帧、夜场 90 帧。
- mix.cjs 调用 PH.audio.mixRender 渲染游戏音乐和每个声音事件。
- encode.sh 将游戏画面放大两倍，用旧片最后 3 秒作为片尾并合成音轨。
