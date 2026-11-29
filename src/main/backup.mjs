import JSZip from 'jszip'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { join, dirname } from 'node:path'
import { Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { schemaVersion, Store } from './store.mjs'

const maxBytes = 256 * 1024 * 1024
const databaseFile = 'atlas.sqlite'
const manifestFile = 'manifest.json'
const digest = buffer => createHash('sha256').update(buffer).digest('hex')

export async function createBackup(store, destination, stagingParent) {
  const directory = await mkdtemp(join(stagingParent, 'atlas-snapshot-'))
  try {
    const snapshot = join(directory, databaseFile)
    store.db.prepare('VACUUM INTO ?').run(snapshot)
    const database = await readFile(snapshot)
    const manifest = { format: 'atlas-backup', version: 1, schema: schemaVersion, created: new Date().toISOString(), sha256: digest(database) }
    const zip = new JSZip()
    zip.file(manifestFile, JSON.stringify(manifest, null, 2))
    zip.file(databaseFile, database)
    const archive = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
    const temporary = await mkdtemp(join(dirname(destination), '.atlas-'))
    try {
      const path = join(temporary, 'backup.zip')
      await writeFile(path, archive, { mode: 0o600 })
      const { rename } = await import('node:fs/promises')
      await rename(path, destination)
    } finally { await rm(temporary, { recursive: true, force: true }) }
  } finally { await rm(directory, { recursive: true, force: true }) }
}

async function readEntry(entry, limit) {
  const chunks = []
  let size = 0
  await pipeline(entry.nodeStream('nodebuffer'), new Writable({
    write(chunk, _encoding, callback) {
      size += chunk.length
      if (size > limit) callback(new Error('Die Sicherung ist zu groß.'))
      else { chunks.push(chunk); callback() }
    }
  }))
  return Buffer.concat(chunks)
}

export async function restoreBackup(store, source, stagingParent, safetyBackup) {
  let directory
  try {
    if ((await stat(source)).size > maxBytes) throw new Error()
    const zip = await JSZip.loadAsync(await readFile(source), { createFolders: false })
    if (Object.keys(zip.files).length !== 2 || [databaseFile, manifestFile].some(name => !zip.file(name) || zip.file(name).unsafeOriginalName !== name)) throw new Error()
    const manifest = JSON.parse(await readEntry(zip.file(manifestFile), 8192))
    if (manifest.format !== 'atlas-backup' || manifest.version !== 1 || !Number.isInteger(manifest.schema) || manifest.schema < 1 || manifest.schema > schemaVersion) throw new Error()
    const database = await readEntry(zip.file(databaseFile), maxBytes)
    if (digest(database) !== manifest.sha256 || !database.subarray(0, 16).equals(Buffer.from('SQLite format 3\0'))) throw new Error()
    directory = await mkdtemp(join(stagingParent, 'atlas-restore-'))
    const snapshot = join(directory, databaseFile)
    await writeFile(snapshot, database, { mode: 0o600 })
    const input = new DatabaseSync(snapshot, { readOnly: true })
    try {
      input.exec('PRAGMA trusted_schema = OFF')
      if (input.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
          input.prepare('PRAGMA user_version').get().user_version !== manifest.schema) throw new Error()
      for (const name of ['consultants', 'settings', 'coordinate_cache']) {
        if (input.prepare('SELECT type FROM sqlite_schema WHERE name = ?').get(name)?.type !== 'table') throw new Error()
      }
    } finally { input.close() }
    const incoming = new Store(snapshot)
    try {
      incoming.settings()
      await safetyBackup()
      store.db.prepare('ATTACH DATABASE ? AS incoming').run(snapshot)
      try {
        store.transaction(() => {
          for (const table of ['consultants', 'settings', 'coordinate_cache']) {
            const cols = store.db.prepare(`PRAGMA main.table_info(${table})`).all().map(row => row.name).join(',')
            store.db.exec(`DELETE FROM main.${table}; INSERT INTO main.${table}(${cols}) SELECT ${cols} FROM incoming.${table};`)
          }
        })
      } finally { store.db.exec('DETACH DATABASE incoming') }
    } finally { incoming.close() }
  } catch (error) {
    throw new Error('Die Sicherung konnte nicht wiederhergestellt werden. Prüfen Sie, ob die Datei vollständig ist und aus Atlas stammt.', { cause: error })
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true })
  }
}
