import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { Store, schemaVersion } from '../src/main/store.mjs'
import { postcodeResolver } from '../src/main/geography.mjs'
import { commitImport, detect, preview, readWorkbook } from '../src/main/excel.mjs'
import { createBackup, restoreBackup } from '../src/main/backup.mjs'
import { fold, profileInput, fields } from '../src/main/domain.mjs'
import { directoryUrl, imageType, matchProfile, parseDirectory, permittedRedirect, profilePortrait, synchronize } from '../src/main/website.mjs'
import { demoHeaders, demoPng, demoRows } from '../scripts/fictional-profiles.mjs'

const person = (overrides = {}) => ({ first: 'Jörg', last: 'Weiß-Demo', email: 'atlas-test@example.com', status: 'Classic', street: 'Beispielweg 1', postcode: '01067', city: 'Dresden', ...overrides })
const dataPath = 'public/data/postcodes.tsv'
const fullMapping = detect(demoHeaders)
const image = Buffer.from(demoPng, 'base64')
const pathOf = slug => `https://reiseberatung.de/b/${slug}`
const portrait = 'https://reiseberatung.de/wp-content/uploads/2022/02/fiktives-portrait.png'
const thumbnail = portrait.replace('.png', '-170x200.png')
const publicEntry = ['777', 'Joerg', 'Weiss-Demo', '01067', 'Dresden', 51.0546, 13.7268, thumbnail, pathOf('atlas-fixture')]
const directoryHtml = entries => `<main><script>var mapsAdressList = ${JSON.stringify(entries)};var other = "ignored";</script></main>`
const profileHtml = source => `<img src="https://reiseberatung.de/logo.png"><div class="image-widget-mobile"><img src="${source}"></div>`
const sheetOf = rows => ({
  header: { headers: demoHeaders },
  candidates: [{ number: 1 }],
  rows: rows.map((value, index) => ({ number: index + 2, values: fields.map(key => value[key]) }))
})
async function workspace(t) {
  const directory = await mkdtemp(join(tmpdir(), 'atlas-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}

test('detects German and English headers and leaves ambiguous Name for manual mapping', () => {
  assert.deepEqual(detect([' Name ', 'Familienname', 'Statusstufe', 'Mail', 'STRASSE', 'POSTLEITZAHL', 'Stadt']), fullMapping)
  assert.deepEqual(detect(['First Name', 'Surname', 'Status', 'Email Address', 'Street', 'Postal Code', 'City']), fullMapping)
  assert.equal(detect(['Name', 'Status', 'City']).first, null)
  assert.equal(detect(['Vorname', 'First Name']).first, null)
  assert.throws(() => preview(sheetOf([]), 1, { ...fullMapping, city: 1 }, []), /nur einmal/)
})

test('parses worksheets, formatted numeric postcodes and German characters', async t => {
  const dir = await workspace(t)
  const path = join(dir, 'test.xlsx')
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('Daten')
  sheet.addRow(['Interne Liste'])
  sheet.addRow(demoHeaders)
  const row = sheet.addRow(['  Jörg–Peter  ', 'Weiß Muster', ' classic ', 'Atlas-Test@Example.com', '  Straße  1 ', 1067, 'Dresden'])
  row.getCell(6).numFmt = '00000'
  book.addWorksheet('Zweites Blatt').addRow(['Andere Daten'])
  await book.xlsx.writeFile(path)
  const [parsed, second] = await readWorkbook(path)
  assert.equal(second.name, 'Zweites Blatt')
  assert.equal(parsed.header.number, 2)
  const result = preview(parsed, 2, parsed.header.mapping, [])
  assert.equal(result.rows[0].row.postcode, '01067')
  assert.equal(result.rows[0].row.first, 'Jörg–Peter')
  assert.equal(result.rows[0].row.last, 'Weiß Muster')
  assert.equal(fold(result.rows[0].row.first), 'joerg-peter')
  assert.equal(result.rows[0].row.status, 'Classic')
})

test('validates status, email and postcodes, flags duplicate rows, and permits incomplete addresses', () => {
  const invalid = profileInput(person({ status: 'Gold', postcode: 'abcdef', email: 'keine' }))
  assert.equal(invalid.errors.length, 3)
  assert.equal(profileInput(person({ street: '' })).warnings.length, 1)
  const plans = preview(sheetOf([person(), person({ email: 'ATLAS-TEST@EXAMPLE.COM' }), person({ first: 'Demo', email: 'valid@example.com' })]), 1, fullMapping, [])
  assert.deepEqual(plans.rows.map(row => row.kind), ['ambiguous', 'ambiguous', 'new'])
})

test('recognizes Excel partner titles and abbreviations without guessing missing or conflicting statuses', () => {
  const rows = [
    ['Classic', 'Classic'],
    ['Premium Partner (PP)', 'Premium'],
    ['Excellent Partner (EP)', 'Excellent'],
    ['Professional Partner (PRO)', 'Pro'],
    [' professional  PARTNER( PRO ) ', 'Pro'],
    ['PP', 'Premium'],
    ['EP', 'Excellent'],
    ['PRO', 'Pro']
  ]
  const values = rows.map(([status], index) => person({ status, first: `Demo ${index}`, email: `status-${index}@example.com` }))
  const plan = preview(sheetOf(values), 1, fullMapping, [])
  assert.deepEqual(plan.rows.map(({ kind, row }) => [kind, row.status]), rows.map(([, status]) => ['new', status]))
  for (const status of ['', '-', '–', '—']) {
    const [row] = preview(sheetOf([person({ status })]), 1, fullMapping, []).rows
    assert.equal(row.kind, 'invalid')
    assert.match(row.errors[0], /Status fehlt/)
  }
  assert.match(profileInput(person({ status: 'Premium Partner (EP)' })).errors[0], /gültigen Status/)
})

test('imports all 80 fictional profiles and flags the five invalid or repeated rows', async () => {
  const [sheet] = await readWorkbook('examples/Atlas-Beispiel.xlsx')
  const result = preview(sheet, sheet.header.number, sheet.header.mapping, [])
  assert.equal(demoRows.length, 85)
  assert.equal(result.rows.filter(row => row.kind === 'new').length, 80)
  assert.equal(result.rows.filter(row => row.kind === 'invalid').length, 3)
  assert.equal(result.rows.filter(row => row.kind === 'ambiguous').length, 2)
  assert.equal(result.rows[2].row.postcode, '04109')
  const store = new Store(':memory:', postcodeResolver(dataPath))
  try {
    assert.equal(commitImport(store, result), 80)
    assert.equal(store.list().filter(p => p.lat !== null).length >= 75, true)
    assert.equal(store.list().filter(p => p.status === 'Pro').length, 8)
    assert.equal(commitImport(store, preview(sheet, sheet.header.number, sheet.header.mapping, store.list())), 0)
    assert.equal(store.list().length, 80)
  } finally { store.close() }
})

test('manual creation, coordinate caching, archive and restore survive SQLite reopen', async t => {
  const directory = await workspace(t)
  const file = join(directory, 'atlas.sqlite')
  let resolutions = 0
  const lookup = postcodeResolver(dataPath)
  const store = new Store(file, row => { resolutions++; return lookup(row) })
  const original = store.save(person({ notes: 'Erste Zeile\nZweite Zeile' }))
  store.save(person({ email: 'other@example.com' }))
  assert.throws(() => store.save(person({ email: 'ATLAS-TEST@EXAMPLE.COM' })), /bereits/)
  assert.equal(resolutions, 1)
  assert.equal(original.accuracy, 'approximate')
  store.position(original.id, 51.05, 13.74)
  store.state(original.id, 'archive')
  store.setting('view', [51, 10, 6.5])
  store.close()
  const reopened = new Store(file, () => { throw new Error('cached coordinate should be reused') })
  try {
    assert.equal(reopened.get(original.id).archived, 1)
    assert.equal(reopened.get(original.id).accuracy, 'exact')
    assert.equal(reopened.get(original.id).notes, 'Erste Zeile\nZweite Zeile')
    assert.deepEqual(reopened.settings().view, [51, 10, 6.5])
    reopened.state(original.id, 'restore')
    assert.equal(reopened.get(original.id).archived, 0)
    assert.equal(reopened.save(person({ email: 'next@example.com' })).coordinate_source, 'postcode')
  } finally { reopened.close() }
})

test('annual comparison preserves IDs, photos, notes and corrected coordinates', () => {
  const store = new Store(':memory:', postcodeResolver(dataPath))
  try {
    const current = store.save(person({ notes: 'privat' }), null, 'excel')
    const missing = store.save(person({ first: 'Alma', email: 'missing@example.com' }), null, 'excel')
    const manual = store.save(person({ first: 'Nora', email: 'manual@example.com' }))
    store.setPhoto(current.id, image, 'image/png', pathOf('atlas-fixture'), 'atlas.png')
    store.position(current.id, 51.051, 13.741)
    const annual = preview(sheetOf([person({ email: 'ATLAS-TEST@example.com', status: 'Pro' })]), 1, fullMapping, store.list())
    assert.deepEqual(annual.rows[0].changes, ['status', 'email'])
    assert.equal(annual.rows[0].changedAddress, false)
    assert.deepEqual(annual.missing.map(p => p.id), [missing.id])
    commitImport(store, annual, { [missing.id]: 'archive', [manual.id]: 'remove' })
    const after = store.get(current.id)
    assert.equal(after.status, 'Pro')
    assert.equal(after.notes, 'privat')
    assert.equal(after.accuracy, 'exact')
    assert.equal(after.lat, 51.051)
    assert.equal(after.has_photo, 1)
    assert.equal(store.get(missing.id).archived, 1)
    assert.ok(store.get(manual.id))
    const moved = preview(sheetOf([person({ email: 'atlas-test@example.com', postcode: '10115', city: 'Berlin', status: 'Pro' })]), 1, fullMapping, store.list())
    assert.equal(moved.rows[0].changedAddress, true)
    commitImport(store, moved)
    assert.equal(store.get(current.id).accuracy, 'approximate')
    assert.equal(store.get(current.id).city, 'Berlin')
    assert.equal(store.get(current.id).notes, 'privat')
    const second = preview(sheetOf([person({ email: 'new-address@example.com', postcode: '10115', city: 'Berlin', status: 'Pro' })]), 1, fullMapping, store.list())
    assert.equal(second.rows[0].id, current.id)
  } finally { store.close() }
})

test('annual conflicts and invalid rows protect matched existing profiles', () => {
  const store = new Store(':memory:')
  try {
    const a = store.save(person(), null, 'excel')
    const b = store.save(person({ email: 'b@example.com', street: 'Beispielweg 2' }), null, 'excel')
    const conflict = preview(sheetOf([person({ street: 'Beispielweg 2' })]), 1, fullMapping, store.list())
    assert.equal(conflict.rows[0].kind, 'ambiguous')
    assert.deepEqual(conflict.missing, [])
    const invalid = preview(sheetOf([person({ status: 'Unknown' })]), 1, fullMapping, store.list())
    assert.deepEqual(invalid.missing.map(p => p.id), [b.id])
    assert.throws(() => commitImport(store, invalid, { [b.id]: 'remove' }), /keine gültigen/)
    assert.ok(store.get(a.id) && store.get(b.id))
  } finally { store.close() }
})

test('schema migrates a first-version database without losing an existing profile', async t => {
  const dir = await workspace(t)
  const path = join(dir, 'v1.sqlite')
  const first = new Store(path)
  const profile = first.save(person())
  first.close()
  const old = new DatabaseSync(path)
  old.exec('ALTER TABLE consultants DROP COLUMN photo_name; PRAGMA user_version=1;')
  old.close()
  const migrated = new Store(path)
  try {
    assert.equal(migrated.db.prepare('PRAGMA user_version').get().user_version, schemaVersion)
    assert.equal(migrated.get(profile.id).last, 'Weiß-Demo')
    assert.equal(migrated.get(profile.id).photo_name, null)
  } finally { migrated.close() }
})

test('ZIP backup restores SQLite, settings, notes, positions and real image bytes', async t => {
  const dir = await workspace(t)
  const store = new Store(join(dir, 'live.sqlite'))
  try {
    const profile = store.save(person({ notes: 'Privat\nZeile 2' }))
    store.setting('collapsed', true)
    store.position(profile.id, 51.05, 13.72)
    store.setPhoto(profile.id, image, 'image/png', pathOf('atlas-fixture'), 'atlas.png')
    const file = join(dir, 'team.atlas-backup')
    await createBackup(store, file, dir)
    store.state(profile.id, 'remove')
    store.setting('collapsed', false)
    const safety = join(dir, 'safety.atlas-backup')
    await restoreBackup(store, file, dir, () => createBackup(store, safety, dir))
    assert.equal(store.get(profile.id).notes, 'Privat\nZeile 2')
    assert.equal(store.get(profile.id).accuracy, 'exact')
    assert.deepEqual(Buffer.from(store.photo(profile.id).photo), image)
    assert.equal(store.settings().collapsed, true)
    assert.ok((await readFile(safety)).length > 0)
  } finally { store.close() }
})

test('invalid or traversal backup entries cannot modify local data', async t => {
  const dir = await workspace(t)
  const store = new Store(':memory:')
  try {
    const profile = store.save(person())
    const zip = new JSZip()
    zip.file('../atlas.sqlite', 'invalid', { createFolders: false })
    zip.file('manifest.json', '{}')
    const file = join(dir, 'bad.atlas-backup')
    await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }))
    await assert.rejects(restoreBackup(store, file, dir, () => assert.fail('invalid archive reached safety backup')), /nicht wiederhergestellt/)
    assert.ok(store.get(profile.id))
  } finally { store.close() }
})

test('public directory requires unique names and locality and excludes shared or generic pictures', () => {
  const directory = parseDirectory(directoryHtml([publicEntry]))
  assert.equal(matchProfile(person(), directory).kind, 'match')
  assert.equal(matchProfile(person({ postcode: '10115' }), directory).kind, 'ambiguous')
  assert.equal(matchProfile(person({ last: 'Unbekannt' }), directory).kind, 'missing')
  const duplicates = parseDirectory(directoryHtml([publicEntry, [...publicEntry.slice(0, 8), pathOf('other-fixture')]]))
  assert.equal(matchProfile(person(), duplicates).kind, 'ambiguous')
  assert.equal(duplicates[0].photo, null)
  const missing = parseDirectory(directoryHtml([[...publicEntry.slice(0, 7), portrait.replace('fiktives-portrait', 'default-avatar'), publicEntry[8]]]))
  assert.equal(missing[0].photo, null)
  assert.equal(profilePortrait(profileHtml(portrait), thumbnail), portrait)
  assert.equal(profilePortrait(profileHtml(portrait.replace('fiktives', 'fremdes')), thumbnail), null)
  assert.equal(imageType(image), 'image/png')
  assert.equal(imageType(Buffer.from('a fake .png file')), null)
  const profile = pathOf('atlas-fixture')
  assert.equal(permittedRedirect(profile, profile, '/b/atlas-fixture/'), profile + '/')
  assert.equal(permittedRedirect(profile, profile + '/', '/reiseberatung/atlas-fixture/'), 'https://reiseberatung.de/reiseberatung/atlas-fixture/')
  assert.equal(permittedRedirect(profile, profile, 'https://example.com/b/atlas-fixture/'), null)
  assert.equal(permittedRedirect(profile, profile, '/b/different/'), null)
})

test('manual photo sync fetches a confirmed portrait only and retains it during failure', async () => {
  const store = new Store(':memory:', postcodeResolver(dataPath))
  try {
    const active = store.save(person({ notes: 'Gespeichert' }))
    store.save(person({ first: 'Nemo', email: 'missing@example.com' }))
    const requests = []
    const fetchResource = async url => {
      requests.push(url)
      if (url === directoryUrl) return Buffer.from(directoryHtml([publicEntry]))
      if (url === publicEntry[8]) return Buffer.from(profileHtml(portrait))
      if (url === portrait) return image
      assert.fail('Unexpected resource requested')
    }
    let last
    const opts = { signal: new AbortController().signal, allowPositions: true, report: event => { last = event }, wait: async () => {} }
    await synchronize(store, { ...opts, fetchResource })
    assert.deepEqual(requests, [directoryUrl, publicEntry[8], portrait])
    assert.equal(last.downloaded, 1)
    assert.equal(last.missing, 1)
    assert.equal(last.positions, 1)
    assert.equal(store.get(active.id).accuracy, 'approximate')
    assert.equal(store.get(active.id).coordinate_source, 'public-directory')
    assert.equal(store.get(active.id).notes, 'Gespeichert')
    await synchronize(store, { ...opts, fetchResource: async () => { throw new Error('offline') } })
    assert.match(last.message, /nicht gelesen/)
    assert.equal(store.get(active.id).has_photo, 1)
    const abort = new AbortController()
    abort.abort()
    await synchronize(store, { ...opts, signal: abort.signal, fetchResource })
    assert.equal(last.cancelled, true)
  } finally { store.close() }
})
