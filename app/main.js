'use strict'

// 外援工作台（分享版）主进程
// - 窗口 + 多 webview 网格由渲染进程负责
// - 本文件负责：站点配置读写、密钥安全存储与请求头注入、登录态落盘、外链处理
// - 不包含任何预置凭证、预置密钥或机构专用入口

const {
  app,
  BrowserWindow,
  shell,
  ipcMain,
  session,
  safeStorage,
  Menu,
} = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const configStore = require('./config-store')
const secretStore = require('./secret-store')

const DATA_DIR = configStore.ensureDataDir()
const SITES_FILE = configStore.configPath(DATA_DIR)
const SNAP_DIR = path.join(DATA_DIR, 'cookie-snapshots')
const STATE_FILE = path.join(DATA_DIR, 'window.json')

app.setName('外援工作台')
app.setPath('userData', DATA_DIR)
try {
  app.setPath('sessionData', DATA_DIR)
} catch {}

let win = null
let config = configStore.defaultConfig()
let configError = ''
let secrets = secretStore.loadSecrets(DATA_DIR)
let lastSitesSerialized = ''
let lastConfiguredIds = new Set()

function partitionOf(id) {
  return 'persist:wyw-' + id
}

function snapshotPath(id) {
  return path.join(SNAP_DIR, 'persist_wyw_' + id + '.json')
}

function readWindowState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
  } catch {
    return {}
  }
}

function saveWindowState(state) {
  try {
    configStore.writeJsonFile(STATE_FILE, state, 0o600)
  } catch {}
}

function resolveSiteKey(site) {
  if (!site || !site.header) return null
  const envName = configStore.envKeyName(site.id)
  const envValue = process.env[envName]
  if (envValue) return { value: envValue, source: 'env' }
  const rec = secrets && secrets.keys ? secrets.keys[site.id] : null
  if (rec && rec.data) {
    const value = secretStore.decryptSecret(safeStorage, rec.data)
    if (value) return { value, source: 'stored' }
  }
  return null
}

function publicSiteList() {
  return {
    ok: true,
    sites: config.sites.map((site) => {
      const resolved = resolveSiteKey(site)
      return {
        ...site,
        hasKey: !!resolved,
        keySource: resolved ? resolved.source : 'none',
        envKey: configStore.envKeyName(site.id),
      }
    }),
    dataDir: DATA_DIR,
    homeDir: configStore.homeDir(),
    configError: configError || '',
    version: app.getVersion(),
  }
}

function log(message) {
  try {
    console.log('[waiyuan] ' + message)
  } catch {}
}

// ── 登录态落盘 ───────────────────────────────────────────────────────────
// 每个站点一个 persist 分区。Electron 退出时可能丢会话级 cookie，所以再加一层
// 本地快照（仍在用户本机 data 目录，不随分享包分发）。

function cookieUrl(cookie) {
  const host = String(cookie.domain || '').replace(/^\./, '')
  const scheme = cookie.secure ? 'https://' : 'http://'
  const pathname = cookie.path && cookie.path.startsWith('/') ? cookie.path : '/'
  return scheme + host + pathname
}

async function snapshotCookies() {
  try {
    fs.mkdirSync(SNAP_DIR, { recursive: true, mode: 0o700 })
  } catch {}
  for (const site of config.sites) {
    try {
      const ses = session.fromPartition(partitionOf(site.id))
      const list = await ses.cookies.get({})
      const file = snapshotPath(site.id)
      if (!list || !list.length) {
        try {
          fs.unlinkSync(file)
        } catch {}
        continue
      }
      const out = list.map((cookie) => ({
        name: cookie.name,
        value: cookie.value,
        domain: cookie.domain,
        path: cookie.path,
        secure: !!cookie.secure,
        httpOnly: !!cookie.httpOnly,
        expirationDate:
          typeof cookie.expirationDate === 'number' ? cookie.expirationDate : undefined,
        sameSite: cookie.sameSite || 'unspecified',
      }))
      fs.writeFileSync(file, JSON.stringify(out), { mode: 0o600 })
      await ses.cookies.flushStore()
      if (typeof ses.flushStorageData === 'function') ses.flushStorageData()
    } catch {}
  }
}

async function restoreCookies() {
  for (const site of config.sites) {
    const file = snapshotPath(site.id)
    if (!fs.existsSync(file)) continue
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'))
      const ses = session.fromPartition(partitionOf(site.id))
      for (const cookie of list) {
        if (!cookie || !cookie.name || !cookie.domain) continue
        const url = cookieUrl(cookie)
        const domain = String(cookie.domain).replace(/^\./, '')
        try {
          await ses.cookies.remove(url, cookie.name).catch(() => {})
          await ses.cookies.set({
            url,
            name: cookie.name,
            value: cookie.value || '',
            domain,
            path: cookie.path || '/',
            secure: !!cookie.secure,
            httpOnly: !!cookie.httpOnly,
            expirationDate:
              cookie.expirationDate || Math.floor(Date.now() / 1000) + 90 * 24 * 3600,
            sameSite: cookie.sameSite || 'unspecified',
          })
        } catch {}
      }
      await ses.cookies.flushStore()
    } catch (e) {
      log('restore cookies failed for ' + site.id + ': ' + String((e && e.message) || e))
    }
  }
}

// ── 网络策略：按站点设置代理与可选请求头密钥 ─────────────────────────────

async function configureSiteNetwork(site) {
  const ses = session.fromPartition(partitionOf(site.id))
  try {
    await ses.setProxy({ mode: site.proxy === 'direct' ? 'direct' : 'system' })
  } catch (e) {
    log('setProxy failed for ' + site.id + ': ' + String((e && e.message) || e))
  }

  try {
    const resolved = resolveSiteKey(site)
    if (resolved && site.header) {
      const origin = configStore.originOf(site.url)
      if (origin) {
        ses.webRequest.onBeforeSendHeaders({ urls: [origin + '/*'] }, (details, callback) => {
          const headers = Object.assign({}, details.requestHeaders, {
            [site.header]: resolved.value,
          })
          callback({ requestHeaders: headers })
        })
        return
      }
    }
    try {
      ses.webRequest.onBeforeSendHeaders(null)
    } catch {
      try {
        ses.webRequest.onBeforeSendHeaders((details, callback) => {
          callback({ requestHeaders: details.requestHeaders })
        })
      } catch {}
    }
  } catch (e) {
    log('header setup failed for ' + site.id + ': ' + String((e && e.message) || e))
  }
}

async function configureAllSites() {
  const currentIds = new Set(config.sites.map((site) => site.id))
  for (const id of lastConfiguredIds) {
    if (currentIds.has(id)) continue
    try {
      const ses = session.fromPartition(partitionOf(id))
      try {
        ses.webRequest.onBeforeSendHeaders(null)
      } catch {}
    } catch {}
  }
  lastConfiguredIds = currentIds
  await Promise.all(config.sites.map((site) => configureSiteNetwork(site)))
}

function readConfigFromDisk() {
  try {
    const next = configStore.loadConfig(DATA_DIR)
    const serialized = JSON.stringify(next.sites)
    if (serialized === lastSitesSerialized) return false
    config = next
    configError = ''
    lastSitesSerialized = serialized
    configureAllSites().catch(() => {})
    if (win && !win.isDestroyed()) win.webContents.send('sites-changed')
    return true
  } catch (e) {
    configError = String((e && e.message) || e)
    if (win && !win.isDestroyed()) win.webContents.send('sites-error', configError)
    return false
  }
}

async function clearSiteData(siteId) {
  const ids = siteId
    ? [siteId]
    : config.sites.map((site) => site.id)
  for (const id of ids) {
    if (!configStore.SITE_ID_RE.test(id)) continue
    try {
      const ses = session.fromPartition(partitionOf(id))
      await ses.clearStorageData()
      await ses.clearCache()
      if (typeof ses.clearHostResolverCache === 'function') ses.clearHostResolverCache()
      if (typeof ses.closeAllConnections === 'function') ses.closeAllConnections()
    } catch {}
    try {
      fs.unlinkSync(snapshotPath(id))
    } catch {}
  }
}

function buildMenu() {
  const isMac = process.platform === 'darwin'
  const template = []
  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        {
          label: '设置…',
          accelerator: 'Cmd+,',
          click: () => {
            if (win && !win.isDestroyed()) win.webContents.send('open-settings')
          },
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    })
  }

  template.push({
    label: '编辑',
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'selectAll' },
    ],
  })

  template.push({
    label: '窗口',
    submenu: isMac
      ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
      : [{ role: 'minimize' }, { role: 'close' }],
  })

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow() {
  const st = readWindowState()
  win = new BrowserWindow({
    width: st.width || 1440,
    height: st.height || 900,
    x: st.x,
    y: st.y,
    minWidth: 820,
    minHeight: 540,
    title: '外援工作台',
    backgroundColor: '#161617',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  })
  win.loadFile(path.join(__dirname, 'index.html'))
  win.on('close', () => {
    try {
      const bounds = win.getBounds()
      saveWindowState({
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
      })
    } catch {}
  })
  win.on('closed', () => {
    win = null
  })
  return win
}

// ── IPC ──────────────────────────────────────────────────────────────────

ipcMain.handle('sites:list', async () => publicSiteList())

ipcMain.handle('sites:save', async (_event, payload) => {
  try {
    const input = payload && typeof payload === 'object' ? payload : {}
    if (!Array.isArray(input.sites)) throw new Error('sites 必须是数组')
    const nextConfig = { version: configStore.CONFIG_VERSION, sites: input.sites }
    const normalized = configStore.normalizeSites(nextConfig.sites)
    const nextIds = new Set(normalized.map((site) => site.id))

    const pendingKeys = input.pendingKeys && typeof input.pendingKeys === 'object' ? input.pendingKeys : {}
    const clearKeys = Array.isArray(input.clearKeys) ? input.clearKeys : []
    const nextSecrets = { version: 1, keys: Object.assign({}, secrets.keys) }

    const encrypted = {}
    for (const [id, key] of Object.entries(pendingKeys)) {
      if (!nextIds.has(id)) continue
      if (typeof key !== 'string' || key === '') continue
      const site = normalized.find((item) => item.id === id)
      if (!site || !site.header) throw new Error('要保存密钥，请先填写请求头名称')
      encrypted[id] = secretStore.encryptSecret(safeStorage, key)
    }

    for (const id of clearKeys) {
      if (typeof id === 'string') delete nextSecrets.keys[id]
    }
    for (const [id, data] of Object.entries(encrypted)) {
      nextSecrets.keys[id] = { data, updatedAt: new Date().toISOString() }
    }

    const headersById = new Map(normalized.map((site) => [site.id, site.header]))
    for (const id of Object.keys(nextSecrets.keys)) {
      if (!nextIds.has(id) || !headersById.get(id)) delete nextSecrets.keys[id]
    }

    config = configStore.saveConfig(DATA_DIR, normalized)
    secrets = nextSecrets
    secretStore.saveSecrets(DATA_DIR, secrets)
    configError = ''
    lastSitesSerialized = JSON.stringify(config.sites)
    await configureAllSites()
    return publicSiteList()
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) }
  }
})

ipcMain.handle('sites:reset', async () => {
  try {
    const next = configStore.defaultConfig()
    const nextIds = new Set(next.sites.map((site) => site.id))
    const keptKeys = {}
    for (const [id, value] of Object.entries(secrets.keys)) {
      if (nextIds.has(id)) keptKeys[id] = value
    }
    config = configStore.saveConfig(DATA_DIR, next.sites)
    secrets = { version: 1, keys: keptKeys }
    secretStore.saveSecrets(DATA_DIR, secrets)
    configError = ''
    lastSitesSerialized = JSON.stringify(config.sites)
    await configureAllSites()
    return publicSiteList()
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) }
  }
})

ipcMain.handle('sites:clear-data', async (_event, siteId) => {
  try {
    const id = typeof siteId === 'string' && siteId ? siteId : null
    await clearSiteData(id)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) }
  }
})

ipcMain.handle('sites:reload', async () => {
  readConfigFromDisk()
  return publicSiteList()
})

ipcMain.handle('open-external', async (_event, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    await shell.openExternal(url)
  }
})

ipcMain.handle('open-data-dir', async () => {
  const result = await shell.openPath(DATA_DIR)
  return { ok: !result, error: result || '' }
})

// ── 生命周期 ──────────────────────────────────────────────────────────────

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })

  app.on('web-contents-created', (_event, contents) => {
    try {
      if (contents.getType && contents.getType() === 'webview') {
        contents.setVisualZoomLevelLimits(1, 5)
        contents.on('zoom-changed', (event) => {
          try {
            event.preventDefault && event.preventDefault()
          } catch {}
        })
      }
    } catch {}
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url)
      return { action: 'deny' }
    })
  })

  app.whenReady().then(async () => {
    try {
      config = configStore.loadConfig(DATA_DIR)
      configError = ''
    } catch (e) {
      configError = String((e && e.message) || e)
      config = configStore.defaultConfig()
      try {
        if (fs.existsSync(SITES_FILE)) {
          fs.copyFileSync(SITES_FILE, SITES_FILE + '.bad-' + Date.now())
        }
        configStore.saveConfig(DATA_DIR, config.sites)
      } catch {}
    }
    lastSitesSerialized = JSON.stringify(config.sites)
    secrets = secretStore.loadSecrets(DATA_DIR)

    await configureAllSites()
    await restoreCookies()
    buildMenu()
    createWindow()

    try {
      fs.watchFile(SITES_FILE, { interval: 1000 }, () => {
        readConfigFromDisk()
      })
    } catch {}

    setInterval(() => {
      snapshotCookies().catch(() => {})
    }, 10000)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    snapshotCookies().finally(() => {
      if (process.platform !== 'darwin') app.quit()
    })
  })

  let quitting = false
  app.on('before-quit', (event) => {
    if (quitting) return
    quitting = true
    event.preventDefault()
    snapshotCookies()
      .catch(() => {})
      .finally(() => app.quit())
  })

  app.on('will-quit', () => {
    try {
      fs.unwatchFile(SITES_FILE)
    } catch {}
  })
}
