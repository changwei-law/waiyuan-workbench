import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { spawn, execFile } from 'node:child_process'

const name = 'dsh-waiyuan-workbench'
const inject = ['tools']
const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url))

function unique(items) {
  return [...new Set(items.filter(Boolean))]
}

function candidateRoots() {
  const roots = []
  if (process.env.WAIYUAN_HOME) roots.push(path.resolve(process.env.WAIYUAN_HOME))
  roots.push(path.join(os.homedir(), '.waiyuan-workbench'))
  roots.push(path.resolve(PLUGIN_DIR, '..'))
  return unique(roots)
}

function resolveContext() {
  for (const root of candidateRoots()) {
    const appDir = path.join(root, 'app')
    const storePath = path.join(appDir, 'config-store.js')
    if (!fs.existsSync(path.join(appDir, 'main.js')) || !fs.existsSync(storePath)) continue
    try {
      const store = createRequire(import.meta.url)(storePath)
      return { root, appDir, store, home: store.homeDir(), dataDir: store.dataDir() }
    } catch {
      continue
    }
  }
  return null
}

function resolveElectron(appDir) {
  if (!appDir) return ''
  try {
    const electronPath = createRequire(path.join(appDir, 'package.json'))('electron')
    if (typeof electronPath === 'string' && fs.existsSync(electronPath)) return electronPath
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
  return ''
}

function isRunning(appDir) {
  if (!appDir || process.platform === 'win32') return Promise.resolve(null)
  return new Promise((resolve) => {
    const pattern = appDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    execFile('pgrep', ['-f', pattern], (error, stdout) => {
      resolve(!error && String(stdout || '').trim() !== '')
    })
  })
}

function readVersion(ctx) {
  try {
    const root = ctx ? ctx.root : path.resolve(PLUGIN_DIR, '..')
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || ''
  } catch {
    return ''
  }
}

function keyPresence(ctx, site) {
  if (!site.header) return 'none'
  if (process.env[ctx.store.envKeyName(site.id)]) return 'env'
  try {
    const secrets = JSON.parse(fs.readFileSync(path.join(ctx.dataDir, 'secrets.json'), 'utf8'))
    if (secrets && secrets.keys && secrets.keys[site.id] && secrets.keys[site.id].data) return 'stored'
  } catch {}
  return 'none'
}

function publicSites(ctx) {
  const config = ctx.store.loadConfig(ctx.dataDir)
  return config.sites.map((site) => ({
    ...site,
    keySource: keyPresence(ctx, site),
  }))
}

async function statusResult() {
  const ctx = resolveContext()
  if (!ctx) {
    return {
      installed: false,
      home: path.join(os.homedir(), '.waiyuan-workbench'),
      appDir: '',
      electron: false,
      running: false,
      runningKnown: true,
      dataDir: '',
      version: '',
      sites: [],
      message: '未找到已安装的外援工作台。请先运行分享包里的安装器（node scripts/install.mjs），或双击「安装外援工作台.command」。',
    }
  }
  const electron = resolveElectron(ctx.appDir)
  const running = await isRunning(ctx.appDir)
  let sites = []
  let message = ''
  try {
    sites = publicSites(ctx)
  } catch (error) {
    message = '站点配置读取失败：' + error.message
  }
  return {
    installed: true,
    home: ctx.home,
    appDir: ctx.appDir,
    electron: !!electron,
    running,
    dataDir: ctx.dataDir,
    version: readVersion(ctx),
    sites,
    message,
  }
}

async function launchResult() {
  const ctx = resolveContext()
  if (!ctx) {
    return {
      ok: false,
      already: false,
      running: false,
      message: '未找到已安装的外援工作台。请先运行安装器。',
    }
  }
  if ((await isRunning(ctx.appDir)) === true) {
    return { ok: true, already: true, running: true, message: '外援工作台已在运行。' }
  }
  const electron = resolveElectron(ctx.appDir)
  if (!electron) {
    return {
      ok: false,
      already: false,
      running: false,
      message: 'Electron 运行体未安装。请运行安装器，或在终端执行：cd ' + ctx.appDir + ' && npm install',
    }
  }
  try {
    const env = Object.assign({}, process.env)
    delete env.ELECTRON_RUN_AS_NODE
    env.WAIYUAN_HOME = ctx.store.homeDir()
    const child = spawn(electron, [ctx.appDir], {
      cwd: ctx.appDir,
      detached: true,
      stdio: 'ignore',
      env,
    })
    child.unref()
  } catch (error) {
    return { ok: false, already: false, running: false, message: '启动失败：' + error.message }
  }
  await new Promise((resolve) => setTimeout(resolve, 1200))
  const running = await isRunning(ctx.appDir)
  return {
    ok: running !== false,
    already: false,
    running: running === true,
    runningKnown: running !== null,
    message: running === true ? '外援工作台已启动。' : '启动指令已发出；若窗口未出现，请检查 Electron 依赖与系统拦截。',
  }
}

function textBlocks(text) {
  return [{ type: 'text', text: String(text) }]
}

// 不依赖 @deepseek-ai/dsh-tools 的裸导入：本插件既可从 DSH 安装，也会以本地目录链接方式安装，
// 裸导入在链接安装时会解析失败。这里直接构造工具定义（原生 JSON Schema），供 ctx.tools.register 使用。
function makeTool(options) {
  return {
    name: options.name,
    description: options.description,
    parameters: options.parameters,
    output: {
      schema: options.output.schema,
      render: options.output.render,
    },
    async execute(args, exec) {
      return options.execute(args && typeof args === 'object' ? args : {}, exec)
    },
  }
}

function renderStatus(value) {
  const lines = ['【外援工作台】']
  if (!value.installed) {
    lines.push('❌ ' + value.message)
    return textBlocks(lines.join('\n'))
  }
  lines.push('安装：' + (value.appDir || '—'))
  lines.push('数据：' + (value.dataDir || '—'))
  lines.push('Electron：' + (value.electron ? '已安装' : '未安装'))
  lines.push(
    '运行：' +
      (value.runningKnown === false
        ? '未知（当前平台不支持进程检查）'
        : value.running === true
          ? '运行中'
          : '未运行'),
  )
  if (value.version) lines.push('版本：' + value.version)
  if (value.message) lines.push('提示：' + value.message)
  lines.push('')
  lines.push('嵌入的网页（' + value.sites.length + ' 个）：')
  for (const site of value.sites) {
    const keyNote = site.header
      ? ' · 请求头 ' + site.header + (site.keySource === 'none' ? '（未设密钥）' : site.keySource === 'env' ? '（环境变量）' : '（本机已存）')
      : ''
    lines.push('  - ' + site.id + '｜' + site.name + '｜' + site.url + (site.group ? '｜' + site.group : '') + keyNote)
  }
  return textBlocks(lines.join('\n'))
}

function renderSites(value) {
  const lines = ['【外援工作台 · 站点】']
  if (!value.ok) {
    lines.push('❌ ' + value.message)
    return textBlocks(lines.join('\n'))
  }
  if (value.message) lines.push(value.message)
  if (!value.sites.length) {
    lines.push('（还没有站点）')
  } else {
    for (const site of value.sites) {
      lines.push('  - ' + site.id + '｜' + site.name + '｜' + site.url)
    }
  }
  return textBlocks(lines.join('\n'))
}

export function apply(ctx) {
  ctx.tools.register(
    makeTool({
      name: 'waiyuan_workbench_status',
      description:
        '检查外援工作台（一个窗口网格嵌入多个自定义网页的本地桌面工作台）是否已安装、Electron 运行体是否就绪、当前是否运行，并列出已嵌入的站点。启动或修改站点前先查一次。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: {
          type: 'object',
          properties: {
            installed: { type: 'boolean' },
            home: { type: 'string' },
            appDir: { type: 'string' },
            electron: { type: 'boolean' },
            running: { type: 'boolean' },
            runningKnown: { type: 'boolean' },
            dataDir: { type: 'string' },
            version: { type: 'string' },
            sites: { type: 'array', items: { type: 'object', additionalProperties: true } },
            message: { type: 'string' },
          },
          required: ['installed', 'sites'],
          additionalProperties: true,
        },
        render: (_args, value) => renderStatus(value),
      },
      async execute() {
        return statusResult()
      },
    }),
  )

  ctx.tools.register(
    makeTool({
      name: 'waiyuan_workbench_launch',
      description:
        '启动外援工作台桌面窗口（若已在运行则提示）。它只是网格浏览器壳，不会自动把任何材料发送到外部；把材料发到某个网页版 AI 前仍须按当前用户规则取得外发确认。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            already: { type: 'boolean' },
            running: { type: 'boolean' },
            message: { type: 'string' },
          },
          required: ['ok', 'message'],
          additionalProperties: true,
        },
        render: (_args, value) => textBlocks(value.message || (value.ok ? '已启动。' : '启动失败。')),
      },
      async execute() {
        return launchResult()
      },
    }),
  )

  ctx.tools.register(
    makeTool({
      name: 'waiyuan_workbench_sites',
      description:
        '管理外援工作台嵌入的网页：列出、新增或移除。只改本机站点配置，不发送任何材料。新增需要 name 与 url；可为该站配置请求头名称（密钥本身必须由用户在工作台设置里填写或通过环境变量提供，不要把密钥作为参数传来）。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'add', 'remove'],
            description: 'list（列出）｜add（新增）｜remove（移除）',
          },
          id: { type: 'string', description: 'remove 时要移除的站点 ID；add 时可省略，自动从域名生成' },
          name: { type: 'string', description: 'add：站点名称' },
          url: { type: 'string', description: 'add：http:// 或 https:// 网址' },
          group: { type: 'string', description: 'add：分组名（可省略）' },
          proxy: { type: 'string', enum: ['system', 'direct'], description: 'add：system（跟随系统代理，默认）｜direct（直连）' },
          header: { type: 'string', description: 'add：可选的请求头名称（如 Authorization）；密钥请让用户自行在工作台设置里填写' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            message: { type: 'string' },
            sites: { type: 'array', items: { type: 'object', additionalProperties: true } },
          },
          required: ['ok', 'sites'],
          additionalProperties: true,
        },
        render: (_args, value) => renderSites(value),
      },
      async execute(args) {
        const ctx = resolveContext()
        if (!ctx) {
          return {
            ok: false,
            message: '未找到已安装的外援工作台。请先运行安装器。',
            sites: [],
          }
        }
        try {
          const action = String(args.action || 'list').toLowerCase()
          const config = ctx.store.loadConfig(ctx.dataDir)
          const sites = config.sites
          if (action === 'list') {
            return { ok: true, sites: publicSites(ctx) }
          }
          if (action === 'add') {
            const nameValue = String(args.name || '').trim()
            const urlValue = String(args.url || '').trim()
            if (!nameValue || !urlValue) {
              return { ok: false, message: '新增站点需要 name 与 url。', sites: publicSites(ctx) }
            }
            const id = args.id
              ? String(args.id).trim().toLowerCase()
              : ctx.store.generateSiteId(urlValue, sites)
            const site = ctx.store.normalizeSite(
              {
                id,
                name: nameValue,
                url: urlValue,
                group: args.group || '',
                proxy: args.proxy || 'system',
                header: args.header || '',
              },
              new Set(sites.map((item) => item.id)),
            )
            ctx.store.saveConfig(ctx.dataDir, sites.concat([site]))
            const hint = site.header
              ? ' 该站请求头为 ' +
                site.header +
                '；密钥请由用户打开工作台「设置」填写，或使用环境变量 ' +
                ctx.store.envKeyName(site.id) +
                '。'
              : ''
            return {
              ok: true,
              message: '已新增站点 ' + site.id + '（' + site.name + '）。' + hint,
              sites: publicSites(ctx),
            }
          }
          if (action === 'remove') {
            const id = String(args.id || '').trim().toLowerCase()
            if (!id) return { ok: false, message: 'remove 需要 id。', sites: publicSites(ctx) }
            const next = sites.filter((site) => site.id !== id)
            if (next.length === sites.length) {
              return { ok: false, message: '没有这个站点：' + id, sites: publicSites(ctx) }
            }
            ctx.store.saveConfig(ctx.dataDir, next)
            return { ok: true, message: '已移除站点 ' + id + '。', sites: publicSites(ctx) }
          }
          return {
            ok: false,
            message: '未知 action：' + action + '（可用 list｜add｜remove）',
            sites: publicSites(ctx),
          }
        } catch (error) {
          return {
            ok: false,
            message: '操作失败：' + (error && error.message ? error.message : String(error)),
            sites: [],
          }
        }
      },
    }),
  )
}

export { inject, name }
