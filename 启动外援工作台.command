#!/bin/bash
# 双击启动已安装的外援工作台（macOS）。
cd "$(dirname "$0")" || exit 1

if [ -f "$HOME/.waiyuan-workbench/bin/waiyuan.cjs" ]; then
  ENTRY="$HOME/.waiyuan-workbench/bin/waiyuan.cjs"
elif [ -f "$(pwd)/bin/waiyuan.cjs" ]; then
  ENTRY="$(pwd)/bin/waiyuan.cjs"
else
  echo "还没有安装外援工作台。请先双击「安装外援工作台.command」。"
  read -r -p "按回车关闭…" _
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "需要 Node.js 18 或更高版本才能启动。"
  read -r -p "按回车关闭…" _
  exit 1
fi

node "$ENTRY" start
sleep 2
