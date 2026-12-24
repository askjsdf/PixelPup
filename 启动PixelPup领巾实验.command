#!/bin/zsh
set -eu
unsetopt BGNICE
cd "${0:A:h}"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
echo "PixelPup S1 · 独立本机演练，首次运行需等待构建。"
echo "打开 http://127.0.0.1:3022/lab/ · 保留窗口，按 Control+C 停止。"
exec node scripts/system/preview.mjs
