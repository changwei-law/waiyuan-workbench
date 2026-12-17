# 外援工作台（分享版）

一个独立桌面窗口：把多个**网页版 AI**（或任意网页）装进 1 / 2 / 4 / 6 / 8 格的网格里，每格都是一页真网站，登录一次后本机记住，关掉重开还在。

> 普通使用者请直接看：[使用说明.md](./使用说明.md)（安装、登录、增删网页、密钥与常见问题）。

这份是**可以对外分享的干净版本**：

- **不含任何密钥、预置凭证或机构专用入口**；
- **嵌入哪些网页完全可改**（工作台里增删改，或命令行改）；
- **每个站点自己的请求头密钥由使用者自己填**（存本机安全存储，绝不进配置文件和分享包）；
- **不止 DSH 能装**：同时带有跨智能体 `SKILL.md`、CLI、DSH 插件包，其他支持 Agent Skills 的智能体也能按同一份说明安装。

GitHub：<https://github.com/changwei-law/waiyuan-workbench> ｜ 许可：MIT

---

## 一、安装（两种方式）

### 方式 A：双击安装（macOS）

1. 双击 **`安装外援工作台.command`**；
2. 脚本会复制程序到 `~/.waiyuan-workbench`，并联网安装 Electron 运行体（首次约 1–3 分钟）；
3. 装完双击 **`启动外援工作台.command`** 即可。

> 需要本机有 Node.js 18 或更高版本。没有的话，把本目录交给一个能运行命令的智能体，让它读 `SKILL.md`。

### 方式 B：让智能体安装

把本目录或 `SKILL.md` 交给智能体，说：

```text
请读取这个目录的 SKILL.md，把外援工作台安装好；先只安装，不要启动，不要我做任何密钥的提供。
```

手动命令等价于：

```sh
node scripts/install.mjs
```

常用选项：

```sh
node scripts/install.mjs --target /你的/目录        # 换安装位置
node scripts/install.mjs --agents all               # 注册给 DSH / Claude Code / Codex 全部技能目录
node scripts/install.mjs --skill-dir ~/.your-agent/skills   # 额外注册给某个技能目录
node scripts/install.mjs --mirror https://npmmirror.com/mirrors/electron/   # 下载慢时换镜像
node scripts/install.mjs --no-deps                  # 只复制文件，不装 Electron
```

### 方式 C：DSH 插件

先完成上面的安装，然后在 DSH 的插件页选择「添加本地插件」，指向：

```text
~/.waiyuan-workbench/dsh-plugin
```

插件提供：

- `waiyuan_workbench_status` —— 查看安装、运行状态和站点清单
- `waiyuan_workbench_launch` —— 启动工作台窗口
- `waiyuan_workbench_sites` —— 列出、新增或移除要嵌入的网页

插件不读取密钥，也不发送材料。

---

## 二、使用

- 顶栏 **1 / 2 / 4 / 6 / 8**：切换网格数。
- 每格左上角点站名：换这一格的站点。
- 每格右上角：`－ 100% ＋` 缩放、`⟳` 刷新、`⤢` 放大该格、`↗` 用系统浏览器打开。
- 顶栏 **设置**：管理嵌入的网页、站点密钥、清除本机登录态。
- 单页模式下顶栏出现所有站点，点一下切换。

窗口大小、布局、每站缩放比例都记在本机。

---

## 三、自己调整要嵌入的网页

### 在工作台里改（推荐）

右上角 **设置** → **＋ 新增站点**：

- 名称、网址（必须以 `http://` 或 `https://` 开头）
- 分组（例如「AI 外援」「法律检索」）
- 网络：跟随系统代理 / 直连
- 可选：请求头名称（例如 `Authorization`、`X-Api-Key`）
- 可选：密钥

可以编辑、上移下移、删除；**恢复默认站点** 会回到初始的公开示例站点。
保存后正在运行的格子会立即应用新配置。

### 用命令行改

```sh
node ~/.waiyuan-workbench/bin/waiyuan.cjs sites list
node ~/.waiyuan-workbench/bin/waiyuan.cjs sites add --name "Claude" --url "https://claude.ai/" --group "AI 外援"
node ~/.waiyuan-workbench/bin/waiyuan.cjs sites remove <id>
node ~/.waiyuan-workbench/bin/waiyuan.cjs sites set <id> --proxy direct --header "X-Api-Key"
```

### 直接改配置文件（高级）

站点配置在：

- macOS / Linux / Windows 默认：`~/.waiyuan-workbench/data/sites.json`（Windows 为 `%USERPROFILE%\.waiyuan-workbench\data\sites.json`）

文件会在工作台运行时自动重新载入；也可以点设置里的「从配置文件重新载入」。

格式示例：

```json
{
  "version": 1,
  "sites": [
    {
      "id": "claude",
      "name": "Claude",
      "url": "https://claude.ai/",
      "group": "AI 外援",
      "proxy": "system",
      "header": ""
    }
  ]
}
```

`id` 只能用 1–32 位小写字母、数字、下划线、连字符；它同时决定登录态分区和密钥对应的环境变量名。

默认站点只放公开可用的 AI 网页与公开法规库；其他专业数据库请按你自己的订阅与授权添加。

---

## 四、自己的密钥怎么配

**这个分享包不带任何密钥。** 需要给某个嵌入站点附加自定义请求头时，有两种方式：

1. **推荐：在工作台设置里填**  
   设置 → 编辑该站点 → 填「请求头名称」与「密钥」→ 保存。  
   密钥由 Electron 的系统安全存储加密后保存在本机 `data/secrets.json`（macOS 走 Keychain），**不回显、不写入 `sites.json`、不进分享包**。不需要请求头的站点留空即可。

2. **环境变量（由使用者在自己的进程环境里设）**  
   `WAIYUAN_KEY_<站点ID>`：站点 ID 大写，非字母数字换成下划线。例如站点 ID 为 `my-site`，变量名就是 `WAIYUAN_KEY_MY_SITE`。  
   环境变量优先于设置里存的密钥。启动工作台的终端/进程设置好后再启动。**不要把密钥写进任何脚本或配置文件**。

网页版 AI 的**登录账号**不需要以密钥形式填：打开对应格子，正常登录一次即可。登录状态只留在本机 `data/` 里，不会随分享包分发。

---

## 五、数据与隐私

默认数据目录：`~/.waiyuan-workbench/data/`

| 内容 | 存放 |
|---|---|
| 站点清单 | `sites.json` |
| 加密后的站点请求头密钥 | `secrets.json`（权限 600） |
| 登录态快照 | `cookie-snapshots/`（权限 600） |
| 浏览器分区（cookie / localStorage） | `Partitions/` |
| 窗口位置尺寸 | `window.json` |

**分享给他人前，不要打包 `data/` 目录**。安装器不会复制 `data/`，但手动压缩整个安装目录时要注意。

工作台可以一键清除登录态：设置 → 「清除全部登录态」或每个站点的「清登录」。清除只影响本机登录状态，不影响站点配置与已存密钥。

---

## 六、给其他智能体安装

见 `docs/跨智能体安装.md`。核心是：安装器会把 `SKILL.md` 自动注册到已存在的：

- `~/.dsh/skills/waiyuan-workbench/`
- `~/.claude/skills/waiyuan-workbench/`
- `~/.codex/skills/waiyuan-workbench/`

其他支持 `SKILL.md` 的智能体：把本目录复制到它的技能目录，或把 `SKILL.md` 直接交给它阅读。

---

## 七、目录结构

```text
外援工作台-分享版/
├── app/                     Electron 应用（main / preload / 渲染 / 配置存储）
├── bin/waiyuan.cjs          CLI：start / status / sites
├── scripts/install.mjs      安装器（复制、装 Electron、注册技能）
├── dsh-plugin/              DSH 插件包（status / launch / sites 三个工具）
├── docs/                    跨智能体安装说明
├── SKILL.md                 跨智能体技能说明
├── 安装外援工作台.command    macOS 双击安装
├── 启动外援工作台.command    macOS 双击启动
└── README.md
```

---

## 八、常见问题

**Electron 下载失败 / 很慢**  
用镜像重跑：`node scripts/install.mjs --mirror https://npmmirror.com/mirrors/electron/`。若仍失败，检查网络或代理。

**某个站点加载失败**  
在设置里把该站的网络改成「跟随系统代理」并在系统里打开代理，或改成「直连」；然后点该格的 `⟳`。

**我不小心把某个站点删了**  
设置 → 「恢复默认站点」可回到初始站点列表；自定义站点需要重新添加。

**想让工作台把某个网页的登录账号也带上**  
直接在那个格子里登录即可（各站点独立分区）；工作台不预设、不代存账号密码。

**升级分享包**  
用新的分享包再次运行安装器；`data/` 不会被覆盖，站点与登录态保留。

**卸载**  
退出工作台后，删除 `~/.waiyuan-workbench`（或你自定义的安装目录）和已注册的 `waiyuan-workbench` 技能目录即可。DSH 插件在插件页卸载。

---

## 九、边界

- 它**不替代 DSH**，不提供法条核验、检索数据库或法律判断；只是把网页版外援装进一个方便对照的窗口。
- 各网站可能改版或限制桌面 webview；个别站点的登录弹窗会用系统浏览器打开。
- 工作台本身不收集、不上传任何数据。联网只发生在安装 Electron 运行体，以及你嵌入的网站页面本身。
