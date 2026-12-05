#!/usr/bin/env bash
# Publishes the build artifacts in packaging/out/ to a GitHub Release.
#
# Artifacts are build output, not source: they live in packaging/out/ which is
# gitignored. Build them first, then publish:
#
#   bash packaging/build-all.sh
#   bash packaging/release.sh                    # tag v<package.json version>
#   bash packaging/release.sh --tag v1.0.1       # explicit tag
#   bash packaging/release.sh --dry-run          # print the plan, upload nothing
#
# Target repository, in order of precedence:
#   --repo owner/name  >  $GITHUB_REPO  >  the `origin` remote
#
# Authentication, in order of precedence:
#   1. `gh` CLI, when installed and logged in (`gh auth login`)
#   2. $GITHUB_TOKEN (or $GH_TOKEN) with `contents: write`, uploaded via curl
#
# Options:
#   --tag <tag>            release tag (default: v<package.json version>)
#   --title <title>        release title (default: tag)
#   --notes-file <path>    release body (default: packaging/RELEASE_NOTES.md,
#                          else a generated summary)
#   --asset <path>         extra file to upload (repeatable)
#   --repo <owner/name>    target repository
#   --draft                create the release as a draft
#   --prerelease           mark the release as a pre-release
#   --dry-run              show what would be uploaded and exit
#   -h, --help             show this help
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

TAG="v$VERSION"
TITLE=""
NOTES_FILE=""
REPO="${GITHUB_REPO:-}"
DRAFT=0
PRERELEASE=0
DRY_RUN=0
EXTRA_ASSETS=()

usage() {
  sed -n '2,30p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
}

while [ $# -gt 0 ]; do
  case "$1" in
    --tag)
      TAG="${2:?--tag needs a value}"
      shift 2
      ;;
    --title)
      TITLE="${2:?--title needs a value}"
      shift 2
      ;;
    --notes-file)
      NOTES_FILE="${2:?--notes-file needs a value}"
      shift 2
      ;;
    --asset)
      EXTRA_ASSETS+=("${2:?--asset needs a value}")
      shift 2
      ;;
    --repo)
      REPO="${2:?--repo needs a value}"
      shift 2
      ;;
    --draft)
      DRAFT=1
      shift
      ;;
    --prerelease)
      PRERELEASE=1
      shift
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h | --help)
      usage
      ;;
    *)
      die "未知参数: $1（用 --help 查看用法）"
      ;;
  esac
done

[ -n "$TITLE" ] || TITLE="$TAG"

if [ "$TAG" != "v$VERSION" ]; then
  # macOS ships bash 3.2, which mis-parses `$TAG` when a multibyte character
  # follows it; always brace variables in front of CJK text.
  warn "tag 是 ${TAG}，但 packaging/out/ 里的产物是按 v${VERSION} 构建的（见 package.json version）。"
fi

# --- target repository ------------------------------------------------------
# Accepts https://github.com/owner/name(.git), git@github.com:owner/name(.git)
# and a bare owner/name, so `--repo` works either way.
resolve_repo() {
  local raw="$1"
  raw="${raw%.git}"
  case "$raw" in
    *github.com:*/*) raw="${raw#*github.com:}" ;;
    *github.com/*/*) raw="${raw#*github.com/}" ;;
  esac
  printf '%s\n' "$raw"
}

if [ -z "$REPO" ]; then
  if origin_url="$(git -C "$REPO_ROOT" remote get-url origin 2>/dev/null)"; then
    REPO="$(resolve_repo "$origin_url")"
  fi
fi

if [ -z "$REPO" ]; then
  die "不知道该发布到哪个仓库。用 --repo owner/name 或设置 GITHUB_REPO，或先 git remote add origin <url>。"
fi
REPO="$(resolve_repo "$REPO")"

case "$REPO" in
  */*) ;;
  *) die "仓库格式应为 owner/name，收到: $REPO" ;;
esac

# --- artifacts --------------------------------------------------------------
APK_PATH="$OUT_DIR/android/app-debug.apk"
DMG_PATH="$OUT_DIR/mac/d-todo-$VERSION-arm64.dmg"

ASSETS=()
for candidate in "$APK_PATH" "$DMG_PATH"; do
  if [ -f "$candidate" ]; then
    ASSETS+=("$candidate")
  else
    warn "跳过缺失的产物: $candidate"
  fi
done

# bash 3.2 (macOS default) errors on "${arr[@]}" for an empty array under
# `set -u`, hence the ${arr[@]+...} guard.
for extra in ${EXTRA_ASSETS[@]+"${EXTRA_ASSETS[@]}"}; do
  [ -n "$extra" ] || continue
  if [ -f "$extra" ]; then
    ASSETS+=("$extra")
  else
    die "指定的 --asset 不存在: $extra"
  fi
done

if [ ${#ASSETS[@]} -eq 0 ]; then
  die "packaging/out/ 里没有可发布的产物。先运行: bash packaging/build-all.sh"
fi

# GitHub rejects release assets larger than 2 GiB.
for asset in "${ASSETS[@]}"; do
  size="$(stat -f%z "$asset" 2>/dev/null || stat -c%s "$asset")"
  if [ "$size" -ge 2147483648 ]; then
    die "产物超过 GitHub 单文件 2 GiB 限制: $asset"
  fi
done

# --- release notes ----------------------------------------------------------
if [ -n "$NOTES_FILE" ]; then
  [ -f "$NOTES_FILE" ] || die "指定的 --notes-file 不存在: $NOTES_FILE"
elif [ -f "$SCRIPT_DIR/RELEASE_NOTES.md" ]; then
  NOTES_FILE="$SCRIPT_DIR/RELEASE_NOTES.md"
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

if [ -n "$NOTES_FILE" ]; then
  cp "$NOTES_FILE" "$TMP_DIR/notes.md"
  NOTES_SOURCE="${NOTES_FILE#"$REPO_ROOT"/}"
else
  {
    printf '# %s\n\n' "$TAG"
    printf '构建产物随 release 附带，源码不含二进制文件。\n\n'
    printf '| 平台 | 文件 |\n| --- | --- |\n'
    [ -f "$APK_PATH" ] && printf '| Android | `%s` |\n' "$(basename "$APK_PATH")"
    [ -f "$DMG_PATH" ] && printf '| macOS (Apple Silicon) | `%s` |\n' "$(basename "$DMG_PATH")"
    for extra in ${EXTRA_ASSETS[@]+"${EXTRA_ASSETS[@]}"}; do
      printf '| 附件 | `%s` |\n' "$(basename "$extra")"
    done
    printf '\n'
    [ -f "$DMG_PATH" ] && printf -- '- macOS 包为 ad-hoc 签名、未公证，首次打开若被拦下请右键 →「打开」。\n'
    [ -f "$APK_PATH" ] && printf -- '- Android 包为 debug 签名，可直接覆盖安装并保留数据。\n'
  } >"$TMP_DIR/notes.md"
  NOTES_SOURCE="自动生成"
fi

# Checksums make the release verifiable without trusting the upload.
for asset in "${ASSETS[@]}"; do
  (
    cd "$(dirname "$asset")" || exit 1
    shasum -a 256 "$(basename "$asset")"
  ) >>"$TMP_DIR/SHA256SUMS.txt"
done
ASSETS+=("$TMP_DIR/SHA256SUMS.txt")

# --- plan -------------------------------------------------------------------
info "仓库:   github.com/$REPO"
info "Tag:    $TAG"
info "标题:   $TITLE"
info "说明:   $NOTES_SOURCE"
info "产物:"
for asset in "${ASSETS[@]}"; do
  printf '        %s (%s)\n' "$(basename "$asset")" "$(du -h "$asset" | cut -f1)"
done

if [ "$DRY_RUN" = "1" ]; then
  printf '\n\033[1;33m[dry-run]\033[0m 未上传任何内容。\n'
  exit 0
fi

# --- publish ----------------------------------------------------------------
RELEASE_FLAGS=()
[ "$DRAFT" = "1" ] && RELEASE_FLAGS+=(--draft)
[ "$PRERELEASE" = "1" ] && RELEASE_FLAGS+=(--prerelease)

gh_auth_ok() {
  command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1
}

if gh_auth_ok; then
  info "使用 gh CLI 发布"
  if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
    info "Release $TAG 已存在，直接补传产物"
  else
    gh release create "$TAG" \
      --repo "$REPO" \
      --title "$TITLE" \
      --notes-file "$TMP_DIR/notes.md" \
      ${RELEASE_FLAGS[@]+"${RELEASE_FLAGS[@]}"}
  fi
  gh release upload "$TAG" "${ASSETS[@]}" --repo "$REPO" --clobber
else
  TOKEN="${GITHUB_TOKEN:-${GH_TOKEN:-}}"
  if [ -z "$TOKEN" ]; then
    die "既没有可用的 gh CLI，也没有 GITHUB_TOKEN。先 gh auth login，或 export GITHUB_TOKEN=<token>（需要 contents: write 权限）。"
  fi

  info "使用 GitHub REST API 发布（curl）"
  api="https://api.github.com"
  uploads="https://uploads.github.com"
  auth_header="Authorization: Bearer $TOKEN"

  # GitHub API errors must not be swallowed: the body is the message.
  api_delete() {
    curl -fsS -X DELETE -H "$auth_header" -H 'Accept: application/vnd.github+json' \
      "$api/repos/$REPO/releases/assets/$1" >/dev/null
  }

  # GitHub's /releases/tags/<tag> returns 404 for draft releases, so check the
  # full releases list when looking for an existing draft release.
  http_code="$(curl -sS -o "$TMP_DIR/release.json" -w '%{http_code}' \
    -H "$auth_header" -H 'Accept: application/vnd.github+json' \
    "$api/repos/$REPO/releases/tags/$TAG")"

  if [ "$http_code" = "404" ] && [ "$DRAFT" = "1" ]; then
    list_code="$(curl -sS -o "$TMP_DIR/releases.json" -w '%{http_code}' \
      -H "$auth_header" -H 'Accept: application/vnd.github+json' \
      "$api/repos/$REPO/releases?per_page=100")"
    if [ "$list_code" = "200" ]; then
      found_draft="$(node -e '
        const fs = require("fs");
        const [listPath, tag, outPath] = process.argv.slice(1);
        const list = JSON.parse(fs.readFileSync(listPath, "utf8"));
        const match = list.find((r) => r.tag_name === tag && r.draft);
        if (match) {
          fs.writeFileSync(outPath, JSON.stringify(match));
          process.stdout.write("1");
        }
      ' "$TMP_DIR/releases.json" "$TAG" "$TMP_DIR/release.json")"
      if [ "$found_draft" = "1" ]; then
        http_code="200"
      fi
    fi
  fi

  case "$http_code" in
    200)
      info "Release $TAG 已存在，直接补传产物"
      ;;
    404)
      node -e '
        const fs = require("fs");
        const [tag, title, notesPath, draft, prerelease, outPath] = process.argv.slice(1);
        const body = fs.readFileSync(notesPath, "utf8");
        fs.writeFileSync(
          outPath,
          JSON.stringify({
            tag_name: tag,
            name: title,
            body,
            draft: draft === "1",
            prerelease: prerelease === "1",
          }),
        );
      ' "$TAG" "$TITLE" "$TMP_DIR/notes.md" "$DRAFT" "$PRERELEASE" "$TMP_DIR/payload.json"

      created_code="$(curl -sS -o "$TMP_DIR/release.json" -w '%{http_code}' \
        -X POST \
        -H "$auth_header" -H 'Accept: application/vnd.github+json' \
        -H 'Content-Type: application/json' \
        --data-binary @"$TMP_DIR/payload.json" \
        "$api/repos/$REPO/releases")"
      if [ "$created_code" != "201" ]; then
        die "创建 release 失败 (HTTP $created_code): $(cat "$TMP_DIR/release.json")"
      fi
      ;;
    *)
      die "查询 release 失败 (HTTP $http_code): $(cat "$TMP_DIR/release.json")"
      ;;
  esac

  release_id="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).id' "$TMP_DIR/release.json")"

  for asset in "${ASSETS[@]}"; do
    name="$(basename "$asset")"
    encoded_name="$(node -p 'encodeURIComponent(process.argv[1])' "$name")"
    # --clobber semantics: replace a same-named asset from an earlier run.
    existing_id="$(node -e '
      const fs = require("fs");
      const [relPath, targetName] = process.argv.slice(1);
      const r = JSON.parse(fs.readFileSync(relPath, "utf8"));
      const hit = (r.assets || []).find((a) => a.name === targetName);
      if (hit) process.stdout.write(String(hit.id));
    ' "$TMP_DIR/release.json" "$name")"
    if [ -n "$existing_id" ]; then
      info "替换已有产物 $name"
      api_delete "$existing_id" || die "删除旧产物失败: $name"
    fi
    info "上传 $name"
    upload_code="$(curl -sS -o "$TMP_DIR/upload.json" -w '%{http_code}' \
      -X POST \
      -H "$auth_header" -H 'Accept: application/vnd.github+json' \
      -H 'Content-Type: application/octet-stream' \
      --data-binary @"$asset" \
      "$uploads/repos/$REPO/releases/$release_id/assets?name=$encoded_name")"
    if [ "$upload_code" != "201" ]; then
      die "上传 $name 失败 (HTTP $upload_code): $(cat "$TMP_DIR/upload.json")"
    fi
  done
fi

printf '\n\033[1;32m已发布:\033[0m https://github.com/%s/releases/tag/%s\n' "$REPO" "$TAG"
