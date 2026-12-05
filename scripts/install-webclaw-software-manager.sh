#!/usr/bin/env bash
set -euo pipefail

export DISPLAY="${DISPLAY:-:1}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/1000}"
mkdir -p "$XDG_RUNTIME_DIR"
chmod 700 "$XDG_RUNTIME_DIR" 2>/dev/null || true

if [ -f "/.dockerenv" ] || [ "${WEBCLAW_DOCKER_BUILD:-}" = "1" ]; then
    export WEBCLAW_DOCKER_BUILD=1
fi

# 包名一律从 src-tauri/tauri.conf.json 的 productName 推导，避免 productName 改动后脚本与
# 实际 Tauri 产物脱节：
#   - deb 产物文件名前缀 = productName 空格→'.'（真实产物如 Webclaw.Software.Manager_0.1.26_amd64.deb）
#   - dpkg 包名          = productName 小写、空格→'-'（与 Tauri 生成的 deb 包名一致）
# LEGACY_PKG_NAME 是品牌更名前的旧 dpkg 包名：新包安装成功后移除旧包，避免新旧两个应用并存。
LEGACY_PKG_NAME="webclaw-software-manager"

derive_names() {
    local conf_path="${1:-}"
    if [ -z "$conf_path" ]; then
        conf_path="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/src-tauri/tauri.conf.json"
    fi
    PRODUCT_NAME=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['productName'])" "$conf_path")
    if [ -z "$PRODUCT_NAME" ]; then
        echo "[ERROR] 无法从 tauri.conf.json 读取 productName" >&2
        return 1
    fi
    PKG_NAME=$(printf '%s' "$PRODUCT_NAME" | tr '[:upper:]' '[:lower:]' | tr ' ' '-')
    DEB_PREFIX=$(printf '%s' "$PRODUCT_NAME" | tr ' ' '.')
}
derive_names

# 已安装时仅在非升级调用下跳过（FORCE_UPGRADE=1 时强制重装）
if [ "${FORCE_UPGRADE:-0}" != "1" ] && \
   dpkg -s "$PKG_NAME" 2>/dev/null | grep -q "Status: install ok installed"; then
    echo "[INFO] $PKG_NAME 已安装，跳过"
    exit 0
fi

ARCH=$(dpkg --print-architecture)
case "$ARCH" in
    amd64) DEB_ARCH="amd64" ;;
    arm64) DEB_ARCH="arm64" ;;
    *)
        echo "[ERROR] 不支持的架构: $ARCH"
        exit 1
        ;;
esac

echo "[INFO] 获取 $PKG_NAME 最新版本..."
LATEST_TAG=$(curl -fsSL -o /dev/null -w '%{url_effective}' \
    "https://github.com/qhkly/webclaw-software-manager/releases/latest" 2>/dev/null \
    | sed 's|.*/tag/v\?||' | tr -d '\r' || echo "")
if [ -z "$LATEST_TAG" ]; then
    LATEST_TAG=$(curl -fsSL -H "User-Agent: webclaw-software-manager/0.1" \
        "https://api.github.com/repos/qhkly/webclaw-software-manager/releases/latest" \
        | python3 -c "import json,sys; print(json.load(sys.stdin)['tag_name'].lstrip('v'))" 2>/dev/null || echo "")
fi

if [ -z "$LATEST_TAG" ]; then
    echo "[ERROR] 无法获取最新版本，请检查网络连接"
    exit 1
fi
echo "[INFO] 安装 $PKG_NAME v${LATEST_TAG} (${ARCH})"

# Tauri 打包产物文件名格式：${productName 空格→.}_VERSION_ARCH.deb
DEB_NAME="${DEB_PREFIX}_${LATEST_TAG}_${DEB_ARCH}.deb"
DOWNLOAD_URL="https://github.com/qhkly/webclaw-software-manager/releases/download/v${LATEST_TAG}/${DEB_NAME}"
echo "[INFO] 下载: ${DOWNLOAD_URL}"

TMP_DIR=$(mktemp -d)
curl -fsSL --progress-bar -L "$DOWNLOAD_URL" -o "${TMP_DIR}/webclaw-software-manager.deb"

echo "[INFO] 安装 deb 包..."
sudo dpkg -i "${TMP_DIR}/webclaw-software-manager.deb" || sudo apt-get install -fy

# 旧包升级兼容：更名后新包（PKG_NAME）与旧包（LEGACY_PKG_NAME）并存，安装成功后移除旧包
if [ "$PKG_NAME" != "$LEGACY_PKG_NAME" ] && dpkg -s "$LEGACY_PKG_NAME" >/dev/null 2>&1; then
    echo "[INFO] 检测到旧包 $LEGACY_PKG_NAME，移除以完成升级"
    sudo dpkg -r "$LEGACY_PKG_NAME" 2>/dev/null || true
fi

mkdir -p /opt/on-demand-icons
# deb 内图标文件名跟随包名（更名后为 ${PKG_NAME}.png），统一复制为 software-manifest.json
# 引用的固定路径 /opt/on-demand-icons/webclaw-software-manager.png
ICON_SRC=$(find /usr/share/icons /usr/share/pixmaps \
    \( -name "${PKG_NAME}.png" -o -name "${DEB_PREFIX}.png" -o -name "${LEGACY_PKG_NAME}.png" \) \
    2>/dev/null | sort -r | head -1)
[ -n "$ICON_SRC" ] && cp "$ICON_SRC" /opt/on-demand-icons/webclaw-software-manager.png || true

rm -rf "$TMP_DIR"
echo "[INFO] $PKG_NAME 安装完成"
