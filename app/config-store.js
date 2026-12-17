'use strict'

// 站点配置的读取、校验与写入。
// 这个文件同时被工作台主进程（Electron）和 CLI / DSH 插件复用。
// 密钥不在这里保存：这里只保存站点名、网址、分组、代理与请求头名称。

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const CONFIG_VERSION = 1
const DEFAULT_SITES = require('./default-sites.json').sites
const SITE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/
const HEADER_RE = /^[A-Za-z0-9-]{1,64}$/
const PROXY_MODES = new Set(['system', 'direct'])
const UNSAFE_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'proxy-connection',
  'transfer-encoding',
  'upgrade',
  'keep-alive',
  'te',
  'trailer',
])

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function packageRoot() {
  // app/config-store.js 或 bin/config-store.js 的上一级就是安装根目录
  return path.resolve(__dirname, '..')
}

function homeDir() {
  if (process.env.WAIYUAN_HOME) return path.resolve(process.env.WAIYUAN_HOME)
  const root = packageRoot()
  // 安装器会在安装根目录创建 data；若存在则说明这是已安装副本
  if (fs.existsSync(path.join(root, 'data'))) return root
  return path.join(os.homedir(), '.waiyuan-workbench')
}

function dataDir() {
  return process.env.WAIYUAN_DATA_DIR || path.join(homeDir(), 'data')
}

function ensureDataDir(dir) {
  const target = dir || dataDir()
  fs.mkdirSync(target, { recursive: true, mode: 0o700 })
  return target
}

function writeJsonFile(file, value, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: mode || 0o600 })
  fs.renameSync(tmp, file)
  try {
    fs.chmodSync(file, mode || 0o600)
  } catch {}
}

function normalizeUrl(value) {
  const raw = String(value || '').trim()
  if (!raw) throw new Error('网址不能为空')
  if (raw.length > 2000) throw new Error('网址过长')
  let parsed
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error('网址格式无效，需以 http:// 或 https:// 开头')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('只支持 http:// 或 https:// 网址')
  }
  return parsed.href
}

function sanitizeId(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
}

function uniqueId(base, used) {
  let id = sanitizeId(base) || 'site'
  if (!/^[a-z0-9]/.test(id)) id = 'site'
  id = id.slice(0, 28)
  let candidate = id
  let n = 2
  while (used.has(candidate)) {
    candidate = (id + '-' + n).slice(0, 32)
    n++
  }
  return candidate
}

function idFromUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return sanitizeId(host.replace(/^www\./, '')) || 'site'
  } catch {
    return 'site'
  }
}

function generateSiteId(url, sites) {
  const used = new Set((sites || []).map((s) => s && s.id).filter(Boolean))
  return uniqueId(idFromUrl(url), used)
}

function normalizeSite(raw, usedIds) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const id = String(s.id || '').trim().toLowerCase()
  if (!SITE_ID_RE.test(id)) {
    throw new Error('站点 id 必须是 1–32 位小写字母、数字、下划线或连字符：' + JSON.stringify(s.id || ''))
  }
  if (usedIds) {
    if (usedIds.has(id)) throw new Error('站点 id 重复：' + id)
    usedIds.add(id)
  }

  const name = String(s.name || '').replace(/\s+/g, ' ').trim()
  if (!name) throw new Error('站点名称不能为空')
  if (name.length > 40) throw new Error('站点名称最多 40 字')

  const url = normalizeUrl(s.url)
  const group = String(s.group || '').replace(/\s+/g, ' ').trim()
  if (group.length > 30) throw new Error('分组名最多 30 字')

  const proxy = PROXY_MODES.has(s.proxy) ? s.proxy : 'system'
  const header = String(s.header || '').trim()
  if (header) {
    if (!HEADER_RE.test(header)) throw new Error('请求头名称只能包含字母、数字和连字符')
    if (UNSAFE_HEADERS.has(header.toLowerCase())) throw new Error('不能用这个请求头：' + header)
  }

  return { id, name, url, group, proxy, header }
}

function normalizeSites(list) {
  if (!Array.isArray(list)) throw new Error('sites 必须是数组')
  const used = new Set()
  return list.map((site) => normalizeSite(site, used))
}

function defaultSites() {
  return normalizeSites(DEFAULT_SITES)
}

function defaultConfig() {
  return { version: CONFIG_VERSION, sites: defaultSites() }
}

function configPath(dir) {
  return path.join(dir || dataDir(), 'sites.json')
}

function loadConfig(dir) {
  const target = ensureDataDir(dir)
  const file = configPath(target)
  if (!fs.existsSync(file)) {
    const config = defaultConfig()
    writeJsonFile(file, config, 0o600)
    return config
  }
  let raw
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    throw new Error('sites.json 解析失败：' + e.message)
  }
  const list = Array.isArray(raw) ? raw : raw && raw.sites
  if (!Array.isArray(list)) throw new Error('sites.json 缺少 sites 数组')
  return { version: CONFIG_VERSION, sites: normalizeSites(list) }
}

function saveConfig(dir, sites) {
  const target = ensureDataDir(dir)
  const normalized = normalizeSites(sites)
  const config = { version: CONFIG_VERSION, sites: normalized }
  writeJsonFile(configPath(target), config, 0o600)
  return config
}

function originOf(url) {
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

function envKeyName(id) {
  return 'WAIYUAN_KEY_' + String(id).toUpperCase().replace(/[^A-Z0-9]+/g, '_')
}

module.exports = {
  CONFIG_VERSION,
  SITE_ID_RE,
  packageRoot,
  homeDir,
  dataDir,
  ensureDataDir,
  writeJsonFile,
  normalizeUrl,
  sanitizeId,
  idFromUrl,
  generateSiteId,
  normalizeSite,
  normalizeSites,
  defaultSites,
  defaultConfig,
  configPath,
  loadConfig,
  saveConfig,
  originOf,
  envKeyName,
  clone,
}
