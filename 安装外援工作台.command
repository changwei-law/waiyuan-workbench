#!/bin/bash
# 双击安装外援工作台（macOS）。
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "需要先安装 Node.js 18 或更高版本。"
  echo ""
  echo "可以请一个能运行命令的智能体读取本目录的 SKILL.md，让它帮你安装；"
  echo "也可以把本目录交给一个能运行命令的智能体处理。"
  echo ""
  read -r -p "按回车关闭…" _
  exit 1
fi

node scripts/install.mjs "$@"
status=$?
echo ""
if [ "$status" -eq 0 ]; then
  echo "安装完成。"
else
  echo "安装脚本没有完全成功，请把上面的提示截图发给人看。"
fi
read -r -p "按回车关闭…" _
exit "$status"
