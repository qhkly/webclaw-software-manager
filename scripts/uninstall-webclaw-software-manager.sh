#!/usr/bin/env bash
set -euo pipefail

# 与 install-webclaw-software-manager.sh 相同的包名推导，见该脚本头部注释。
LEGACY_PKG_NAME="webclaw-software-manager"

derive_names() {
    local conf_path="${1:-}"
    if [ -z "$conf_path" ]; then
        conf_path="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/src-tauri/tauri.conf.json"
    fi
    # Deployed /opt/install-scripts does not contain the source checkout.
    if [ -f "$conf_path" ]; then
        PRODUCT_NAME=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['productName'])" "$conf_path")
    else
        PRODUCT_NAME="WebClaw Store"
    fi
    if [ -z "$PRODUCT_NAME" ]; then
        echo "[ERROR] 无法从 tauri.conf.json 读取 productName" >&2
        return 1
    fi
    PKG_NAME=$(printf '%s' "$PRODUCT_NAME" | tr '[:upper:]' '[:lower:]' | tr ' ' '-')
    DEB_PREFIX=$(printf '%s' "$PRODUCT_NAME" | tr ' ' '.')
}
derive_names

dpkg -r "$PKG_NAME" 2>/dev/null || apt-get remove -y "$PKG_NAME" 2>/dev/null || true
# 兼容更名前安装的旧包
if [ "$PKG_NAME" != "$LEGACY_PKG_NAME" ]; then
    dpkg -r "$LEGACY_PKG_NAME" 2>/dev/null || true
fi
rm -f /opt/on-demand-icons/webclaw-software-manager.png
echo "[INFO] $PKG_NAME 已卸载"
