#!/usr/bin/env node

// 外援工作台（分享版）安装器
// 只做三件事：复制程序到本机安装目录、安装 Electron 运行体、把 SKILL.md 注册给已安装的智能体。
// 不索取、不写入、不导出任何密钥。

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SOURCE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const VERSION = readVersion()

function readVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(SOURCE_ROOT, 'package.json'), 'utf8')).version || '1.0.0'
  } catch {
    return '1.0.0'
  }
}

function parse(argv) {
  const flags = new Set()
  const options = {}
  const multi = { 'skill-dir': [] }
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    if (key === 'help' || key === 'no-deps' || key === 'force') {
      flags.add(key)
    } else if (key === 'skill-dir') {
      const value = argv[++i]
      if (!value) throw new Error('--skill-dir 需要一个目录')
      multi['skill-dir'].push(value)
    } else if (['target', 'agents', 'mirror'].includes(key)) {
      const value = argv[++i]
      if (!value || value.startsWith('--')) throw new Error('--' + key + ' 需要一个值')
      options[key] = value
    } else {
      throw new Error('未知选项：' + token)
    }
  }
  return { flags, options, multi }
}

function usage() {
  console.log(`外援工作台（分享版）安装器

用法：
  node scripts/install.mjs [选项]

选项：
  --target <目录>        安装到该目录（默认 ~/.waiyuan-workbench）
  --agents <列表>        注册 SKILL.md 给哪些智能体：auto（默认，只写入已存在的）、
                         dsh、claude、codex、all、none；可用逗号分隔
  --skill-dir <目录>     额外把技能复制到该技能目录下（可重复）
  --mirror <URL>         透传给 Electron 下载（ELECTRON_MIRROR），网络慢时使用
  --no-deps              只复制文件与注册技能，不安装 Electron
  --force                已存在同名安装目录时仍然覆盖程序文件（不会动 data 目录）

安装后：
  - 双击「启动外援工作台.command」，或运行：node <安装目录>/bin/waiyuan.cjs start
  - DSH：把 <安装目录>/dsh-plugin 作为本地插件添加（插件页「添加本地插件」）
  - 其他智能体：技能目录中的 waiyuan-workbench/SKILL.md 即可读取使用
`)
}

const EXCLUDED_NAMES = new Set(['node_modules', '.git', 'data', 'dist', '.DS_Store'])

function excluded(name) {
  if (EXCLUDED_NAMES.has(name)) return true
  if (name.startsWith('._')) return true
  if (name.includes('.bak-')) return true
  if (name.endsWith('.zip')) return true
  return false
}

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true, mode: 0o700 })
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (excluded(entry.name)) continue
    const source = path.join(from, entry.name)
    const target = path.join(to, entry.name)
    if (entry.isDirectory()) {
      copyTree(source, target)
    } else if (entry.isFile()) {
      fs.copyFileSync(source, target)
      if (
        entry.name.endsWith('.command') ||
        entry.name.endsWith('.sh') ||
        entry.name.endsWith('.cjs') ||
        entry.name.endsWith('.mjs')
      ) {
        try {
          fs.chmodSync(target, 0o755)
        } catch {}
      }
    }
  }
}

function copyPackage(target) {
  const from = path.resolve(SOURCE_ROOT)
  const to = path.resolve(target)
  if (from === to) {
    fs.mkdirSync(path.join(to, 'data'), { recursive: true, mode: 0o700 })
    return
  }
  if (to.startsWith(from + path.sep)) {
    throw new Error('安装目录不能放在待安装目录里面')
  }
  copyTree(from, to)
  fs.mkdirSync(path.join(to, 'data'), { recursive: true, mode: 0o700 })
}

const INSTALL_COMMAND = `#!/bin/bash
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
`

const START_COMMAND = `#!/bin/bash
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
`

function ensureLaunchers(target) {
  // SkillHub 等渠道会过滤 .command 扩展名；安装时在这里生成，确保装完仍有双击入口。
  const launchers = [
    ['安装外援工作台.command', INSTALL_COMMAND],
    ['启动外援工作台.command', START_COMMAND],
  ]
  for (const [name, content] of launchers) {
    const file = path.join(target, name)
    if (!fs.existsSync(file)) fs.writeFileSync(file, content, { mode: 0o755 })
    try {
      fs.chmodSync(file, 0o755)
    } catch {}
  }
}

function electronReady(appDir) {
  const electronPkg = path.join(appDir, 'node_modules', 'electron')
  if (!fs.existsSync(path.join(electronPkg, 'package.json'))) return false
  const dist = path.join(electronPkg, 'dist')
  if (!fs.existsSync(dist)) return false
  const binaries = [
    path.join(dist, 'Electron.app', 'Contents', 'MacOS', 'Electron'),
    path.join(dist, 'electron.exe'),
    path.join(dist, 'electron'),
  ]
  return binaries.some((file) => fs.existsSync(file))
}

function installElectron(appDir, mirror) {
  const env = Object.assign({}, process.env)
  if (mirror) env.ELECTRON_MIRROR = mirror
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  console.log('正在安装运行体 Electron（首次约需 1–3 分钟，需联网）…')
  let result = spawnSync(npm, ['install', '--no-audit', '--no-fund'], {
    cwd: appDir,
    stdio: 'inherit',
    env,
  })
  if (result.status !== 0) {
    console.error('')
    console.error('Electron 安装失败。可换用镜像重试，例如：')
    console.error('  node scripts/install.mjs --mirror https://npmmirror.com/mirrors/electron/')
    return false
  }
  if (!electronReady(appDir)) {
    const installScript = path.join(appDir, 'node_modules', 'electron', 'install.js')
    if (fs.existsSync(installScript)) {
      result = spawnSync(process.execPath, [installScript], { cwd: appDir, stdio: 'inherit', env })
      if (result.status !== 0) return false
    }
  }
  return electronReady(appDir)
}

function skillBases(agents) {
  const home = os.homedir()
  const known = [
    { name: 'dsh', base: path.join(home, '.dsh', 'skills') },
    { name: 'claude', base: path.join(home, '.claude', 'skills') },
    { name: 'codex', base: path.join(home, '.codex', 'skills') },
  ]
  if (agents === 'none') return []
  if (agents === 'all') return known.map((item) => item.base)
  if (agents === 'auto') {
    return known
      .filter((item) => fs.existsSync(path.dirname(item.base)))
      .map((item) => item.base)
  }
  const wanted = new Set(
    String(agents)
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  )
  const result = []
  for (const name of wanted) {
    const match = known.find((item) => item.name === name)
    if (!match) throw new Error('未知智能体：' + name + '（可用 dsh、claude、codex、all、none、auto）')
    result.push(match.base)
  }
  return result
}

function registerSkill(bases, target) {
  const registered = []
  for (const base of bases) {
    const skillDir = path.basename(base) === 'waiyuan-workbench' ? base : path.join(base, 'waiyuan-workbench')
    fs.mkdirSync(skillDir, { recursive: true })
    fs.copyFileSync(path.join(target, 'SKILL.md'), path.join(skillDir, 'SKILL.md'))
    if (fs.existsSync(path.join(target, 'README.md'))) {
      fs.copyFileSync(path.join(target, 'README.md'), path.join(skillDir, 'README.md'))
    }
    if (fs.existsSync(path.join(target, '使用说明.md'))) {
      fs.copyFileSync(path.join(target, '使用说明.md'), path.join(skillDir, '使用说明.md'))
    }
    fs.writeFileSync(
      path.join(skillDir, 'installed.json'),
      JSON.stringify(
        {
          home: target,
          version: VERSION,
          installedAt: new Date().toISOString(),
        },
        null,
        2,
      ) + '\n',
    )
    registered.push(skillDir)
  }
  return registered
}

async function main() {
  const { flags, options, multi } = parse(process.argv.slice(2))
  if (flags.has('help')) {
    usage()
    return
  }

  const target = path.resolve(options.target || path.join(os.homedir(), '.waiyuan-workbench'))
  if (fs.existsSync(target)) {
    console.log('安装目录已存在：' + target)
    console.log('将更新程序文件，保留 data 目录。')
  }

  copyPackage(target)
  ensureLaunchers(target)
  console.log('✅ 程序已复制到：' + target)

  let depsOk = true
  if (!flags.has('no-deps')) {
    const appDir = path.join(target, 'app')
    if (electronReady(appDir)) {
      console.log('Electron 运行体已就绪。')
    } else {
      depsOk = installElectron(appDir, options.mirror)
      if (depsOk) console.log('✅ Electron 运行体已就绪。')
    }
  }

  const bases = skillBases(options.agents || 'auto')
  for (const dir of multi['skill-dir']) bases.push(path.resolve(dir))
  const registered = registerSkill(bases, target)

  console.log('')
  if (registered.length) {
    console.log('✅ 已把 SKILL.md 注册给：')
    for (const dir of registered) console.log('   ' + dir)
  } else {
    console.log('未检测到已安装的智能体技能目录；可稍后运行：')
    console.log('  node scripts/install.mjs --agents all')
  }
  console.log('')
  console.log('下一步：')
  console.log('  1. 启动：双击「启动外援工作台.command」，或运行：')
  console.log('       node ' + path.join(target, 'bin', 'waiyuan.cjs') + ' start')
  console.log('  2. DSH：在插件页「添加本地插件」，选择：')
  console.log('       ' + path.join(target, 'dsh-plugin'))
  console.log('  3. 其他智能体：让它读取技能目录里的 SKILL.md；')
  console.log('     或把本目录 SKILL.md 直接交给它。')
  console.log('')
  console.log('数据目录（站点配置、登录态、密钥）只在本机：')
  console.log('  ' + path.join(target, 'data'))
  console.log('不要把这个 data 目录打包给他人。')

  if (!depsOk) {
    console.error('')
    console.error('⚠️ 文件与技能已就绪，但 Electron 运行体未装好；装好后再启动。')
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error('安装失败：' + (error && error.message ? error.message : error))
  process.exitCode = 1
})
