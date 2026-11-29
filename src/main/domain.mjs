export const statuses = ['Classic', 'Premium', 'Excellent', 'Pro']
export const fields = ['first', 'last', 'status', 'email', 'street', 'postcode', 'city']
export const labels = { first: 'Vorname', last: 'Nachname', status: 'Status', email: 'E-Mail', street: 'Straße und Hausnummer', postcode: 'PLZ', city: 'Ort' }
export const clean = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ')
export const fold = value => clean(value).toLowerCase().replace(/ß/g, 'ss').replace(/[äöü]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[c]).replace(/[‐‑‒–—−]/g, '-').normalize('NFD').replace(/\p{Diacritic}/gu, '')
export const emailKey = value => clean(value).toLowerCase()
export const identity = row => [row.first, row.last, row.street, row.postcode, row.city].map(fold).join('|')
export const addressKey = row => [row.street, row.postcode, row.city].map(fold).join('|')
export const hasAddress = row => Boolean(row.street && row.postcode && row.city)
export const validEmail = value => /^[^\s@<>:;,]+@[^\s@<>:;,]+\.[^\s@<>:;,]+$/u.test(value)

const statusNames = new Map(statuses.map(status => [status.toLowerCase(), status]))
for (const [title, code, status] of [
  ['premium partner', 'pp', 'Premium'],
  ['excellent partner', 'ep', 'Excellent'],
  ['professional partner', 'pro', 'Pro']
]) {
  statusNames.set(title, status)
  statusNames.set(code, status)
  statusNames.set(`${title} (${code})`, status)
}

export function profileInput(input = {}) {
  const row = Object.fromEntries(fields.map(key => [key, clean(input[key])]))
  const statusKey = fold(row.status).replace(/\s*\(\s*([a-z]+)\s*\)$/u, ' ($1)')
  row.status = statusNames.get(statusKey) ?? row.status
  if (/^\d{1,4}$/.test(row.postcode)) row.postcode = row.postcode.padStart(5, '0')
  row.notes = typeof input.notes === 'string' ? input.notes.slice(0, 20000) : ''
  const errors = []
  const warnings = []
  if (!row.first || !row.last) errors.push('Vor- und Nachname sind erforderlich.')
  if (!statusKey || statusKey === '-') errors.push('Status fehlt. Bitte einen gültigen Status eintragen.')
  else if (!statusNames.has(statusKey)) errors.push('Bitte einen der vier gültigen Status auswählen.')
  if (row.email && !validEmail(row.email)) errors.push('Die E-Mail-Adresse ist ungültig.')
  if (row.postcode && !/^\d{5}$/.test(row.postcode)) errors.push('Die PLZ muss fünf Ziffern enthalten.')
  if (fields.some(key => row[key].length > 250)) errors.push('Ein Feld enthält mehr als 250 Zeichen.')
  if (!row.email) warnings.push('E-Mail-Adresse fehlt.')
  if (!hasAddress(row)) warnings.push('Adresse ist unvollständig.')
  return { row, errors, warnings }
}

export function location(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < 46 || lat > 56.5 || lng < 4.5 || lng > 17) {
    throw new Error('Bitte eine Position im Bereich der Deutschlandkarte auswählen.')
  }
  return { lat, lng }
}
