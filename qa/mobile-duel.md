# Pixel Hoops 手机单挑版

分支 `codex/mobile-1v1` 从主线 `cbc7a27` 分出。首页只提供在线匹配、人机对战和好友房间。保留原来的半场引擎、球员名单、球场和键盘手柄操作。手机默认关闭入场动画及两侧的大幅属性卡，可在设置中打开。

## 在 Mac 上试玩

双击同目录的 `mobile-duel.command`，或在仓库根目录执行下列命令。运行环境需要 Node.js 22.13 或更高版本。

```sh
npm ci --prefix tencent
HOST=0.0.0.0 PORT=8191 STATIC_DIR="$PWD" DB_FILE=:memory: node tencent/server.mjs
```

手机和电脑加入同一个允许设备互访的 Wi-Fi，打开脚本打印的地址。两位玩家使用同一台服务器。房间和对局随服务停止而结束，关闭终端或按 Control + C 可结束前台运行的服务。电脑休眠或网络地址变化后需重新打开当前地址。

## 试一场

- 人机对战可切换难度，点选我方或对手后从名单换人。默认使用库里，对手随机。
- 在线匹配固定 11 分、24 秒进攻。两位玩家分别完成选人，点开始匹配后自动开赛。等待时可取消。
- 好友房间由房主选人后创建。好友通过邀请链接或 5 位房间码选人加入，房主点击开始比赛。好友房不会进入匹配队列。
- 左摇杆移动，推至外圈加速。长按投篮，在绿区松手。向篮下突破时点终结。防守时原位置切换为盖帽、抢断和贴防。
- 电脑键盘用 WASD 移动、左 Shift 加速、J 投篮、K 终结、L 运球、U 背打、Esc 打开设置。

## 联机与验证

网页使用同源 API。部署独立试玩站时，前端和本分支的 `tencent` 后端需要一起部署，并将房间 WebSocket 请求转发给同一个 Node 进程。匹配队列只在该进程内存中保存。单独上传静态网页无法匹配或建房。公网使用独立的 HTTPS 入口和独立数据目录，避免混入正式游戏的房间和配置。

浏览器测试使用 Playwright 和 Chromium，支持环境变量 `PH_PLAYWRIGHT` 和 `CHROME_PATH`。测试启动临时本机服务。

```sh
node qa/mobile-duel-browser.cjs
node qa/rooms.cjs
node qa/room-snapshots.cjs
npm test --prefix tencent
```
