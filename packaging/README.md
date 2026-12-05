# packaging — 打包脚本与产物

这个文件夹里的脚本负责构建 **d todo** 的全部可安装产物，并把它们统一放到
`packaging/out/`。脚本会自动处理本机的环境问题（JDK 版本、沙箱缓存、
GitHub 下载不通等），不需要记一堆 export。

`packaging/out/` 已在 `.gitignore` 中：**仓库只提交脚本，不提交二进制产物**，
产物发布到 GitHub Releases。

```
packaging/
├── build-android.sh     # Android debug APK
├── build-mac-app.sh     # macOS .app（arm64，已 ad-hoc 签名）
├── build-mac-dmg.sh     # macOS DMG（内部会先调 build-mac-app.sh）
├── build-all.sh         # APK + DMG 一次构建
├── release.sh           # 把 out/ 里的产物发布到 GitHub Release
├── _common.sh           # 共用逻辑（JDK 探测、Electron 缓存/镜像、版本号）
└── out/                 # 产物（已加入 .gitignore）
    ├── android/app-debug.apk
    └── mac/
        ├── d todo.app
        └── d-todo-<version>-arm64.dmg
```

## 用法

```bash
bash packaging/build-android.sh    # 只打 APK
bash packaging/build-mac-app.sh    # 只打 .app
bash packaging/build-mac-dmg.sh    # .app + DMG
bash packaging/build-all.sh        # APK + DMG
```

构建时间大致：APK 3–6 分钟（首次下载 Gradle 依赖更久），Mac 5–8 分钟。

## 发布到 GitHub Release

```bash
bash packaging/build-all.sh

# 先演练，确认仓库、tag 和待上传文件
bash packaging/release.sh --tag v1.0.2 --dry-run

# 真正发布
bash packaging/release.sh --tag v1.0.2
```

`release.sh` 做的事情：

- **仓库**：`--repo owner/name` > 环境变量 `GITHUB_REPO` > `origin` 远程地址
- **认证**：优先用已登录的 `gh` CLI；没有 `gh` 时用 `GITHUB_TOKEN` / `GH_TOKEN`
  调用 REST API（需要 `contents: write`）
- **上传**：`app-debug.apk`、`d-todo-<version>-arm64.dmg`，外加自动生成的
  `SHA256SUMS.txt`；release 已存在时覆盖同名产物
- **说明文字**：默认读 `packaging/RELEASE_NOTES.md`，没有就自动生成一份带产物
  表格和安装说明的简短正文
- 其它参数：`--title`、`--notes-file`、`--asset`（追加文件）、`--draft`、
  `--prerelease`

tag 默认取 `v<package.json version>`；如果传入的 tag 和构建版本不一致，脚本会给出
提醒（产物文件名是构建时的版本号）。

## 环境要求与坑

**JDK 21（Android 必需）**
Capacitor 的模块固定了 `jvmToolchain(21)`，系统只有 17/24 时会报
`Cannot find a Java installation ... {languageVersion=21}`。脚本按以下顺序找
JDK 21：

1. 仓库内 `.tmp/jdk21/*/Contents/Home`
2. `JAVA_HOME`
3. `/opt/homebrew/opt/openjdk@21`
4. `/Library/Java/JavaVirtualMachines/*`

国内网络下 Adoptium 的 GitHub Release 常常下不动，可用清华镜像：

```bash
mkdir -p .tmp/jdk21
curl -L -o .tmp/jdk21/jdk21.tar.gz \
  https://mirrors.tuna.tsinghua.edu.cn/Adoptium/21/jdk/aarch64/mac/OpenJDK21U-jdk_aarch64_mac_hotspot_21.0.13.1_2.tar.gz
tar -xzf .tmp/jdk21/jdk21.tar.gz -C .tmp/jdk21
```

**Electron / electron-builder 下载**
electron-builder 默认从 GitHub Release 下载 Electron 和 `app-builder` 等二进制，
这里会被挡住；脚本改为：

- `--config.electronDist=node_modules/electron/dist`（用已安装的 Electron；若缺失会自动用 `ELECTRON_MIRROR` 补下载）
- `ELECTRON_BUILDER_CACHE` 指向仓库内 `.tmp/electron-builder-cache`
- `ELECTRON_BUILDER_BINARIES_MIRROR` / `ELECTRON_MIRROR` 指向 npmmirror

**Android SDK 自动探测**
若未设置 `ANDROID_HOME` 且不存在 `android/local.properties`，`build-android.sh` 会自动按
`ANDROID_SDK_ROOT` → `/opt/homebrew/share/android-commandlinetools` → `~/Library/Android/sdk` 顺序查找。

**沙箱 / 缓存**
`~/.gradle`、`~/.cache`、`~/Library/Caches` 在沙箱里不可写，所以
Gradle 缓存放 `.tmp/gradle-home`，Android SDK 用户目录放 `.tmp/android-home`。
清掉 `.tmp` 后首次构建会重新下载 Gradle 依赖（约 200 MB）。

**DMG 需要 hdiutil**
`hdiutil` 在 DSH 沙箱的普通模式下会被拒绝
（`hdiutil: create failed - Operation not permitted`）。在普通终端里直接运行即可；
在 DSH 里需要用放宽的文件权限运行 `build-mac-dmg.sh`。

## 产物说明

| 文件                                 | 说明                                     |
| ------------------------------------ | ---------------------------------------- |
| `out/android/app-debug.apk`          | debug 签名，覆盖安装即可，数据保留       |
| `out/mac/d todo.app`                 | 已 ad-hoc 签名，可直接拖进 /Applications |
| `out/mac/d-todo-<version>-arm64.dmg` | 内含 `.app` + Applications 快捷方式      |
| `SHA256SUMS.txt`（release 附件）     | 发布时自动生成，校验下载的安装包         |

Mac 包未做 Apple 公证（notarize 需要开发者账号），首次打开若被 Gatekeeper
拦下，右键 →「打开」即可。
