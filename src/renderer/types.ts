import type { MapProvider } from './basemap'

export const statuses = ['Classic', 'Premium', 'Excellent', 'Pro'] as const
export type Status = typeof statuses[number]
export const colors: Record<Status, string> = { Classic: '#3977CF', Premium: '#149B78', Excellent: '#DE991F', Pro: '#C52B8B' }
export const fields = ['first', 'last', 'status', 'email', 'street', 'postcode', 'city'] as const
export type Field = typeof fields[number]
export const labels: Record<Field, string> = { first: 'Vorname', last: 'Nachname', status: 'Status', email: 'E-Mail', street: 'Straße und Hausnummer', postcode: 'PLZ', city: 'Ort' }
export type Draft = Record<Field, string> & { notes: string }
export type Person = Draft & {
  id: string
  status: Status
  country: string
  lat: number | null
  lng: number | null
  accuracy: 'exact' | 'approximate' | null
  coordinate_source: 'postcode' | 'municipality' | 'manual' | 'public-directory' | null
  has_photo: 0 | 1
  photo_at: string | null
  archived: 0 | 1
}
export type Preferences = {
  view?: [number, number, number]
  collapsed?: boolean
  heat?: boolean
  boundaries?: boolean
  provider?: MapProvider
  lastImport?: string
  lastSync?: string
}
export type RecordAction = 'archive' | 'restore' | 'remove'
export type Mapping = Record<Field, number | null>
type Header = { number: number; headers: string[]; mapping: Mapping; score: number }
export type Workbook = { name: string; sheets: { id: number; name: string; header: Header; candidates: Header[] }[] }
export type ImportQuery = { sheet: number; header: number; mapping: Mapping }
type ImportKind = 'new' | 'updated' | 'unchanged' | 'invalid' | 'ambiguous'
export type ImportPlan = {
  rows: { number: number; row: Draft; kind: ImportKind; errors: string[]; warnings: string[]; changes?: Field[]; changedAddress?: boolean }[]
  missing: Pick<Person, 'id' | 'first' | 'last' | 'city'>[]
}
export type SyncProgress = { total: number; processed: number; downloaded: number; retained: number; missing: number; ambiguous: number; errors: number; positions: number; done: boolean; cancelled: boolean; message: string }

interface AtlasApi {
  load(): Promise<{ people: Person[]; settings: Preferences; version: string }>
  save(input: { id?: string; profile: Draft }): Promise<Person>
  state(input: { id: string; action: RecordAction }): Promise<void>
  position(input: { id: string; lat: number; lng: number }): Promise<Person>
  preferences(settings: Preferences): Promise<void>
  chooseExcel(): Promise<Workbook | null>
  previewExcel(input: ImportQuery): Promise<ImportPlan>
  commitExcel(input: ImportQuery & { missingActions: Record<string, 'keep' | 'archive' | 'remove'> }): Promise<{ changed: number; initial: boolean }>
  clearExcel(): Promise<void>
  startSync(input: { allowPositions: boolean }): Promise<void>
  cancelSync(): Promise<void>
  onSync(callback: (progress: SyncProgress) => void): () => void
  createBackup(): Promise<boolean>
  chooseBackup(): Promise<string | null>
  restoreBackup(): Promise<void>
  capture(): Promise<string>
  savePng(): Promise<boolean>
  fullscreen(): Promise<boolean>
  mail(id: string): Promise<void>
  source(id: string): Promise<void>
}
declare global { interface Window { atlas: AtlasApi } }

const fold = (value: string) => value.trim().toLowerCase().replace(/ß/g, 'ss').replace(/[‐‑‒–—−]/g, '-')
const strip = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '')
const expand = (value: string) => value.replace(/[äöü]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[c]!)
export const fullName = (person: Pick<Person, 'first' | 'last'>) => `${person.first} ${person.last}`.trim()
export function matches(person: Person, query: string, email = false) {
  const full = fold(`${fullName(person)} ${person.city} ${person.postcode}${email ? ' ' + person.email : ''}`)
  return fold(query).split(/\s+/).every(word => strip(full).includes(strip(word)) || expand(full).includes(expand(word)))
}
export const hasPoint = (p: Person): p is Person & { lat: number; lng: number } => p.lat !== null && p.lng !== null
export const accuracyLabel = (p: Person) => p.accuracy === 'exact' ? 'Genaue Position' : p.accuracy === 'approximate' ? 'Ungefähre Position' : 'Position nicht gefunden'
export const errorMessage = (error: unknown) => error instanceof Error ? error.message.replace(/^Error: /, '') : 'Die Aktion konnte nicht abgeschlossen werden.'
