// 每个网页格子的预加载：接住 Ctrl/⌘ + 滚轮与 ⌘± / ⌘0，回传给外壳调整这一格的缩放。
const { ipcRenderer } = require('electron')

const send = (delta) => {
  try {
    ipcRenderer.sendToHost('wyw-zoom', delta)
  } catch {}
}

window.addEventListener(
  'wheel',
  (event) => {
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    send(event.deltaY > 0 ? -0.1 : 0.1)
  },
  { passive: false, capture: true },
)

window.addEventListener(
  'keydown',
  (event) => {
    if (!event.ctrlKey && !event.metaKey) return
    const key = event.key
    if (key === '=' || key === '+') {
      event.preventDefault()
      send(0.1)
    } else if (key === '-' || key === '_') {
      event.preventDefault()
      send(-0.1)
    } else if (key === '0') {
      event.preventDefault()
      send('reset')
    }
  },
  true,
)
