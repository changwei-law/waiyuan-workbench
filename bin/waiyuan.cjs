#!/usr/bin/env node
'use strict'

// 外援工作台 CLI（供智能体与人使用）
// 不发任何提示词，不抽任何密钥；只做启动、状态、站点配置管理。

const fs = require('node:fs')
const path = require('node:path')
const { spawn, execFileSync } = require('node:child_process')

const store = require('../app/config-store')
const ROOT = path.resolve(__dirname, '..')

function readPackageVersion(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version || ''
  } catch {
    return ''
  }
}

function resolveAppDir() {
  const installed = path.join(store.homeDir(), 'app')
  if (fs.existsSync(path.join(installed, 'main.js'))) return installed
  const local = path.join(ROOT, 'app')
  if (fs.existsSync(path.join(local, 'main.js'))) return local
  return ''
}

function resolveElectron(appDir) {
  if (!appDir) return ''
  try {
    const electron = require(path.join(appDir, 'node_modules', 'electron'))
    if (typeof electron === 'string' && fs.existsSync(electron)) return electron
  } catch {}

  const dist = path.join(appDir, 'node_modules', 'electron', 'dist')
  const candidates =
    process.platform === 'darwin'
      ? [path.join(dist, 'Electron.app', 'Contents', 'MacOS', 'Electron')]
      : process.platform === 'win32'
        ? [path.join(dist, 'electron.exe')]
        : [path.join(dist, 'electron')]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate
  }

  try {
    const command = process.platform === 'win32' ? 'where' : 'which'
    const found = execFileSync(command, ['electron'], { encoding: 'utf8' })
      .trim()
      .split(/\r?\n/)[0]
    if (found && fs.existsSync(found)) return found
  } catch {}
  return ''
}

function isRunning(appDir) {
  if (!appDir || process.platform === 'win32') return null
  try {
    const pattern = appDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const out = execFileSync('pgrep', ['-f', pattern], { encoding: 'utf8' }).trim()
    return out.length > 0
  } catch {
    return false
  }
}

function keyPresence(site) {
  if (!site.header) return 'none'
  if (process.env[store.envKeyName(site.id)]) return 'env'
  try {
    const secrets = JSON.parse(fs.readFileSync(path.join(store.dataDir(), 'secrets.json'), 'utf8'))
    if (secrets && secrets.keys && secrets.keys[site.id] && secrets.keys[site.id].data) return 'stored'
  } catch {}
  return 'none'
}

function loadSitesOrThrow() {
  return store.loadConfig(store.dataDir()).sites
}

function printSites(sites, asJson) {
  if (asJson) {
    console.log(JSON.stringify(sites, null, 2))
    return
  }
  if (!sites.length) {
    console.log('（还没有站点）')
    return
  }
  console.log('ID'.padEnd(18) + '名称'.padEnd(16) + '网址')
  for (const site of sites) {
    const key = keyPresence(site)
    const keyNote = site.header ? `  [请求头 ${site.header}${key === 'none' ? '·未设密钥' : key === 'env' ? '·环境变量' : '·本机已存'}]` : ''
    console.log(
      String(site.id).padEnd(18) +
        String(site.name).padEnd(16) +
        site.url +
        (site.group ? `  [${site.group}]` : '') +
        (site.proxy === 'direct' ? '  [直连]' : '') +
        keyNote,
    )
  }
}

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const value = argv[i]
    if (!value.startsWith('--')) {
      positional.push(value)
      continue
    }
    const key = value.slice(2)
    if (key === 'json' || key === 'help') {
      flags[key] = true
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      flags[key] = argv[++i]
    } else {
      flags[key] = true
    }
  }
  return { positional, flags }
}

function printHelp() {
  console.log(`外援工作台 CLI

用法：
  waiyuan start                         启动工作台
  waiyuan status [--json]               查看安装、运行与站点状态
  waiyuan sites list [--json]           列出已嵌入的站点
  waiyuan sites add --name 名称 --url https://… [--group 分组] [--proxy system|direct] [--header 请求头名称]
  waiyuan sites set <id> [--name …] [--url …] [--group …] [--proxy …] [--header …]
  waiyuan sites remove <id>
  waiyuan sites reset

密钥：不要把密钥写进命令行或配置文件。需要自定义请求头的站点，
在工作台「设置」里填入密钥（保存在本机安全存储），或在进程环境里设
WAIYUAN_KEY_<站点ID>（站点 ID 大写，非字母数字换成下划线）。`)
}

function statusObject() {
  const appDir = resolveAppDir()
  const electron = resolveElectron(appDir)
  let sites = []
  let configError = ''
  try {
    sites = loadSitesOrThrow()
  } catch (error) {
    configError = error.message
  }
  return {
    ok: true,
    home: store.homeDir(),
    dataDir: store.dataDir(),
    appDir,
    appInstalled: !!appDir,
    electron: !!electron,
    electronPath: electron,
    running: isRunning(appDir),
    version: readPackageVersion(appDir || ROOT),
    sites,
    configError: configError || undefined,
  }
}

function commandStart() {
  const appDir = resolveAppDir()
  if (!appDir) {
    console.error('没有找到外援工作台应用。请先在本目录运行：node scripts/install.mjs')
    process.exitCode = 1
    return
  }
  const electron = resolveElectron(appDir)
  if (!electron) {
    console.error('没有找到 Electron 运行体。请先在应用目录安装依赖：')
    console.error('  cd ' + appDir + ' && npm install')
    console.error('或在本目录运行：node scripts/install.mjs')
    process.exitCode = 1
    return
  }
  const env = Object.assign({}, process.env)
  delete env.ELECTRON_RUN_AS_NODE
  env.WAIYUAN_HOME = store.homeDir()
  const child = spawn(electron, [appDir], {
    cwd: appDir,
    detached: true,
    stdio: 'ignore',
    env,
  })
  child.unref()
  console.log('外援工作台已启动。')
}

function commandSites(positional, flags) {
  const action = positional[0] || 'list'
  const sites = loadSitesOrThrow()
  if (action === 'list') {
    printSites(sites, !!flags.json)
    return
  }
  if (action === 'add') {
    if (!flags.name || !flags.url) {
      console.error('新增站点需要 --name 与 --url')
      process.exitCode = 1
      return
    }
    const id = flags.id || store.generateSiteId(flags.url, sites)
    const site = store.normalizeSite(
      {
        id,
        name: flags.name,
        url: flags.url,
        group: flags.group || '',
        proxy: flags.proxy || 'system',
        header: flags.header || '',
      },
      new Set(sites.map((item) => item.id)),
    )
    const next = sites.concat([site])
    store.saveConfig(store.dataDir(), next)
    console.log('已添加站点：' + site.id + ' — ' + site.name)
    if (site.header) {
      console.log('密钥可这样传入（不要写进命令行）：WAIYUAN_KEY_' + site.id.toUpperCase().replace(/[^A-Z0-9]+/g, '_'))
    }
    printSites(next, !!flags.json)
    return
  }
  if (action === 'set') {
    const id = positional[1]
    if (!id) {
      console.error('用法：waiyuan sites set <id> --name … --url …')
      process.exitCode = 1
      return
    }
    const index = sites.findIndex((site) => site.id === id)
    if (index < 0) {
      console.error('没有这个站点：' + id)
      process.exitCode = 1
      return
    }
    const current = sites[index]
    const updated = store.normalizeSite(
      {
        id: current.id,
        name: flags.name != null ? flags.name : current.name,
        url: flags.url != null ? flags.url : current.url,
        group: flags.group != null ? flags.group : current.group,
        proxy: flags.proxy != null ? flags.proxy : current.proxy,
        header: flags.header != null ? flags.header : current.header,
      },
      new Set(sites.filter((_, i) => i !== index).map((site) => site.id)),
    )
    sites[index] = updated
    store.saveConfig(store.dataDir(), sites)
    console.log('已更新站点：' + id)
    printSites(sites, !!flags.json)
    return
  }
  if (action === 'remove') {
    const id = positional[1]
    if (!id) {
      console.error('用法：waiyuan sites remove <id>')
      process.exitCode = 1
      return
    }
    const next = sites.filter((site) => site.id !== id)
    if (next.length === sites.length) {
      console.error('没有这个站点：' + id)
      process.exitCode = 1
      return
    }
    store.saveConfig(store.dataDir(), next)
    console.log('已删除站点：' + id)
    return
  }
  if (action === 'reset') {
    store.saveConfig(store.dataDir(), store.defaultSites())
    console.log('已恢复默认站点。')
    return
  }
  console.error('未知的 sites 动作：' + action)
  printHelp()
  process.exitCode = 1
}

function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2))
  const command = positional.shift()
  if (!command || command === 'help' || flags.help) {
    printHelp()
    return
  }
  if (command === 'start') {
    commandStart()
    return
  }
  if (command === 'status') {
    const status = statusObject()
    if (flags.json) {
      console.log(JSON.stringify(status, null, 2))
    } else {
      console.log('安装根目录：' + status.home)
      console.log('数据目录：' + status.dataDir)
      console.log('应用目录：' + (status.appDir || '（未安装）'))
      console.log('Electron：' + (status.electron ? '已安装' : '未安装'))
      console.log('运行状态：' + (status.running === true ? '运行中' : status.running === false ? '未运行' : '未知'))
      console.log('版本：' + (status.version || '未知'))
      if (status.configError) console.log('配置文件问题：' + status.configError)
      console.log('')
      printSites(status.sites, false)
    }
    return
  }
  if (command === 'sites') {
    commandSites(positional, flags)
    return
  }
  console.error('未知命令：' + command)
  printHelp()
  process.exitCode = 1
}

main()
