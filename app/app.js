'use strict'

// 外援工作台（分享版）渲染进程
// 站点清单由主进程从本机 data/sites.json 读取；这里只负责网格、webview 与管理界面。

const K = { layout: 'wyw.layout', panels: 'wyw.panels', zoom: 'wyw.zoom' }
const grid = document.getElementById('grid')
const layoutBar = document.getElementById('layout')
const sitesBar = document.getElementById('sites')

let sites = []
let dataDir = ''
let configError = ''
let layout = 'g4'
let panels = []
let settingsOpen = false
let formMode = null
let editingId = null
let clearKeyFlag = false
let toastTimer = null

const byId = (id) => document.getElementById(id)
const read = (key, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(key))
    return value == null ? fallback : value
  } catch {
    return fallback
  }
}
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}
const siteOf = (id) => sites.find((site) => site.id === id)
const countOf = (mode) => ({ g1: 1, g2: 2, g4: 4, g6: 6, g8: 8 }[mode] || 4)
const zoomMap = () => read(K.zoom, {})
const zoomOf = (id) => {
  const value = zoomMap()[id]
  return typeof value === 'number' && value >= 0.5 && value <= 2 ? value : 1
}
const setZoomOf = (id, value) => {
  const map = zoomMap()
  map[id] = Math.min(2, Math.max(0.5, Math.round(value * 100) / 100))
  write(K.zoom, map)
  return map[id]
}

function toast(message) {
  const el = byId('toast')
  if (!el) return
  el.textContent = String(message || '')
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400)
}

const uaPlatform = (() => {
  const platform = (window.wb && window.wb.platform) || 'unknown'
  if (platform === 'darwin') return 'Macintosh; Intel Mac OS X 10_15_7'
  if (platform === 'win32') return 'Windows NT 10.0; Win64; x64'
  return 'X11; Linux x86_64'
})()
const UA = `Mozilla/5.0 (${uaPlatform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${
  (window.wb && window.wb.chromeVersion) || '130'
} Safari/537.36`

function normalizePanels() {
  panels = Array.isArray(panels) ? panels.filter((id) => siteOf(id)) : []
  const wanted = countOf(layout)
  for (const site of sites) {
    if (panels.length >= wanted) break
    if (!panels.includes(site.id)) panels.push(site.id)
  }
  if (panels.length > wanted) panels = panels.slice(0, wanted)
  write(K.panels, panels)
}

function applyLayout() {
  grid.className = layout
  if (settingsOpen) grid.classList.add('modal-open')
  layoutBar.querySelectorAll('button').forEach((button) => {
    button.classList.toggle('on', button.dataset.l === layout)
  })
  normalizePanels()
  if (layout === 'g1' && panels.length) {
    panels = [panels[0]]
    write(K.panels, panels)
  }
  render()
}

function render() {
  grid.textContent = ''
  if (!sites.length) {
    grid.appendChild(buildEmpty(
      '还没有可嵌入的网页',
      '打开右上角「设置」，添加你想嵌入的网站。',
    ))
    sitesBar.textContent = ''
    return
  }

  const wanted = countOf(layout)
  const visible = panels.slice(0, wanted)
  if (!visible.length) {
    grid.appendChild(buildEmpty('还没有格子', '打开右上角「设置」添加站点后，点这里重新载入。'))
    sitesBar.textContent = ''
    return
  }
  visible.forEach((siteId, index) => {
    grid.appendChild(buildPanel(index, siteId))
  })

  if (layout === 'g1') {
    sitesBar.textContent = ''
    sites.forEach((site) => {
      const button = document.createElement('button')
      button.textContent = site.name
      button.className = site.id === panels[0] ? 'on' : ''
      button.onclick = () => {
        panels[0] = site.id
        write(K.panels, panels)
        render()
      }
      sitesBar.appendChild(button)
    })
  } else {
    sitesBar.textContent = ''
  }
  setTimeout(syncRailOverflow, 0)
}

function buildEmpty(title, text) {
  const empty = document.createElement('div')
  empty.className = 'empty'
  const strong = document.createElement('b')
  strong.textContent = title
  const span = document.createElement('span')
  span.textContent = text
  const button = document.createElement('button')
  button.className = 'btn primary'
  button.textContent = '打开设置'
  button.onclick = openSettingsModal
  empty.append(strong, span, button)
  return empty
}

function buildPanel(index, siteId) {
  const site = siteOf(siteId) || sites[0]
  if (!site) return document.createElement('div')

  const panel = document.createElement('div')
  panel.className = 'panel' + (layout === 'g1' ? ' solo' : '')

  const head = document.createElement('div')
  head.className = 'ph'
  const dot = document.createElement('span')
  dot.className = 'dot'

  const picker = document.createElement('button')
  picker.className = 'pk'
  picker.type = 'button'
  picker.title = site.url + '\n点这里换这一格显示的站点'
  picker.textContent = site.name + ' ▾'

  const menu = document.createElement('div')
  menu.className = 'ph-menu'
  let lastGroup = null
  sites.forEach((option) => {
    const group = option.group || ''
    if (group && group !== lastGroup) {
      const heading = document.createElement('div')
      heading.className = 'grp'
      heading.textContent = group
      menu.appendChild(heading)
    }
    lastGroup = group

    const item = document.createElement('div')
    item.className = 'it' + (option.id === siteId ? ' on' : '')
    item.textContent = option.name
    item.onclick = (event) => {
      event.stopPropagation()
      panels[index] = option.id
      write(K.panels, panels)
      render()
    }
    menu.appendChild(item)
  })
  picker.onclick = (event) => {
    event.stopPropagation()
    const opened = menu.classList.contains('show')
    document.querySelectorAll('.ph-menu.show').forEach((el) => el.classList.remove('show'))
    if (!opened) {
      menu.classList.add('show')
      const close = () => menu.classList.remove('show')
      setTimeout(() => document.addEventListener('click', close, { once: true }), 0)
    }
  }

  const wrap = document.createElement('div')
  wrap.className = 'pw'

  let zoom = zoomOf(site.id)
  const zoomOut = document.createElement('button')
  zoomOut.className = 'zm'
  zoomOut.textContent = '－'
  zoomOut.title = '缩小这一格'
  const zoomValue = document.createElement('button')
  zoomValue.className = 'zm'
  zoomValue.title = '点一下恢复 100%'
  const zoomIn = document.createElement('button')
  zoomIn.className = 'zm'
  zoomIn.textContent = '＋'
  zoomIn.title = '放大这一格'
  const paintZoom = () => {
    zoomValue.textContent = Math.round(zoom * 100) + '%'
  }

  const webview = document.createElement('webview')
  webview.setAttribute('partition', 'persist:wyw-' + site.id)
  try {
    const dir = decodeURIComponent(location.pathname).replace(/\/index\.html$/, '')
    webview.setAttribute('preload', 'file://' + dir + '/guest-preload.js')
  } catch {}
  webview.setAttribute('useragent', UA)
  webview.setAttribute('allowpopups', 'false')

  const applyZoom = () => {
    try {
      webview.setZoomLevel(0)
      webview.setZoomFactor(zoom)
      setTimeout(() => {
        try {
          webview.setZoomFactor(zoom)
        } catch {}
      }, 120)
      setTimeout(() => {
        try {
          webview.setZoomFactor(zoom)
        } catch {}
      }, 600)
    } catch {}
  }

  let zoomToast = null
  const showZoomToast = () => {
    try {
      if (!zoomToast) {
        zoomToast = document.createElement('div')
        zoomToast.style.cssText =
          'position:absolute;right:12px;bottom:12px;z-index:70;padding:5px 10px;border-radius:8px;' +
          'background:rgba(0,0,0,.72);color:#fff;font-size:12px;pointer-events:none;transition:opacity .2s'
        wrap.appendChild(zoomToast)
      }
      zoomToast.textContent = Math.round(zoom * 100) + '%'
      zoomToast.style.opacity = '1'
      clearTimeout(showZoomToast.timer)
      showZoomToast.timer = setTimeout(() => {
        if (zoomToast) zoomToast.style.opacity = '0'
      }, 900)
    } catch {}
  }

  const changeZoom = (delta) => {
    if (delta === 'reset') zoom = 1
    else zoom = zoom + Number(delta)
    zoom = setZoomOf(site.id, zoom)
    paintZoom()
    applyZoom()
    showZoomToast()
  }
  zoomOut.onclick = (event) => {
    event.stopPropagation()
    changeZoom(-0.1)
  }
  zoomIn.onclick = (event) => {
    event.stopPropagation()
    changeZoom(0.1)
  }
  zoomValue.onclick = (event) => {
    event.stopPropagation()
    zoom = setZoomOf(site.id, 1)
    paintZoom()
    applyZoom()
  }
  paintZoom()

  const reload = document.createElement('button')
  reload.className = 'i'
  reload.textContent = '⟳'
  reload.title = '刷新这一格'
  const expand = document.createElement('button')
  expand.className = 'i'
  expand.textContent = '⤢'
  expand.title = layout === 'g1' ? '回到网格' : '放大这一格'
  const external = document.createElement('button')
  external.className = 'i'
  external.textContent = '↗'
  external.title = '用系统浏览器打开'

  head.append(dot, picker, zoomOut, zoomValue, zoomIn, reload, expand, external)

  const mask = document.createElement('div')
  mask.className = 'mask'
  mask.textContent = '正在打开 ' + site.name + ' …'
  wrap.append(webview, mask)

  const hideMask = () => {
    wrap.querySelector('.mask')?.remove()
  }
  const showMask = (text) => {
    let current = wrap.querySelector('.mask')
    if (!current) {
      current = document.createElement('div')
      current.className = 'mask'
      wrap.appendChild(current)
    }
    current.textContent = text
  }

  webview.addEventListener('ipc-message', (event) => {
    if (event.channel === 'wyw-zoom') changeZoom(event.args && event.args[0])
  })
  webview.addEventListener('dom-ready', applyZoom)
  let loadFailed = false
  webview.addEventListener('did-start-loading', () => {
    loadFailed = false
    dot.className = 'dot load'
    hideMask()
  })
  webview.addEventListener('did-stop-loading', () => {
    dot.className = loadFailed ? 'dot err' : 'dot on'
    applyZoom()
    if (!loadFailed) hideMask()
  })
  webview.addEventListener('page-title-updated', (event) => {
    picker.title = (event.title || site.name) + '\n' + site.url
  })

  let retries = 0
  webview.addEventListener('did-fail-load', (event) => {
    if (event.isMainFrame === false) return
    if (event.errorCode === -3) return
    if (event.errorCode === -21 && retries < 2) {
      retries++
      setTimeout(() => {
        try {
          webview.reload()
        } catch {}
      }, 1200 * retries)
      return
    }
    loadFailed = true
    dot.className = 'dot err'
    const description = event.errorDescription || String(event.errorCode)
    showMask('加载失败：' + description + '\n检查网络或该站的代理设置后，点 ⟳ 重试。')
  })

  webview.setAttribute('src', site.url)

  reload.onclick = () => {
    try {
      webview.reload()
    } catch {}
  }
  expand.onclick = () => {
    if (layout === 'g1') {
      layout = 'g4'
    } else {
      panels[0] = siteId
      layout = 'g1'
    }
    write(K.layout, layout)
    write(K.panels, panels)
    applyLayout()
  }
  external.onclick = () => window.wb?.openExternal(site.url)

  panel.append(head, menu, wrap)
  return panel
}

// ── 站点滑轨 ─────────────────────────────────────────────────────────────

function syncRailOverflow() {
  if (!sitesBar) return
  const overflow = sitesBar.scrollWidth - sitesBar.clientWidth > 2
  sitesBar.classList.toggle('overflow', overflow)
}

function setupSitesRail() {
  const rail = sitesBar
  if (!rail) return
  rail.addEventListener(
    'wheel',
    (event) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      event.preventDefault()
      rail.scrollLeft += event.deltaY
    },
    { passive: false },
  )
  let drag = null
  rail.addEventListener('pointerdown', (event) => {
    drag = { x: event.clientX, left: rail.scrollLeft }
  })
  rail.addEventListener('pointermove', (event) => {
    if (!drag) return
    const delta = event.clientX - drag.x
    if (Math.abs(delta) > 3) rail.scrollLeft = drag.left - delta
  })
  rail.addEventListener('pointerup', () => {
    drag = null
  })
  rail.addEventListener('pointercancel', () => {
    drag = null
  })
  window.addEventListener('resize', syncRailOverflow)
  try {
    new ResizeObserver(syncRailOverflow).observe(rail)
  } catch {}
  syncRailOverflow()
}

// ── 设置界面 ─────────────────────────────────────────────────────────────

const badge = (text, kind) => {
  const el = document.createElement('span')
  el.className = 'badge' + (kind ? ' ' + kind : '')
  el.textContent = text
  return el
}

function actionButton(label, title, onClick, extra) {
  const button = document.createElement('button')
  button.className = 'btn small' + (extra ? ' ' + extra : '')
  button.textContent = label
  button.title = title || label
  button.onclick = onClick
  return button
}

function renderSiteList() {
  const list = byId('siteList')
  if (!list) return
  list.textContent = ''
  if (!sites.length) {
    const empty = document.createElement('div')
    empty.className = 'empty-list'
    empty.textContent = '还没有站点。点「新增站点」添加一个网页。'
    list.appendChild(empty)
    return
  }

  sites.forEach((site, index) => {
    const row = document.createElement('div')
    row.className = 'site-row'

    const info = document.createElement('div')
    info.className = 'info'
    const name = document.createElement('div')
    name.className = 'name'
    name.textContent = site.name
    const url = document.createElement('div')
    url.className = 'url'
    url.textContent = site.url
    url.title = site.url
    const meta = document.createElement('div')
    meta.className = 'meta'
    if (site.group) meta.appendChild(badge(site.group))
    meta.appendChild(badge(site.proxy === 'direct' ? '直连' : '跟随系统代理'))
    if (site.header) {
      meta.appendChild(
        badge(
          site.hasKey
            ? '密钥：' + (site.keySource === 'env' ? '环境变量' : '本机已存')
            : '密钥：未设置',
          site.hasKey ? 'on' : 'warn',
        ),
      )
    }
    info.append(name, url, meta)

    const actions = document.createElement('div')
    actions.className = 'actions'
    if (index > 0) {
      actions.appendChild(actionButton('↑', '上移', () => moveSite(index, -1)))
    }
    if (index < sites.length - 1) {
      actions.appendChild(actionButton('↓', '下移', () => moveSite(index, 1)))
    }
    actions.appendChild(actionButton('编辑', '编辑站点', () => openSiteForm(site, 'edit')))
    actions.appendChild(
      actionButton('清登录', '清除这个站点在本机的登录状态', () => clearSiteLogin(site)),
    )
    actions.appendChild(actionButton('删除', '删除站点', () => deleteSite(site), 'danger-ghost'))

    row.append(info, actions)
    list.appendChild(row)
  })
}

function updateDataDir() {
  const el = byId('dataDirText')
  if (el) el.textContent = dataDir || '（尚未取得）'
}

function openSettingsModal() {
  settingsOpen = true
  byId('settings').classList.add('show')
  byId('settings').setAttribute('aria-hidden', 'false')
  grid.classList.add('modal-open')
  hideSiteForm()
  renderSiteList()
  updateDataDir()
  refreshFromMain()
}

function closeSettingsModal() {
  settingsOpen = false
  hideSiteForm()
  byId('settings').classList.remove('show')
  byId('settings').setAttribute('aria-hidden', 'true')
  grid.classList.remove('modal-open')
}

function hideSiteForm() {
  const form = byId('siteForm')
  if (form) form.hidden = true
  formMode = null
  editingId = null
  clearKeyFlag = false
  const keyInput = byId('fKey')
  if (keyInput) keyInput.value = ''
}

function openSiteForm(site, mode) {
  formMode = mode
  editingId = site ? site.id : null
  clearKeyFlag = false
  byId('siteFormTitle').textContent = mode === 'edit' ? '编辑站点' : '新增站点'
  byId('fName').value = site ? site.name : ''
  byId('fUrl').value = site ? site.url : ''
  byId('fGroup').value = site ? site.group || '' : ''
  byId('fProxy').value = site ? site.proxy || 'system' : 'system'
  byId('fId').value = site ? site.id : '保存时自动生成'
  byId('fHeader').value = site ? site.header || '' : ''
  const keyInput = byId('fKey')
  keyInput.value = ''
  keyInput.placeholder =
    site && site.keySource === 'env'
      ? '由环境变量 ' + site.envKey + ' 提供（优先于本机已存）'
      : site && site.keySource === 'stored'
        ? '已保存，不回显；留空保持不变'
        : '可选；不填则不加请求头'
  const clearButton = byId('siteClearKey')
  clearButton.style.display = site && site.keySource === 'stored' ? '' : 'none'
  clearButton.textContent = '清除已存密钥'
  byId('fHint').textContent =
    '请求头与密钥是可选的：需要向该网站发送自定义请求头的页面才填。密钥保存在本机安全存储中，' +
    '不写进配置文件，也不进入分享包；也可以用环境变量 WAIYUAN_KEY_<站点ID> 注入，此时环境变量优先。'
  byId('siteForm').hidden = false
  byId('fName').focus()
}

async function saveSitesToMain(nextSites, options = {}) {
  const result = await window.wb.saveSites({
    sites: nextSites.map((site) => ({
      id: site.id,
      name: site.name,
      url: site.url,
      group: site.group || '',
      proxy: site.proxy || 'system',
      header: site.header || '',
    })),
    pendingKeys: options.pendingKeys || {},
    clearKeys: options.clearKeys || [],
  })
  if (!result || !result.ok) throw new Error((result && result.error) || '保存失败')
  sites = Array.isArray(result.sites) ? result.sites : []
  dataDir = result.dataDir || dataDir
  configError = result.configError || ''
  normalizePanels()
  applyLayout()
  if (settingsOpen) {
    renderSiteList()
    updateDataDir()
  }
  return result
}

function makeNewSiteId(url) {
  let base = 'site'
  try {
    base = new URL(url).hostname
      .toLowerCase()
      .replace(/^www\./, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  } catch {}
  if (!/^[a-z0-9]/.test(base)) base = 'site'
  base = base.slice(0, 24)
  let id = base
  let counter = 2
  while (sites.some((site) => site.id === id)) {
    id = base + '-' + counter
    counter++
  }
  return id
}

async function saveSiteForm() {
  const name = byId('fName').value.trim() || '未命名站点'
  const url = byId('fUrl').value.trim()
  const group = byId('fGroup').value.trim()
  const proxy = byId('fProxy').value
  const header = byId('fHeader').value.trim()
  const keyValue = byId('fKey').value

  if (!/^https?:\/\//i.test(url)) {
    toast('网址要以 http:// 或 https:// 开头')
    return
  }
  if ((keyValue || clearKeyFlag) && !header) {
    toast('要设置或清除密钥，请先填写请求头名称')
    return
  }

  const id = editingId || makeNewSiteId(url)
  const nextSite = { id, name, url, group, proxy, header }
  const nextSites = sites.slice()
  if (editingId) {
    const at = nextSites.findIndex((site) => site.id === editingId)
    if (at >= 0) nextSites[at] = Object.assign({}, nextSites[at], nextSite)
    else nextSites.push(nextSite)
  } else {
    nextSites.push(nextSite)
  }

  try {
    await saveSitesToMain(nextSites, {
      pendingKeys: keyValue ? { [id]: keyValue } : {},
      clearKeys: clearKeyFlag ? [id] : [],
    })
    const wasEdit = !!editingId
    hideSiteForm()
    toast(wasEdit ? '站点已更新' : '站点已添加')
  } catch (error) {
    toast('保存失败：' + error.message)
  }
}

async function moveSite(index, delta) {
  const target = index + delta
  if (target < 0 || target >= sites.length) return
  const nextSites = sites.slice()
  const temp = nextSites[index]
  nextSites[index] = nextSites[target]
  nextSites[target] = temp
  try {
    await saveSitesToMain(nextSites)
  } catch (error) {
    toast('调整顺序失败：' + error.message)
  }
}

async function deleteSite(site) {
  if (!window.confirm('删除站点「' + site.name + '」？\n只删除工作台里的这条站点配置，不会删除已打开的网页数据。')) return
  const nextSites = sites.filter((item) => item.id !== site.id)
  try {
    await saveSitesToMain(nextSites, { clearKeys: [site.id] })
    if (editingId === site.id) hideSiteForm()
    toast('站点已删除')
  } catch (error) {
    toast('删除失败：' + error.message)
  }
}

async function clearSiteLogin(site) {
  try {
    const result = await window.wb.clearSiteData(site.id)
    if (!result || !result.ok) throw new Error((result && result.error) || '清除失败')
    applyLayout()
    toast('已清除「' + site.name + '」的本机登录态')
  } catch (error) {
    toast('清除登录态失败：' + error.message)
  }
}

async function clearAllLogins() {
  if (!window.confirm('清除所有站点在本机的登录状态？\n站点配置和已保存的请求头密钥不会受影响。')) return
  try {
    const result = await window.wb.clearSiteData(null)
    if (!result || !result.ok) throw new Error((result && result.error) || '清除失败')
    applyLayout()
    toast('已清除全部登录态')
  } catch (error) {
    toast('清除失败：' + error.message)
  }
}

async function resetSites() {
  if (!window.confirm('恢复默认站点列表？\n自定义站点会被移除，默认站点配置会恢复。')) return
  try {
    const result = await window.wb.resetSites()
    if (!result || !result.ok) throw new Error((result && result.error) || '恢复失败')
    sites = Array.isArray(result.sites) ? result.sites : []
    dataDir = result.dataDir || dataDir
    configError = result.configError || ''
    hideSiteForm()
    normalizePanels()
    applyLayout()
    renderSiteList()
    updateDataDir()
    toast('已恢复默认站点')
  } catch (error) {
    toast('恢复失败：' + error.message)
  }
}

async function reloadSitesFromDisk() {
  try {
    const result = await window.wb.reloadSites()
    if (!result || result.ok === false) throw new Error((result && result.error) || '读取失败')
    sites = Array.isArray(result.sites) ? result.sites : []
    dataDir = result.dataDir || dataDir
    configError = result.configError || ''
    hideSiteForm()
    normalizePanels()
    applyLayout()
    renderSiteList()
    updateDataDir()
    toast('已从配置文件重新载入')
  } catch (error) {
    toast('重新载入失败：' + error.message)
  }
}

async function refreshFromMain() {
  try {
    const result = await window.wb.getSites()
    if (!result || result.ok === false) throw new Error((result && result.error) || '读取失败')
    sites = Array.isArray(result.sites) ? result.sites : []
    dataDir = result.dataDir || dataDir
    configError = result.configError || ''
    normalizePanels()
    applyLayout()
    if (settingsOpen) {
      renderSiteList()
      updateDataDir()
    }
  } catch (error) {
    if (settingsOpen) toast('读取失败：' + error.message)
  }
}

async function openDataDirectory() {
  try {
    const result = await window.wb.openDataDir()
    if (result && !result.ok) throw new Error(result.error || '打开失败')
  } catch (error) {
    toast('打开数据目录失败：' + error.message)
  }
}

function bindUi() {
  layoutBar.querySelectorAll('button').forEach((button) => {
    button.onclick = () => {
      layout = button.dataset.l
      write(K.layout, layout)
      applyLayout()
    }
  })

  byId('openSettings').onclick = openSettingsModal
  byId('settingsClose').onclick = closeSettingsModal
  byId('settings').addEventListener('click', (event) => {
    if (event.target === byId('settings')) closeSettingsModal()
  })
  byId('addSite').onclick = () => openSiteForm(null, 'add')
  byId('siteCancel').onclick = hideSiteForm
  byId('siteSave').onclick = saveSiteForm
  byId('siteClearKey').onclick = () => {
    clearKeyFlag = !clearKeyFlag
    byId('siteClearKey').textContent = clearKeyFlag ? '保存后清除（点此取消）' : '清除已存密钥'
  }
  byId('openDataDir').onclick = openDataDirectory
  byId('clearAllData').onclick = clearAllLogins
  byId('reloadConfig').onclick = reloadSitesFromDisk
  byId('resetSites').onclick = resetSites

  byId('openChrome').onclick = () => {
    const site = siteOf(panels[0])
    if (site) window.wb?.openExternal(site.url)
  }
  byId('reloadAll').onclick = () => {
    document.querySelectorAll('webview').forEach((webview) => {
      try {
        webview.reload()
      } catch {}
    })
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    if (!byId('siteForm').hidden) hideSiteForm()
    else if (settingsOpen) closeSettingsModal()
  })
}

async function init() {
  const platform = (window.wb && window.wb.platform) || 'unknown'
  document.body.classList.add('platform-' + platform)
  const savedLayout = read(K.layout, 'g4')
  layout = ['g1', 'g2', 'g4', 'g6', 'g8'].includes(savedLayout) ? savedLayout : 'g4'
  panels = read(K.panels, [])
  if (!Array.isArray(panels)) panels = []

  bindUi()
  setupSitesRail()

  if (!window.wb) {
    grid.appendChild(buildEmpty('无法读取配置', '这个界面需要在桌面应用里运行。'))
    return
  }

  try {
    await loadSites()
    applyLayout()
    if (configError) toast('配置文件有问题：' + configError)
  } catch (error) {
    applyLayout()
    toast('读取配置失败：' + error.message)
  }

  window.wb.onSitesChanged?.(async () => {
    await refreshFromMain()
    toast('站点配置已从文件更新')
  })
  window.wb.onSitesError?.((message) => {
    configError = message
    toast('配置文件错误：' + message)
  })
  window.wb.onOpenSettings?.(() => openSettingsModal())
}

async function loadSites() {
  const result = await window.wb.getSites()
  if (!result || result.ok === false) throw new Error((result && result.error) || '读取站点配置失败')
  sites = Array.isArray(result.sites) ? result.sites : []
  dataDir = result.dataDir || ''
  configError = result.configError || ''
  normalizePanels()
}

window.addEventListener('DOMContentLoaded', init)
