import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { addressKey, emailKey, fields, fold, location, profileInput } from './domain.mjs'

export const schemaVersion = 2
const migrations = [
  `CREATE TABLE consultants (
    id TEXT PRIMARY KEY, first TEXT NOT NULL, last TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('Classic','Premium','Excellent','Pro')),
    email TEXT NOT NULL, email_key TEXT NOT NULL,
    street TEXT NOT NULL, postcode TEXT NOT NULL, city TEXT NOT NULL, country TEXT NOT NULL DEFAULT 'DE',
    lat REAL, lng REAL, coordinate_source TEXT, accuracy TEXT CHECK(accuracy IN ('exact','approximate') OR accuracy IS NULL),
    photo BLOB, photo_type TEXT, source_url TEXT, notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, photo_at TEXT,
    archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
    origin TEXT NOT NULL CHECK(origin IN ('manual','excel')),
    CHECK((lat IS NULL)=(lng IS NULL))
  );
  CREATE UNIQUE INDEX consultants_email ON consultants(email_key) WHERE email_key <> '';
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE coordinate_cache (key TEXT PRIMARY KEY, lat REAL NOT NULL, lng REAL NOT NULL, coordinate_source TEXT NOT NULL);`,
  `ALTER TABLE consultants ADD COLUMN photo_name TEXT;`
]
const columns = 'id, first, last, status, email, street, postcode, city, country, lat, lng, coordinate_source, accuracy, photo IS NOT NULL AS has_photo, source_url, notes, created_at, updated_at, photo_at, archived, origin, photo_name'
const now = () => new Date().toISOString()

export class Store {
  constructor(path, resolve = () => null) {
    this.db = new DatabaseSync(path)
    this.resolve = resolve
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA trusted_schema = OFF; PRAGMA secure_delete = ON;')
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get()
    if (version > migrations.length) throw new Error('Die Datenbank wurde mit einer neueren Atlas-Version erstellt.')
    for (let i = version; i < migrations.length; i++) {
      this.transaction(() => this.db.exec(`${migrations[i]} PRAGMA user_version = ${i + 1};`))
    }
  }
  close() { this.db.close() }
  transaction(callback) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = callback()
      this.db.exec('COMMIT')
      return value
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
  list() { return this.db.prepare(`SELECT ${columns} FROM consultants ORDER BY last, first, id`).all() }
  get(id) { return this.db.prepare(`SELECT ${columns} FROM consultants WHERE id = ?`).get(id) }
  settings() {
    return Object.fromEntries(this.db.prepare('SELECT key, value FROM settings').all().map(({ key, value }) => [key, JSON.parse(value)]))
  }
  setting(key, value) {
    this.db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value))
  }
  cachedPosition(row) {
    if (!row.postcode && !row.city) return null
    const key = [row.postcode, fold(row.city)].join('|')
    const cached = this.db.prepare('SELECT lat, lng, coordinate_source FROM coordinate_cache WHERE key = ?').get(key)
    if (cached) return cached
    const point = this.resolve(row)
    if (point) this.db.prepare('INSERT INTO coordinate_cache VALUES (?,?,?,?)').run(key, point.lat, point.lng, point.coordinate_source)
    return point
  }
  save(input, id = null, origin = 'manual') {
    const { row, errors } = profileInput(input)
    if (errors.length) throw new Error(errors.join(' '))
    const old = id ? this.get(id) : null
    if (id && !old) throw new Error('Dieses Profil wurde inzwischen entfernt.')
    const email = emailKey(row.email)
    if (email && this.db.prepare('SELECT id FROM consultants WHERE email_key = ? AND id <> ?').get(email, id ?? '')) {
      throw new Error('Diese E-Mail-Adresse ist bereits einem Profil zugeordnet.')
    }
    const unchangedAddress = old && addressKey(old) === addressKey(row)
    const point = unchangedAddress ? old : this.cachedPosition(row)
    const accuracy = unchangedAddress ? old.accuracy : point ? 'approximate' : null
    const timestamp = now()
    id ??= randomUUID()
    this.db.prepare(`INSERT INTO consultants (id,${fields.join(',')},email_key,lat,lng,coordinate_source,accuracy,notes,created_at,updated_at,origin)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET ${fields.map(field => `${field}=excluded.${field}`).join(',')},
      email_key=excluded.email_key, lat=excluded.lat, lng=excluded.lng, coordinate_source=excluded.coordinate_source,
      accuracy=excluded.accuracy, notes=excluded.notes, updated_at=excluded.updated_at`)
      .run(id, ...fields.map(k => row[k]), email, point?.lat ?? null, point?.lng ?? null, point?.coordinate_source ?? null,
        accuracy, typeof input.notes === 'string' ? row.notes : old?.notes ?? '', timestamp, timestamp, origin)
    return this.get(id)
  }
  state(id, action) {
    if (!this.get(id)) throw new Error('Dieses Profil wurde inzwischen entfernt.')
    if (action === 'remove') this.db.prepare('DELETE FROM consultants WHERE id = ?').run(id)
    else if (action === 'archive' || action === 'restore') this.db.prepare('UPDATE consultants SET archived=?,updated_at=? WHERE id=?').run(action === 'archive' ? 1 : 0, now(), id)
    else throw new Error('Unbekannte Profilaktion.')
  }
  position(id, lat, lng, source = 'manual', accuracy = 'exact') {
    location(lat, lng)
    const result = this.db.prepare('UPDATE consultants SET lat=?,lng=?,coordinate_source=?,accuracy=?,updated_at=? WHERE id=?')
      .run(lat, lng, source, accuracy, now(), id)
    if (!result.changes) throw new Error('Dieses Profil wurde inzwischen entfernt.')
    return this.get(id)
  }
  photo(id) { return this.db.prepare('SELECT photo, photo_type FROM consultants WHERE id = ? AND photo IS NOT NULL').get(id) }
  setPhoto(id, image, type, url, filename) {
    this.db.prepare('UPDATE consultants SET photo=?,photo_type=?,source_url=?,photo_name=?,photo_at=?,updated_at=? WHERE id=?')
      .run(image, type, url, filename, now(), now(), id)
  }
}
