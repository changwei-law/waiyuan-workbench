---
slug: waiyuan-workbench
displayName: 外援工作台
name: waiyuan-workbench
version: 1.0.1
summary: 把多个网页版 AI 装进一个桌面窗口的网格：嵌入网页可自定、站点密钥自配、不含预置凭证；含跨智能体安装器与 DSH 插件。
description: 安装、启动与配置「外援工作台」——一个独立桌面窗口，用 1/2/4/6/8 格网格嵌入多个可自定义的网页（网页版 AI 等），每个站点的登录态只保存在本机，站点清单与站点请求头密钥由使用者自己配置。Use when the user mentions 外援工作台、网页版外援、多席网页工作台、嵌入网页的桌面工作台，或要求安装、启动、增删其中的嵌入网页。
license: MIT
tags: [外援, 网页版AI, 多模型, 工作台, Electron, DSH, 跨智能体]
homepage: https://github.com/changwei-law/waiyuan-workbench
---

# 外援工作台（分享版）

## 硬规则

- 这个分享包**不含任何密钥、预置凭证或机构专用入口**。不要向用户索要密钥，也不要把密钥写进命令、配置文件、对话或日志。
- 密钥只有两种设置方式：①用户自己在工作台「设置」里为某个站点填写请求头名称与密钥（保存在本机安全存储）；②用户在运行工作台的进程环境里设置 `WAIYUAN_KEY_<站点ID>`。环境变量优先。你只负责配置**请求头名称**与站点。
- 工作台只是浏览器外壳。若用户要你把材料发到其中的网页版 AI，须先由用户确认外发对象、材料范围、用途与通道；不要把“已安装工作台”当成“已获外发授权”。
- 网页版 AI 的回答只作第二意见，不是法条、事实或商业数据的核验依据。

## 第一步：找到已安装位置

1. 先读本 `SKILL.md` 同目录的 `installed.json`。它若存在，里面的 `home` 就是安装根目录，记为 `WY_HOME`。
2. 若没有 `installed.json`：
   - 本文件所在目录若同时有 `scripts/install.mjs`，说明你正站在分享包目录里，运行：

     ```sh
     node scripts/install.mjs
     ```

   - 否则请用户提供分享包所在目录，或默认检查 `~/.waiyuan-workbench` 是否已安装。
3. 未安装时，安装器会把程序复制到 `~/.waiyuan-workbench`（可用 `--target <目录>` 改），安装 Electron 运行体，并自动把 `SKILL.md` 注册给已存在的 DSH / Claude Code / Codex 技能目录。默认 `--agents auto` 只写已存在的技能目录；`--agents all` 可强制注册。
4. 安装需要 Node.js 18+ 且联网下载 Electron。如失败，使用镜像重试：

   ```sh
   node scripts/install.mjs --mirror https://npmmirror.com/mirrors/electron/
   ```

   从 SkillHub 等渠道安装的技能包可能不含 `.command` 扩展名（平台过滤）；安装器会在安装根目录自动生成 `安装外援工作台.command` 与 `启动外援工作台.command` 两个可执行文件，不影响 macOS 双击使用。

## 常用命令

设 `WY_HOME` 为安装根目录（默认 `~/.waiyuan-workbench`）。

```sh
node "$WY_HOME/bin/waiyuan.cjs" status
node "$WY_HOME/bin/waiyuan.cjs" start
node "$WY_HOME/bin/waiyuan.cjs" sites list
node "$WY_HOME/bin/waiyuan.cjs" sites add --name "Claude" --url "https://claude.ai/" --group "AI 外援"
node "$WY_HOME/bin/waiyuan.cjs" sites remove <id>
node "$WY_HOME/bin/waiyuan.cjs" sites set <id> --url "https://…" --proxy direct
```

`status --json` 与 `sites list --json` 供程序读取。启动后桌面窗口出现；首次打开各网页需用户自行登录。修改站点配置后，正在运行的工作台会自动重新载入站点（也可在设置里点「从配置文件重新载入」）。

macOS 用户也可以双击分享包或安装目录里的 `启动外援工作台.command`。

## 站点与密钥

站点可在工作台「设置」里增删改：名称、网址、分组、跟随系统代理或直连、可选请求头名称、可选密钥。也可以在设置里清除单站或全部登录态。

需要自定义请求头的站点，按以下方式之一设密钥：

1. **推荐**：让用户打开工作台「设置」编辑该站，填写请求头名称（如 `Authorization` 或 `X-Api-Key`）与密钥后保存。密钥不会回显，不进 `sites.json`。
2. 环境变量：`WAIYUAN_KEY_<站点ID>`，站点 ID 大写、非字母数字替换为下划线（如 `flk` → `WAIYUAN_KEY_FLK`）。环境变量在启动工作台的进程里设置，需同时配置站点的请求头名称。

不要执行 `cat`、`print`、`echo` 读取 `secrets.json`，也不要尝试解密其中的值。

## 在 DSH 中安装

打开 DSH 插件页的「添加本地插件」，选择：

```text
<WY_HOME>/dsh-plugin
```

安装后有三个工具：`waiyuan_workbench_status`（状态）、`waiyuan_workbench_launch`（启动）、`waiyuan_workbench_sites`（列出/新增/移除站点）。插件只管理本机配置与启动，不发送材料、不读取密钥。

## 在 Claude Code / Codex / 其他智能体中安装

- 安装器会把 `SKILL.md` 复制到已存在的 `~/.claude/skills/waiyuan-workbench/`、`~/.codex/skills/waiyuan-workbench/`、`~/.dsh/skills/waiyuan-workbench/`。
- 其他支持 `SKILL.md`（Agent Skills）的智能体：把本目录复制到其技能目录；若不支持技能目录，直接把本文件交给它阅读，并告诉它分享包所在路径。
- 跨智能体说明见 `docs/跨智能体安装.md`。

## 验收

```sh
node "$WY_HOME/bin/waiyuan.cjs" status --json
```

确认 `installed`、`electron`、`sites` 三项；若 `electron` 为 false，回到安装步骤（不要直接运行 Electron 二进制）。

## 数据位置与边界

- 默认数据目录：`~/.waiyuan-workbench/data/`（若安装到 `--target <目录>`，就是 `<目录>/data/`；`WAIYUAN_DATA_DIR` 可覆盖）。
- `sites.json`：站点配置；`secrets.json`：本机加密后的密钥；`cookie-snapshots/` 与 `Partitions/`：本机登录态。
- 这些全部在本机、不进分享包。分享或转交前不要打包 `data/`。
- 工作台不提供法条或商业数据库核验，也不替用户作法律判断。
