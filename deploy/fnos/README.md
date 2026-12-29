# 飞牛 fnOS 应用包（轻签 / nas-notes）

把 `docker-compose.yml` 那套自建部署，打成飞牛应用中心可直接安装的 `.fpk` 包。

## 目录

```
deploy/fnos/
├── build-fpk.sh            # 组装 + 打包（在 Linux / 飞牛设备上跑）
└── package/                # 提交进 git 的包骨架（不含源码副本）
    ├── manifest            # 应用身份：appname / version / 端口 / 维护者
    ├── ICON.PNG            # 64×64
    ├── ICON_256.PNG        # 256×256
    ├── LICENSE             # 安装时展示的用户协议与隐私说明
    ├── app/
    │   ├── ui/config       # 桌面入口（type=url，浏览器新标签打开，端口 18080）
    │   ├── ui/images/      # 入口图标 icon_64.png / icon_256.png
    │   └── docker/         # compose + Dockerfile，构建时在此注入源码
    ├── cmd/                # 生命周期脚本（启停交给应用中心，main 只做 status）
    ├── config/
    │   ├── privilege
    │   └── resource        # 声明 docker-project（path=docker）
    └── wizard/             # install / uninstall 向导
```

源码（`server.py`、`static/`）不重复入库：`build-fpk.sh` 在打包时把它们复制到
`app/docker/src/`，保证包内容与仓库版本一致。

## 构建

需要飞牛官方 `fnpack`（本机没有 WSL，构建请在飞牛设备或任一 Linux 上执行）：

```bash
curl -fsSL -o /tmp/fnpack https://static2.fnnas.com/fnpack/fnpack-1.3.3-linux-amd64
chmod +x /tmp/fnpack && sudo mv /tmp/fnpack /usr/local/bin/fnpack

# 仓库同步到设备后，在仓库根目录执行
bash deploy/fnos/build-fpk.sh
# 产物：dist/nas-notes-fnos-<version>.fpk
```

脚本会依次：注入镜像标签 → 复制源码 → 清理无关文件 → 校验必填文件与 JSON/shell 语法
→ 内网地址守门 → `fnpack build` → 输出大小与 sha256。

## 安装 / 升级 / 卸载

- 安装：飞牛「应用中心 → 手动安装」上传 `.fpk`，按向导确认后等待容器构建完成。
- 桌面入口：应用中心卡片点开即为轻签；默认地址 `http://<NAS 地址>:18080`。
- 数据：`/var/apps/nasnotes/var`（compose 里挂到容器 `/data`），升级保留，卸载清除。
- 状态：`cmd/main status` 用 `docker inspect nasnotes` 判断，卡片上的运行状态据此显示。

## 与现有 compose 部署的关系

两者互不冲突，可并存：现部署是 `127.0.0.1:28080` + caddy `28443`，应用包是
`0.0.0.0:18080`，容器名分别为 `nas-notes` 与 `nasnotes`。

迁移已有笔记：停掉旧 compose，把 `~/nas-notes/data/notes.db*` 复制到
`/vol<x>/@appdata/nasnotes/var/`（`var` 即应用数据目录，注意属主 root），再启动应用。

## 端口与 HTTPS

- 端口固定 18080（`manifest.service_port` + 入口 `port` + compose 映射三处一致）。
  被占用时安装阶段会直接失败，需先释放端口。
- 入口用 `type=url`（浏览器新标签打开），不用 `iframe`：fnOS 桌面本身走 HTTPS（443），
  内嵌 `http://<NAS>:18080` 会被浏览器按混合内容拦截。设备上现装的第三方 Docker 应用
  （如 FlatNas）同样是 `type=url` + `protocol=http` + `port`。
- 直接走 http 时浏览器不提供 `crypto.subtle`，前端由 `static/cryptofb.js` 纯 JS 补齐
  PBKDF2 + AES-GCM（密文格式与原生一致），功能完整但首次解锁稍慢；`Service Worker`
  与「安装到桌面」在非安全上下文不可用。
- 想彻底解决（HTTPS + PWA + 无端口冲突），后续版本可改为飞牛的统一网关模型：
  `app/ui/config` 用 `gatewayPrefix=/app/nasnotes` + `gatewaySocket=app.sock`，
  容器把 Socket 建在 `${TRIM_APPDEST}` 下，由系统域名反代并复用桌面登录态。
  这需要 server.py 支持 Unix Socket 与 `/app/nasnotes` 前缀，属独立改造，未包含在 v1 包里。

## 打包工具与签名

- `fnpack` 1.3.3 实测签名能力（`fnpack cert --help` / `fnpack build --help`）：
  - `fnpack cert status` —— 查看证书状态（未配置时显示 `Key: missing / Cert: missing`）；
  - `fnpack cert import -key ./developer.key -crt ./developer.crt` —— 导入开发者平台签发的证书；
  - `fnpack build --key ./developer.key --cert ./developer.crt` —— 打包时直接指定签名（不带参则用已导入证书）；
  - `fnpack build --nosign` —— 跳过签名，**仅本地调试**，提审包不可用。
- 自行 `openssl` 生成的证书会被判 `Invalid certificate`；正式签名证书必须在
  飞牛开发者平台（developer.fnnas.com）注册开发者后申请。
- 本仓库当前 `dist/*.fpk` 用 `fnpack` 1.2.x 打包（不校验证书），供本地安装测试与自用分发；
  提审前用 1.3.3 + 正式证书重打：
  `FNPACK=/tmp/fnpack133 FNPACK_KEY=~/fnos-cert/developer.key FNPACK_CERT=~/fnos-cert/developer.crt bash deploy/fnos/build-fpk.sh`
- 私钥不入库：证书与私钥只放在打包机本地（如 `~/fnos-cert/`）。

## 上架提交流程（2025-12 实测通道）

开发者后台自助上线尚未开放，官方文档（quick-started/publish-application）给的是人工通道：

1. **注册开发者**：developer.fnnas.com 首页「注册成为开发者」。
2. **申请证书**：开发者平台签发 `developer.key` / `developer.crt`（仅下载一次，妥善备份）。
3. **重打签名包**：按上节命令用 1.3.3 重新 `build`，产物即提审交付物（`.fpk`，勿手工改包）。
4. **提交审核**：fnos 官网右上角「关注飞牛」→ 加入粉丝微信群 → 联系社区主理人进
   「应用中心开发者先锋交流群」→ 按工作人员指引提交：应用信息（名称/简介/分类/图标/截图）
   + `.fpk` + 测试材料。截图必须是真实界面（见 `dist/store-submission/`）。
5. `os_min_version` / `os_max_version` 按**实测过的 fnOS 版本**填写，不要声明超出真实支持范围。

提审材料组装目录：`dist/store-submission/`（fpk + 图标 + shots 截图 + 提交说明.md + SHA256SUMS.txt），
打包为 `dist/nas-notes-fnos-store-v<version>.zip` 交付群内/后台。
截图可由 `node tools/shoot_store.js <干净实例地址> dist/store-submission/shots` 重新生成。
