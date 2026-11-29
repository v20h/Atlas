import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { readFile } from 'node:fs/promises'
import { emailKey, fields, fold, identity, addressKey, profileInput } from './domain.mjs'

const aliases = {
  first: ['Vorname', 'Vornamen', 'First Name', 'Given Name'],
  last: ['Nachname', 'Familienname', 'Surname', 'Last Name', 'Family Name'],
  status: ['Status', 'Statusstufe', 'Level', 'Beraterstatus'],
  email: ['Mail', 'E-Mail', 'Email', 'E-Mail-Adresse', 'Email Address'],
  street: ['Straße', 'Straße und Hausnummer', 'Straße Hausnummer', 'Anschrift', 'Street', 'Street Address', 'Address'],
  postcode: ['PLZ', 'Postleitzahl', 'Postal Code', 'Postcode', 'ZIP', 'ZIP Code'],
  city: ['Ort', 'Stadt', 'City', 'Town', 'Wohnort']
}
const headerKey = value => fold(value).replace(/[^a-z0-9]/g, '')

export function detect(headers) {
  const values = headers.map(headerKey)
  const mapping = Object.fromEntries(fields.map(field => {
    const keys = aliases[field].map(headerKey)
    const matches = values.flatMap((value, column) => keys.includes(value) ? [column] : [])
    return [field, matches.length === 1 ? matches[0] : null]
  }))
  const names = values.flatMap((value, index) => value === 'name' ? [index] : [])
  if (names.length === 1 && mapping.first === null && mapping.last !== null) mapping.first = names[0]
  if (names.length === 1 && mapping.last === null && mapping.first !== null) mapping.last = names[0]
  return mapping
}

const cellValue = cell => {
  const value = cell.value
  if (value && typeof value === 'object' && 'result' in value) return value.result ?? ''
  if (value && typeof value === 'object' && 'error' in value) return ''
  return typeof value === 'number' ? value : cell.text
}

export async function readWorkbook(path) {
  const workbook = new ExcelJS.Workbook()
  try {
    const raw = await readFile(path)
    await workbook.xlsx.load(await normalizeWorkbookXml(raw))
  } catch { throw new Error('Die Datei konnte nicht als Excel-Arbeitsmappe geöffnet werden.') }
  const sheets = workbook.worksheets.filter(sheet => sheet.state === 'visible' && sheet.actualRowCount > 0)
  if (!sheets.length) throw new Error('Die Arbeitsmappe enthält kein sichtbares Blatt mit Daten.')
  return sheets.map(sheet => {
    if (sheet.rowCount > 10000 || sheet.columnCount > 250) throw new Error('Das Arbeitsblatt enthält zu viele Zeilen oder Spalten.')
    const rows = []
    sheet.eachRow((row, number) => {
      const values = Array.from({ length: sheet.columnCount }, (_, index) => cellValue(row.getCell(index + 1)))
      if (values.some(value => String(value ?? '').trim())) rows.push({ number, values })
    })
    const candidates = rows.slice(0, 20).map(entry => {
      const headers = entry.values.map(String)
      const mapping = detect(headers)
      return { number: entry.number, headers, mapping, score: Object.values(mapping).filter(value => value !== null).length }
    })
    const header = [...candidates].sort((a, b) => b.score - a.score)[0]
    return { id: sheet.id, name: sheet.name, rows, candidates, header }
  }).filter(sheet => sheet.header)
}

async function normalizeWorkbookXml(raw) {
  const zip = await JSZip.loadAsync(raw)
  const namespace = /xmlns:([A-Za-z_][\w.-]*)=["'](?:http:\/\/schemas\.openxmlformats\.org\/(?:spreadsheetml\/2006\/main|package\/2006\/relationships))["']/g
  let modified = false
  for (const file of Object.values(zip.files)) {
    if (file.dir || !/^(?:xl\/(?:workbook\.xml|styles\.xml|sharedStrings\.xml|worksheets\/sheet\d+\.xml)|_rels\/\.rels|xl\/_rels\/workbook\.xml\.rels)$/.test(file.name)) continue
    const xml = await file.async('string')
    const namespaces = [...xml.matchAll(namespace)].map(match => match[1])
    if (!namespaces.length) continue
    const normalized = namespaces.reduce((result, prefix) => result.replace(new RegExp(`(<\\/?)${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:`, 'g'), '$1'), xml)
    if (normalized !== xml) { zip.file(file.name, normalized); modified = true }
  }
  return modified ? zip.generateAsync({ type: 'nodebuffer' }) : raw
}

function makeIndex(records, keyOf) {
  const index = new Map()
  for (const record of records) {
    const key = keyOf(record)
    if (!key) continue
    if (!index.has(key)) index.set(key, [])
    index.get(key).push(record)
  }
  return index
}

export function preview(sheet, headerNumber, mapping, existing) {
  if (!sheet?.candidates.some(candidate => candidate.number === headerNumber)) throw new Error('Bitte eine gültige Kopfzeile auswählen.')
  const columns = fields.map(field => mapping?.[field]).filter(value => value !== null && value !== undefined)
  if (['first', 'last', 'status'].some(key => !Number.isInteger(mapping?.[key])) ||
      new Set(columns).size !== columns.length ||
      columns.some(col => !Number.isInteger(col) || col < 0 || col >= sheet.header.headers.length)) {
    throw new Error('Bitte Vorname, Nachname und Status zuordnen. Jede Spalte darf nur einmal verwendet werden.')
  }
  const records = sheet.rows.filter(entry => entry.number > headerNumber).map(entry => {
    const values = Object.fromEntries(fields.map(field => [field, entry.values[mapping[field]]]))
    return { number: entry.number, ...profileInput(values) }
  })
  const emails = makeIndex(existing, row => emailKey(row.email))
  const identities = makeIndex(existing.filter(row => row.street || row.postcode || row.city), identity)
  const duplicateEmails = makeIndex(records, ({ row }) => emailKey(row.email))
  const noEmailIdentities = makeIndex(records.filter(({ row }) => !row.email), ({ row }) => identity(row))
  const result = records.map(entry => {
    const { row, errors } = entry
    const email = emailKey(row.email)
    const key = identity(row)
    const emailMatches = emails.get(email) ?? []
    const addressMatches = identities.get(key) ?? []
    const matches = emailMatches.length ? emailMatches : addressMatches
    const duplicate = (email && duplicateEmails.get(email)?.length > 1) || (!email && noEmailIdentities.get(key)?.length > 1)
    const old = matches[0]
    const matchedIds = [...new Set([...emailMatches, ...addressMatches].map(record => record.id))]
    if (errors.length) return { ...entry, kind: 'invalid', matchedIds }
    if (duplicate || matches.length > 1 || (emailMatches.length && addressMatches.length && !addressMatches.some(record => record.id === old.id))) {
      return { ...entry, kind: 'ambiguous', errors: ['Doppelter Eintrag oder mehrdeutige Zuordnung.'], matchedIds }
    }
    if (!old) return { ...entry, kind: 'new', matchedIds }
    const changes = fields.filter(key => old[key] !== row[key])
    return { ...entry, kind: changes.length ? 'updated' : 'unchanged', id: old.id, changes, changedAddress: addressKey(row) !== addressKey(old), matchedIds }
  })
  const targets = makeIndex(result, row => row.id)
  for (const same of targets.values()) if (same.length > 1) for (const entry of same) {
    entry.kind = 'ambiguous'
    entry.errors.push('Mehrere Zeilen beziehen sich auf dasselbe vorhandene Profil.')
  }
  const seen = new Set(result.flatMap(entry => entry.matchedIds))
  const missing = existing.filter(row => !row.archived && row.origin === 'excel' && !seen.has(row.id))
    .map(({ id, first, last, city }) => ({ id, first, last, city }))
  return { rows: result, missing }
}

export function commitImport(store, plan, missingActions = {}) {
  const applicable = plan.rows.filter(entry => entry.kind === 'new' || entry.kind === 'updated')
  if (!plan.rows.some(entry => ['new', 'updated', 'unchanged'].includes(entry.kind))) throw new Error('Es sind keine gültigen Zeilen zum Importieren vorhanden.')
  return store.transaction(() => {
    for (const entry of applicable) {
      const { notes: _ignored, ...profile } = entry.row
      store.save(profile, entry.id, 'excel')
    }
    for (const { id } of plan.missing) {
      const action = Object.hasOwn(missingActions, id) ? missingActions[id] : 'keep'
      if (action === 'archive' || action === 'remove') store.state(id, action)
    }
    store.setting('lastImport', new Date().toISOString())
    return applicable.length
  })
}
