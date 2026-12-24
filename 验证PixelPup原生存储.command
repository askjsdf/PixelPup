#!/bin/zsh
# macOS arm64. Disposable local fixtures only. Never reads a customer database.
set -eu
setopt pipefail
umask 077
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/opt/homebrew/opt/postgresql@15/bin:/usr/local/bin:$PATH"
for tool in node openssl postgres initdb pg_ctl git; do
  command -v "$tool" >/dev/null || { echo "缺少本机工具 $tool"; exit 1; }
done
[[ "$(uname -s)-$(uname -m)" == Darwin-arm64 ]] || { echo '本轮校验的 RustFS 版本限 Apple Silicon Mac。'; exit 1; }
[[ -d node_modules ]] || { echo '缺少项目依赖，请先在 web 目录执行 npm ci。'; exit 1; }
work="$(mktemp -d /tmp/pixelpup-native.XXXXXXXX)"
trap 'rm -rf "$work"' EXIT
echo "仅创建临时 PostgreSQL 和两个本机测试桶，不读取既有订单，不发送照片。"
echo "第一步 · 验证原生 PostgreSQL 建库、重复迁移、回滚和旧版登录"
node scripts/system/migration-check.mjs --native
echo "第二步 · 校验本机 RustFS 1.1.0"
if [[ -z "${PP_LAB_RUSTFS:-}" ]]; then
  echo "将从 RustFS 官方 GitHub 下载固定版本到临时目录。测试后自动清除。"
  curl -q --proto '=https' --proto-redir '=https' --max-time 240 -fSL \
    https://github.com/rustfs/rustfs/releases/download/1.1.0/rustfs-macos-aarch64-v1.1.0.zip -o "$work/rustfs.zip"
  printf '%s  %s\n' 952482d9a68feab924efd9e42ca6c7eecca3235c53f424a1b97a12c63662efb4 "$work/rustfs.zip" | shasum -a 256 -c -
  unzip -q "$work/rustfs.zip" rustfs -d "$work"
  chmod u+x "$work/rustfs"
  export PP_LAB_RUSTFS="$work/rustfs"
fi
PP_STORAGE_TEST_MODE=rustfs node --test scripts/system/storage-lab/check.test.mjs
echo "第三步 · 原生库配合私有文件桶测试交易、重登及恢复"
node scripts/system/migration-check.mjs --native rustfs
mkdir -p .local-checks
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
printf '{"completedUTC":"%s","revision":"%s","engine":"native","objects":"rustfs-1.1.0","status":"passed"}\n' "$stamp" "$(git rev-parse HEAD)" > ".local-checks/native-$stamp.json"
echo "PASS · 原生库和私有桶验证完成，结果已保存在 .local-checks。"
