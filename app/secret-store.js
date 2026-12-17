'use strict'

// 站点自定义请求头密钥的本地存储。
// 密钥值用 Electron safeStorage 加密后再落盘；不写进 sites.json，也不进分享包。

const fs = require('node:fs')
const path = require('node:path')

function secretsPath(dir) {
  return path.join(dir, 'secrets.json')
}

function emptySecrets() {
  return { version: 1, keys: {} }
}

function loadSecrets(dir) {
  const file = secretsPath(dir)
  if (!fs.existsSync(file)) return emptySecrets()
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!raw || typeof raw !== 'object' || !raw.keys || typeof raw.keys !== 'object') return emptySecrets()
    return { version: 1, keys: raw.keys }
  } catch {
    return emptySecrets()
  }
}

function saveSecrets(dir, secrets) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = secretsPath(dir)
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
  fs.writeFileSync(tmp, JSON.stringify(secrets, null, 2) + '\n', { mode: 0o600 })
  fs.renameSync(tmp, file)
  try {
    fs.chmodSync(file, 0o600)
  } catch {}
}

function encryptSecret(safeStorage, plain) {
  if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
    throw new Error('本机安全存储不可用，请改用环境变量 WAIYUAN_KEY_<站点ID>')
  }
  return safeStorage.encryptString(String(plain)).toString('base64')
}

function decryptSecret(safeStorage, encoded) {
  if (!safeStorage || !safeStorage.isEncryptionAvailable() || !encoded) return ''
  try {
    return safeStorage.decryptString(Buffer.from(String(encoded), 'base64'))
  } catch {
    return ''
  }
}

module.exports = { loadSecrets, saveSecrets, encryptSecret, decryptSecret, secretsPath }
