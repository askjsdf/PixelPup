#!/bin/zsh
set -e
unsetopt BGNICE
cd "${0:A:h}"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export NEXT_TELEMETRY_DISABLED=1
unset PP_ENGINE PP_EXTERNAL_SERVICES PIXELPUP_COMPANION PIXELPUP_EXPORT PP_TEST
export PP_PORT=3020
site=http://127.0.0.1:3020
ready(){
  curl -fsS --max-time 3 -H 'Content-Type: application/json' -H "Origin: $site" -d '{"op":"public.health"}' "$site/api/system/" 2>/dev/null | grep -q '"mode":"local"'
}
if ready; then
  echo "PixelPup 系统已在运行，正在打开。"
  open "$site/account/"
  exit 0
fi
if ! command -v npm >/dev/null || ! command -v node >/dev/null; then
  echo "需要 Node.js 和 npm。请使用本项目验证过的 Node.js 23.11.0 或兼容版本。"
  exit 1
fi
if [ ! -x node_modules/.bin/next ]; then
  echo "正在从项目锁文件安装依赖…"
  npm ci
fi
echo "PixelPup 1.0 · 本地演练 · 仅测试邮箱与模拟支付"
npm run system:build
echo "启动后请保留此窗口，按 Control+C 停止服务。"
(
 for i in {1..50}; do
  if ready; then open "$site/account/";exit 0;fi
  sleep 1
 done
)&
exec node scripts/system/local.mjs start
