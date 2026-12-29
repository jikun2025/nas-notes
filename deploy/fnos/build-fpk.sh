#!/usr/bin/env bash
# 轻签 · 飞牛 fnOS 应用包（.fpk）构建脚本
#
# 用法（必须在 Linux 上执行，推荐直接在飞牛设备上跑）：
#   bash deploy/fnos/build-fpk.sh
#
# 依赖：fnpack（飞牛官方打包工具）
#   curl -fsSL -o /tmp/fnpack https://static2.fnnas.com/fnpack/fnpack-1.3.3-linux-amd64
#   chmod +x /tmp/fnpack && sudo mv /tmp/fnpack /usr/local/bin/fnpack
#
# 可选环境变量：
#   FNPACK=/path/to/fnpack   指定 fnpack 路径
#   FNPACK_KEY=...           开发者私钥（fnpack 1.3.x 签名用；不配则用已导入的证书）
#   FNPACK_CERT=...          开发者证书（同上）
#   FNPACK_NOSIGN=1          跳过签名（仅本地调试，fnpack 1.3.x）
#   DIST_DIR=...             产物输出目录（默认 <repo>/dist）
#   BUILD_DIR=...            中间目录（默认 <repo>/.tmp/fnos-build）

set -euo pipefail

APPNAME=nasnotes
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
PKG="$HERE/package"
DIST="${DIST_DIR:-$ROOT/dist}"
BUILD_ROOT="${BUILD_DIR:-$ROOT/.tmp/fnos-build}"
FNPACK="${FNPACK:-fnpack}"

die() { echo "[fnos] 失败：$*" >&2; exit 1; }

[ -f "$ROOT/server.py" ] || die "找不到 $ROOT/server.py"
[ -d "$ROOT/static" ] || die "找不到 $ROOT/static"
command -v "$FNPACK" >/dev/null 2>&1 || die "找不到 fnpack，请先安装（见脚本头部说明）"

VERSION="$(awk -F'=' '/^version/{gsub(/[ \t]/,"",$2);print $2}' "$PKG/manifest")"
[ -n "$VERSION" ] || die "manifest 中读取不到 version"

echo "[fnos] 版本 $VERSION，组装目录 $BUILD_ROOT"
rm -rf "$BUILD_ROOT"
mkdir -p "$BUILD_ROOT" "$DIST"

WORK="$BUILD_ROOT/$APPNAME"
cp -a "$PKG" "$WORK"

# 1) 注入镜像标签：升级时必须换标签，否则 compose 会复用旧镜像层
sed -i "s/__VERSION__/$VERSION/g" "$WORK/app/docker/docker-compose.yaml"
grep -q "nasnotes:$VERSION" "$WORK/app/docker/docker-compose.yaml" || die "镜像标签注入失败"

# 2) 放源码（不进 git，打包时复制，保证与仓库同版本）
mkdir -p "$WORK/app/docker/src"
cp "$ROOT/server.py" "$WORK/app/docker/src/server.py"
cp -a "$ROOT/static" "$WORK/app/docker/src/static"

# 3) 清理无关文件、修权限
find "$WORK" -name '.DS_Store' -delete
find "$WORK" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true
find "$WORK" -name '*.pyc' -delete 2>/dev/null || true
chmod +x "$WORK"/cmd/*

# 4) 必填文件自检（与 fnpack 的校验项对齐）
for f in manifest ICON.PNG ICON_256.PNG config/privilege config/resource \
         app/ui/config app/docker/docker-compose.yaml app/docker/Dockerfile \
         app/docker/src/server.py LICENSE; do
    [ -s "$WORK/$f" ] || die "缺少必需文件：$f"
done
[ -d "$WORK/wizard" ] || die "缺少 wizard 目录"
for f in "$WORK"/wizard/*; do
    [ -f "$f" ] || continue
    python3 -c "import json,sys;json.load(open(sys.argv[1]))" "$f" 2>/dev/null \
        || die "wizard 文件不是合法 JSON：$(basename "$f")"
done
python3 -c "import json,sys;json.load(open(sys.argv[1]))" "$WORK/config/resource" >/dev/null \
    || die "config/resource 不是合法 JSON"
python3 -c "import json,sys;json.load(open(sys.argv[1]))" "$WORK/config/privilege" >/dev/null \
    || die "config/privilege 不是合法 JSON"
python3 -c "import json,sys;json.load(open(sys.argv[1]))" "$WORK/app/ui/config" >/dev/null \
    || die "app/ui/config 不是合法 JSON"
for f in "$WORK"/cmd/*; do
    bash -n "$f" || die "shell 语法错误：$(basename "$f")"
done

# 5) 随包隐私守门：不得含内网地址（回环地址 127.0.0.1 属正常用法，不在拦截范围）
if grep -rEn '(^|[^0-9])(10\.[0-9]+\.[0-9]+\.[0-9]+|192\.168\.[0-9]+\.[0-9]+|172\.(1[6-9]|2[0-9]|3[01])\.[0-9]+\.[0-9]+)' \
        "$WORK" --exclude-dir=src >/dev/null 2>&1; then
    grep -rEn '(^|[^0-9])(10\.[0-9]+\.[0-9]+\.[0-9]+|192\.168\.[0-9]+\.[0-9]+|172\.(1[6-9]|2[0-9]|3[01])\.[0-9]+\.[0-9]+)' \
        "$WORK" --exclude-dir=src >&2 || true
    die "包内检测到内网地址，请清理后重试"
fi

# 6) 打包（fnpack 1.3.x 支持签名；1.2.x 忽略这些参数也无害）
cd "$WORK"
SIGN_ARGS=()
if [ "${FNPACK_NOSIGN:-0}" = "1" ]; then
    SIGN_ARGS+=(--nosign)
    echo "[fnos] 签名：--nosign（仅本地调试，提审包不可用）"
elif [ -n "${FNPACK_KEY:-}" ] && [ -n "${FNPACK_CERT:-}" ]; then
    [ -f "$FNPACK_KEY" ] || die "找不到私钥：$FNPACK_KEY"
    [ -f "$FNPACK_CERT" ] || die "找不到证书：$FNPACK_CERT"
    SIGN_ARGS+=(--key "$FNPACK_KEY" --cert "$FNPACK_CERT")
    echo "[fnos] 签名：--key/--cert（提审用正式开发者证书）"
else
    echo "[fnos] 签名：沿用 fnpack 已导入的证书（先执行 fnpack cert import -key … -crt …）"
fi
"$FNPACK" build "${SIGN_ARGS[@]}"
FPK_SRC="$(ls -1 *.fpk 2>/dev/null | head -n 1 || true)"
[ -n "$FPK_SRC" ] || die "fnpack 未产出 .fpk"

OUT="$DIST/nas-notes-fnos-$VERSION.fpk"
cp "$FPK_SRC" "$OUT"

SIZE=$(wc -c < "$OUT")
SUM=$(sha256sum "$OUT" | awk '{print $1}')
echo "[fnos] 产物：$OUT"
echo "[fnos] 大小：$SIZE 字节"
echo "[fnos] sha256：$SUM"
