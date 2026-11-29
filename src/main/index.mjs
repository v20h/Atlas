import { app, BrowserWindow, dialog, ipcMain, nativeImage, protocol, session, shell } from 'electron'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Store } from './store.mjs'
import { postcodeResolver } from './geography.mjs'
import { commitImport, preview, readWorkbook } from './excel.mjs'
import { createBackup, restoreBackup } from './backup.mjs'
import { synchronize } from './website.mjs'
import { fields, validEmail } from './domain.mjs'

const appUrl = 'atlas://app/'
const root = fileURLToPath(new URL('../../', import.meta.url))
const dist = resolve(root, 'dist')
const extensions = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.geojson': 'application/geo+json' }
const attributionLinks = {
  natural: 'https://www.naturalearthdata.com/',
  osm: 'https://www.openstreetmap.org/copyright',
  bkg: 'https://www.bkg.bund.de/',
  license: 'https://www.govdata.de/dl-de/by-2-0',
  ccby: 'https://creativecommons.org/licenses/by/4.0/',
  bkgSources: 'https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg_nuts.pdf',
  basemap: 'https://basemap.de/produkte-und-dienste/web-raster/',
  geonames: 'https://www.geonames.org/'
}
const tileRequest = [
  /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/,
  /^https:\/\/sgx\.geodatenzentrum\.de\/wmts_basemapde\/tile\/1\.0\.0\/de_basemapde_web_raster_(?:farbe|grau)\/default\/GLOBAL_WEBMERCATOR\/\d+\/\d+\/\d+\.png$/
]
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i
const fallback = 'Atlas konnte die Aktion nicht abschließen. Prüfen Sie den verfügbaren Speicherplatz und versuchen Sie es erneut.'
let window, store, dataDir, backupDir, excel, restoreSource, syncController, screenshot, exclusive = false

app.setName('Atlas')
protocol.registerSchemesAsPrivileged([{ scheme: 'atlas', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])

const dateKey = () => new Date().toISOString().replace(/[:.]/g, '-')
const safetyBackup = reason => createBackup(store, join(backupDir, `Atlas-${reason}-${dateKey()}.atlas-backup`), dataDir)
const checkId = value => {
  if (typeof value !== 'string' || !uuid.test(value)) throw new Error('Das Profil konnte nicht gefunden werden.')
  return value
}
function rejectBusy() {
  if (exclusive) throw new Error('Bitte warten Sie, bis der laufende Vorgang abgeschlossen ist.')
}
async function lock(callback) {
  rejectBusy()
  if (syncController) throw new Error('Bitte schließen Sie zuerst die Profilbild-Aktualisierung ab.')
  exclusive = true
  try { return await callback() } finally { exclusive = false }
}

function register(name, run) {
  ipcMain.handle(`atlas:${name}`, async (event, input) => {
    if (event.sender !== window?.webContents || event.senderFrame?.url !== appUrl) return { ok: false, error: 'Ungültige Anfrage.' }
    try { return { ok: true, value: await run(input) } } catch (error) {
      const safe = error?.constructor === Error && !error.code && typeof error.message === 'string' &&
        /^(Atlas |Bitte |Die |Das |Der |Dieses |Diese |Es |Vor- |Ein |Im |Bei |Unbekannte )/.test(error.message)
      return { ok: false, error: safe ? error.message : fallback }
    }
  })
}
function profilePayload(input) {
  if (!input || typeof input !== 'object' || fields.some(key => typeof input[key] !== 'string') ||
      (input.notes !== undefined && (typeof input.notes !== 'string' || input.notes.length > 20000))) {
    throw new Error('Die Profildaten sind ungültig.')
  }
  return Object.fromEntries([...fields, 'notes'].map(key => [key, input[key]]))
}

function handlePreferences(input) {
  rejectBusy()
  const clean = {}
  for (const key of ['collapsed', 'heat', 'boundaries']) if (typeof input?.[key] === 'boolean') clean[key] = input[key]
  if (['minimal', 'osm', 'basemap'].includes(input?.provider)) clean.provider = input.provider
  const view = input?.view
  if (Array.isArray(view) && view.length === 3 && view.every(Number.isFinite) &&
      Math.abs(view[0]) <= 85 && Math.abs(view[1]) <= 180 && view[2] >= 4 && view[2] <= 19) clean.view = view
  store.transaction(() => { for (const [key, value] of Object.entries(clean)) store.setting(key, value) })
}

async function openFile(title, extensions) {
  const result = await dialog.showOpenDialog(window, { title, properties: ['openFile'], filters: [{ name: title, extensions }] })
  return result.canceled ? null : result.filePaths[0]
}
async function saveFile(title, extension, name) {
  const result = await dialog.showSaveDialog(window, { title, defaultPath: name, filters: [{ name: title, extensions: [extension] }] })
  if (result.canceled || !result.filePath) return null
  return extname(result.filePath).toLowerCase() === '.' + extension ? result.filePath : result.filePath + '.' + extension
}
function importPlan(input) {
  if (!excel) throw new Error('Bitte wählen Sie zuerst eine Excel-Datei aus.')
  return preview(excel.find(sheet => sheet.id === input?.sheet), input?.header, input?.mapping, store.list())
}

function setupIpc() {
  register('load', () => ({ people: store.list(), settings: store.settings(), version: app.getVersion() }))
  register('save', input => {
    rejectBusy()
    const id = input?.id ? checkId(input.id) : null
    return store.transaction(() => store.save(profilePayload(input?.profile), id))
  })
  register('state', input => { rejectBusy(); store.state(checkId(input?.id), input?.action) })
  register('position', input => { rejectBusy(); return store.position(checkId(input?.id), input.lat, input.lng) })
  register('preferences', handlePreferences)
  register('chooseExcel', async () => {
    rejectBusy()
    const path = await openFile('Excel-Arbeitsmappe', ['xlsx'])
    if (!path) return null
    if (extname(path).toLowerCase() !== '.xlsx' || (await stat(path)).size > 30_000_000) throw new Error('Bitte wählen Sie eine XLSX-Datei mit höchstens 30 MB.')
    excel = await readWorkbook(path)
    if (!excel.length) throw new Error('Die Arbeitsmappe enthält keine lesbaren Zeilen.')
    return { name: basename(path), sheets: excel.map(({ id, name, header, candidates }) => ({ id, name, header, candidates })) }
  })
  register('previewExcel', importPlan)
  register('commitExcel', input => lock(async () => {
    const initial = store.list().length === 0
    if (!initial) await safetyBackup('Vor-Import')
    const changed = commitImport(store, importPlan(input), input?.missingActions ?? {})
    excel = null
    return { changed, initial }
  }))
  register('clearExcel', () => { rejectBusy(); excel = null })
  register('startSync', input => {
    rejectBusy()
    if (syncController) throw new Error('Die Aktualisierung läuft bereits.')
    syncController = new AbortController()
    void synchronize(store, {
      signal: syncController.signal,
      allowPositions: input?.allowPositions === true,
      validatePhoto: bytes => !nativeImage.createFromBuffer(bytes).isEmpty(),
      report: progress => { if (!window?.isDestroyed()) window?.webContents.send('atlas:sync-progress', progress) }
    }).finally(() => { syncController = null })
  })
  register('cancelSync', () => { syncController?.abort() })
  register('createBackup', async () => {
    const path = await saveFile('Atlas-Sicherung', 'atlas-backup', `Atlas-${dateKey()}.atlas-backup`)
    if (!path) return false
    await lock(() => createBackup(store, path, dataDir))
    return true
  })
  register('chooseBackup', async () => {
    restoreSource = await openFile('Atlas-Sicherung', ['atlas-backup', 'zip'])
    return restoreSource ? basename(restoreSource) : null
  })
  register('restoreBackup', () => lock(async () => {
    if (!restoreSource) throw new Error('Bitte wählen Sie zuerst eine Sicherung aus.')
    const path = restoreSource
    restoreSource = null
    await restoreBackup(store, path, dataDir, () => safetyBackup('Vor-Wiederherstellung'))
  }))
  register('capture', async () => {
    const image = await window.webContents.capturePage()
    if (image.isEmpty()) throw new Error('Die Kartenvorschau konnte nicht erstellt werden.')
    screenshot = image.toPNG()
    return image.resize({ width: Math.min(image.getSize().width, 1100) }).toDataURL()
  })
  register('savePng', async () => {
    if (!screenshot) throw new Error('Bitte erstellen Sie zuerst eine Kartenvorschau.')
    const png = screenshot
    const path = await saveFile('PNG-Kartenbild', 'png', 'Atlas-Karte.png')
    if (!path) return false
    await writeFile(path, png)
    return true
  })
  register('fullscreen', () => { window.setFullScreen(!window.isFullScreen()); return window.isFullScreen() })
  register('mail', async id => {
    const email = store.get(checkId(id))?.email
    if (!email || !validEmail(email)) throw new Error('Dieses Profil hat keine gültige E-Mail-Adresse.')
    await shell.openExternal(`mailto:${encodeURIComponent(email).replace(/%40/g, '@')}`)
  })
  register('source', id => { if (typeof id === 'string' && Object.hasOwn(attributionLinks, id)) return shell.openExternal(attributionLinks[id]) })
}

async function appProtocol(request) {
  const url = new URL(request.url)
  if (url.hostname !== 'app' || request.method !== 'GET') return new Response(null, { status: 404 })
  const photo = url.pathname.match(/^\/photos\/([a-f\d-]+)$/i)
  if (photo && uuid.test(photo[1])) {
    const picture = store.photo(photo[1])
    if (!picture || !['image/jpeg', 'image/png', 'image/webp'].includes(picture.photo_type)) return new Response(null, { status: 404 })
    return new Response(picture.photo, { headers: { 'Content-Type': picture.photo_type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
  }
  const path = resolve(dist, url.pathname === '/' ? 'index.html' : '.' + url.pathname)
  if (!path.startsWith(dist + sep) || !extensions[extname(path)]) return new Response(null, { status: 404 })
  try {
    return new Response(await readFile(path), { headers: { 'Content-Type': extensions[extname(path)], 'X-Content-Type-Options': 'nosniff' } })
  } catch { return new Response(null, { status: 404 }) }
}

async function openWindow() {
  const chromium = session.defaultSession
  chromium.setPermissionCheckHandler(() => false)
  chromium.setPermissionRequestHandler((_content, _permission, respond) => respond(false))
  chromium.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, respond) => {
    respond({ cancel: details.resourceType !== 'image' || !tileRequest.some(pattern => pattern.test(details.url)) })
  })
  chromium.webRequest.onBeforeSendHeaders({ urls: ['https://tile.openstreetmap.org/*', 'https://sgx.geodatenzentrum.de/*'] }, (details, respond) => {
    const headers = details.requestHeaders
    headers['User-Agent'] = `Atlas/${app.getVersion()} (Desktop regional travel management; OpenStreetMap attribution in application)`
    respond({ requestHeaders: headers })
  })
  window = new BrowserWindow({
    title: 'Atlas', width: 1366, height: 860, minWidth: 720, minHeight: 540,
    backgroundColor: '#eaf0e8', autoHideMenuBar: true, icon: join(root, 'assets', 'atlas.ico'),
    webPreferences: { preload: join(root, 'src', 'main', 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true }
  })
  window.removeMenu()
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.webContents.on('will-frame-navigate', event => event.preventDefault())
  window.webContents.on('will-attach-webview', event => event.preventDefault())
  window.webContents.on('will-prevent-unload', event => {
    const answer = dialog.showMessageBoxSync(window, {
      type: 'warning', title: 'Atlas schließen?', message: 'Ungespeicherte Änderungen verwerfen?',
      buttons: ['Weiter bearbeiten', 'Änderungen verwerfen'], defaultId: 0, cancelId: 0
    })
    if (answer === 1) event.preventDefault()
  })
  await window.loadURL(appUrl)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (window?.isMinimized()) window.restore(); window?.focus() })
  app.whenReady().then(async () => {
    dataDir = app.getPath('userData')
    backupDir = join(dataDir, 'backups')
    await mkdir(backupDir, { recursive: true })
    store = new Store(join(dataDir, 'atlas.sqlite'), postcodeResolver(join(dist, 'data', 'postcodes.tsv')))
    protocol.handle('atlas', appProtocol)
    setupIpc()
    await openWindow()
  }).catch(() => {
    dialog.showErrorBox('Atlas konnte nicht gestartet werden', 'Die lokalen Daten oder Anwendungsdateien konnten nicht geöffnet werden.')
    app.quit()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => syncController?.abort())
}
