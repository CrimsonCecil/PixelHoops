# PixelHoops 球员像素模型试稿

从游戏名单选 8 人，每人单独生成一张。此目录仅供美术评审。

![每格左为目前游戏模型，右为生图](comparison.webp)

![等高缩到 48 px 再比较轮廓](size-48.webp)

模型：Light AI · GPT Image 2.6 Sunburst，高质量，1K，3:4，透明 PNG。只输入球员名称和共同规格：单人全身、约 4.5 头身、硬边像素、背景干净。没有喂原游戏模型或照片，也没有指定脸、球衣、体型细节或用色。旧图来自选人渲染器（主线 e049d37），没有参与生成。

检查结果：8 张都是有实际透明通道的 768×1024 PNG，姓名及文件一一对应。网页和图板使用等高排版，不代表游戏内身高。48 px 下体型轮廓仍有差异，细线和衣纹更挤，部分角色的头比原模型更大。生成的球衣由模型选择，可能与当前球队不同。

- [交互预览](review.html)：下载目录后打开，可切换放大和 48 px 模式。
- [生成参数及逐人提示词](manifest.json)

| 球员 | 生图原文件 |
| --- | --- |
| 斯蒂芬·库里 | [PNG](images/curry-original.png) |
| 保罗·乔治 | [PNG](images/pgeorge-original.png) |
| 尼古拉·约基奇 | [PNG](images/jokic-original.png) |
| 维克托·文班亚马 | [PNG](images/wemby-original.png) |
| 泰勒·希罗 | [PNG](images/herro-original.png) |
| 沙奎尔·奥尼尔 | [PNG](images/shaq-original.png) |
| 迈克尔·乔丹 | [PNG](images/jordan-original.png) |
| 姚明 | [PNG](images/yao-original.png) |
