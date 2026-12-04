# d todo

一个专注个人工作流的待办 / 计划应用。基于
[Super Productivity](https://github.com/super-productivity/super-productivity) 的
个人 fork，保留其离线优先、隐私优先的核心理念，并做了本地化改造。

- **当前版本**：v1.0.0
- **应用名**：d todo
- **应用 ID**：`com.dexter.todo`
- **支持平台**：macOS（Electron 桌面端）、Android（Capacitor）
- **同步**：仅 Dropbox
- **已移除**：内建时间追踪、macOS 菜单栏图标、iOS、Windows / Linux 打包、Docker、Web/PWA 部署、E2E 与发布流水线、插件系统、社区插件、MCP/助手接入

## 下载

安装包发布在 GitHub Releases，仓库里不存二进制产物：

- **macOS**：`d-todo-<version>-arm64.dmg`，Apple Silicon，ad-hoc 签名、未公证（首次打开需右键 →「打开」）
- **Android**：`app-fdroid-debug.apk`，debug 签名，可直接覆盖安装并保留数据

[→ 前往最新版本](../../releases/latest)

## 页面演示

以下截图使用假数据（3 个项目、8 条任务，均不含时间估计），由真实应用生成。

**macOS**

![macOS 今天](demo/mac-today.png)
![macOS 项目](demo/mac-project.png)
![macOS 设置](demo/mac-settings.png)

**Android**

<p>
  <img src="demo/android-today.png" width="260" alt="Android 今天" />
  <img src="demo/android-project.png" width="260" alt="Android 项目" />
  <img src="demo/android-settings.png" width="260" alt="Android 设置" />
</p>

完整演示页：[demo/index.html](demo/index.html)

## 环境要求

- Node.js 22+（仓库当前使用 22.23.3）
- npm 11+
- macOS 构建需要 Xcode Command Line Tools
- Android 构建需要 JDK 21+、Android SDK，并设置 `ANDROID_HOME`

  ```bash
  # 如果默认 java 不是 21+（例如 Homebrew 安装了 openjdk）
  export JAVA_HOME=/opt/homebrew/opt/openjdk
  export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
  ```

```bash
npm install
```

`postinstall` 会执行 `patch-package`，`prepare` 会构建 `packages/` 下的共享包。

## 本地开发

```bash
# 一键启动 mac 桌面端开发（自动复用/启动 :4200 前端）
./run.command

# 或者分开执行
npm run startFrontend    # Angular 开发服务器 http://localhost:4200
npm start                # 编译 Electron 主进程并启动桌面端
```

`run.command` 支持 `SP_USER_DATA_DIR` 与 `SP_REMOTE_DEBUGGING_PORT` 两个可选环境变量。

## 构建

统一用 `packaging/` 下的脚本，产物集中落到 `packaging/out/`（已 gitignore）。
脚本会自动处理本机的 JDK 21、Electron 缓存与下载镜像问题：

```bash
bash packaging/build-all.sh      # APK + DMG 一次构建
bash packaging/build-android.sh  # 只打 Android APK
bash packaging/build-mac-dmg.sh  # macOS .app + DMG
bash packaging/build-mac-app.sh  # 只打 macOS .app
```

| 平台    | 产物                                           |
| ------- | ---------------------------------------------- |
| macOS   | `packaging/out/mac/d-todo-<version>-arm64.dmg` |
| Android | `packaging/out/android/app-fdroid-debug.apk`   |

也可以直接用 npm 脚本（产物在 `.tmp/app-builds/` 与 `android/app/build/outputs/`）：

```bash
npm run dist             # mac dmg（先跑 lint + 测试）
npm run dist:only        # 仅重新打包（复用已有构建产物）
npm run dist:android     # Android 调试 APK
npm run dist:android:prod
```

安装到已连接设备：`npm run install:android:prod`。

## 发布

构建产物不提交到仓库，发布时上传到 GitHub Release：

```bash
bash packaging/build-all.sh
bash packaging/release.sh --tag v1.0.0
```

`release.sh` 用 `gh` CLI（没有 `gh` 时退化为 `GITHUB_TOKEN` + curl）创建 release
并上传 APK 与 DMG，支持 `--dry-run` 预演。详见
[packaging/README.md](packaging/README.md)。

## 项目结构

```
src/                    Angular 应用（界面、状态、业务逻辑）
electron/               Electron 主进程与 preload
android/                Capacitor Android 工程
packages/
  shared-schema/        共享 schema 与迁移
  sync-core/            同步原语、冲突、时钟、加密
  sync-providers/       Dropbox 及底层同步能力
  plugin-api/           插件类型定义（内置插件已移除）
tools/                  构建与校验脚本
build/                  mac 图标、签名 entitlements 等打包资源
packaging/              打包脚本与产物目录（out/ 不入库）
demo/                   README 用的界面截图与演示页
run.command             macOS 一键开发启动脚本
```

## 说明

- 数据默认保存在本机。除用户主动开启的 Dropbox 同步外，不上传任何数据。
- 已移除内建时间追踪：没有任务计时、预估时间、今日工作时长和 macOS 菜单栏图标；
  旧数据中的时间字段会保留，但不再写入新的时间。
- 同步只支持 Dropbox，其他同步源（WebDAV/Nextcloud/OneDrive/SuperSync）不再加载，后续考虑增加百度网盘或者坚果云的实现。
- 插件系统、社区插件和本地 MCP 已移除；内置插件不再随应用打包。
- 上游的自动化发布流水线、Docker、自建同步服务端已移除；本 fork 用
  `packaging/release.sh` 手动发布到 GitHub Release。
- 版本号统一为 `v1.0.0`（`package.json`、Android `versionName`、Electron 打包版本）。
- ~~可能算ai slop, 毕竟好多我不需要的功能的代码没解耦出来改掉, 不过能跑就行:)~~

## 许可

本项目是 Super Productivity 的个人 fork，主体代码沿用其 **MIT 许可**：

- 原始代码版权归原作者 Johannes Millan（2018）所有，此声明按 MIT 要求保留
- 本 fork 的修改与新增部分，版权归本项目维护者（2026）
- 整体以 MIT 许可分发；第三方素材（图标字体、照片、声音文件等）的许可与署名见
  [NOTICE](NOTICE)

详见 [LICENSE](LICENSE)。
