#!/bin/zsh
# Finder opens .command files with a different working directory.
cd "${0:A:h}" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo "找不到 Node.js 或 npm。请先检查本机开发环境。"
  exit 1
fi
exec node scripts/preview.mjs "$@"
