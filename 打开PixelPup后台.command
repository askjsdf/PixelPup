#!/bin/zsh
set -e
cd "${0:A:h}"
if [ ! -f ".local-system/staff.key" ];then
 echo "请先运行同一目录的「启动PixelPup系统.command」。"
 exit 1
fi
echo "仅供本机演练。店主邮箱为 owner@pixelpup.test。请先退出买家账户。"
echo "请从打开的本机文件取用员工口令，用后关闭文件。不要转发或截图。"
open -t .local-system/staff.key
open "http://127.0.0.1:3020/admin/"
