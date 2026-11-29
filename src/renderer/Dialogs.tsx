import { useEffect, useState } from 'react'
import { Archive, ArrowDown, ArrowUp, Camera, DatabaseBackup, FileSpreadsheet, ImageDown, MapPin, Plus, RotateCcw, Search, ShieldCheck, Trash2 } from 'lucide-react'
import { IconButton, Modal, Photo, StatusBadge } from './components'
import type { MapProvider } from './basemap'
import { accuracyLabel, errorMessage, fields, fullName, labels, matches, statuses, type Draft, type ImportPlan, type ImportQuery, type Mapping, type Person, type Preferences, type RecordAction, type SyncProgress, type Workbook } from './types'

export function Editor({ person, close, save, dirty, onDirty }: { person?: Person; close(): void; save(profile: Draft): Promise<void>; dirty: boolean; onDirty(value: boolean): void }) {
  const [original] = useState<Draft>(() => ({ ...Object.fromEntries(fields.map(field => [field, person?.[field] ?? ''])), notes: person?.notes ?? '' }) as Draft)
  const [draft, setDraft] = useState(original)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const change = (key: keyof Draft, value: string) => {
    const next = { ...draft, [key]: value }
    setDraft(next); onDirty(Object.keys(next).some(key => next[key as keyof Draft] !== original[key as keyof Draft]))
  }
  return <Modal title={person ? 'Reiseberater bearbeiten' : 'Reiseberater hinzufügen'} onClose={close} locked={busy}>
    <form className="dialog-body edit-form" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError('')
      try { await save(draft) } catch (err) { setError(errorMessage(err)); setBusy(false) }
    }}>
      <div className="form-grid">
        {fields.map(key => <label key={key} className={key === 'street' ? 'span-two' : ''}>{labels[key]}{['first', 'last', 'status'].includes(key) && <span className="required"> *</span>}
          {key === 'status' ? <select required value={draft.status} onChange={event => change('status', event.target.value)}>
            <option value="">Bitte auswählen</option>{statuses.map(status => <option key={status}>{status}</option>)}
          </select> : <input required={key === 'first' || key === 'last'} type={key === 'email' ? 'email' : 'text'} inputMode={key === 'postcode' ? 'numeric' : undefined} maxLength={key === 'postcode' ? 8 : 250} value={draft[key]} onChange={event => change(key, event.target.value)} />}
        </label>)}
        <label className="span-two">Persönliche Notizen<textarea rows={4} maxLength={20000} value={draft.notes} onChange={event => change('notes', event.target.value)} /></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-footer"><button type="button" className="secondary" onClick={close} disabled={busy}>Abbrechen</button><button className="primary" disabled={busy || (!!person && !dirty)}>Speichern</button></div>
    </form>
  </Modal>
}

export function Manage({ people, initial, positions, close, edit, add, state, place }: { people: Person[]; initial: string; positions: boolean; close(): void; edit(person: Person): void; add(): void; state(person: Person, action: RecordAction): void; place(person: Person): void }) {
  const [query, setQuery] = useState(initial)
  const [group, setGroup] = useState(positions ? 'positions' : 'active')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState<{ key: 'name' | 'status' | 'city' | 'postcode' | 'email'; descending: boolean }>({ key: 'name', descending: false })
  const keys = { name: 'Name', status: 'Status', city: 'Ort', postcode: 'PLZ', email: 'E-Mail' }
  const sortValue = (person: Person) => sort.key === 'name' ? `${person.last} ${person.first}` : person[sort.key]
  const sorted = people.filter(p => (group === 'archived' ? p.archived : !p.archived) && (!status || status === p.status) &&
      (group !== 'positions' || p.accuracy !== 'exact') && matches(p, query, true))
    .sort((a, b) => (sort.descending ? -1 : 1) * (sort.key === 'status' ? statuses.indexOf(a.status) - statuses.indexOf(b.status) : sortValue(a).localeCompare(sortValue(b), 'de')))
  return <Modal title="Reiseberater verwalten" onClose={close} wide>
    <div className="dialog-body manage-body">
      <div className="management-controls">
        <label className="field-with-icon"><Search /><input aria-label="Profile durchsuchen" placeholder="Name, Ort, PLZ oder E-Mail" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <select aria-label="Bereich" value={group} onChange={event => setGroup(event.target.value)}><option value="active">Aktive Profile</option><option value="archived">Archiv</option><option value="positions">Position prüfen</option></select>
        <select aria-label="Status filtern" value={status} onChange={event => setStatus(event.target.value)}><option value="">Alle Status</option>{statuses.map(value => <option key={value}>{value}</option>)}</select>
        <button className="primary" type="button" onClick={add}><Plus />Reiseberater hinzufügen</button>
      </div>
      <div className="table-scroll"><table>
        <thead><tr>{Object.entries(keys).map(([key, label]) => <th key={key} aria-sort={sort.key === key ? (sort.descending ? 'descending' : 'ascending') : undefined}>
          <button type="button" onClick={() => setSort({ key: key as typeof sort.key, descending: key === sort.key && !sort.descending })}>{label}{sort.key === key && (sort.descending ? <ArrowDown /> : <ArrowUp />)}</button>
        </th>)}<th>Aktionen</th></tr></thead>
        <tbody>{sorted.map(person => <tr key={person.id}>
          <td><button type="button" className="table-name" onClick={() => edit(person)}><Photo person={person} /><span>{fullName(person)}{group === 'positions' && <small>{accuracyLabel(person)}</small>}</span></button></td>
          <td><StatusBadge status={person.status} /></td><td>{person.city || '–'}</td><td>{person.postcode || '–'}</td><td>{person.email || '–'}</td>
          <td><div className="row-tools">
            {!person.archived && <IconButton label={`Position korrigieren: ${fullName(person)}`} onClick={() => place(person)}><MapPin /></IconButton>}
            {person.archived ? <IconButton label={`Wiederherstellen: ${fullName(person)}`} onClick={() => state(person, 'restore')}><RotateCcw /></IconButton>
              : <IconButton label={`Archivieren: ${fullName(person)}`} onClick={() => state(person, 'archive')}><Archive /></IconButton>}
            <IconButton label={`Entfernen: ${fullName(person)}`} onClick={() => state(person, 'remove')}><Trash2 /></IconButton>
          </div></td>
        </tr>)}</tbody>
      </table>{!sorted.length && <p className="empty-table">Keine passenden Reiseberater gefunden.</p>}</div>
      <div className="table-caption">{sorted.length} {sorted.length === 1 ? 'Profil' : 'Profile'}</div>
    </div>
  </Modal>
}

const importKinds = { new: 'Neu', updated: 'Aktualisiert', unchanged: 'Unverändert', invalid: 'Ungültig', ambiguous: 'Mehrdeutig' } as const
type MissingAction = 'keep' | 'archive' | 'remove'
export function ExcelImport({ workbook, close, complete }: { workbook: Workbook; close(): void; complete(initial: boolean, changed: number): Promise<void> }) {
  const [sheetId, setSheetId] = useState(workbook.sheets[0].id)
  const sheet = workbook.sheets.find(s => s.id === sheetId)!
  const [headerNumber, setHeaderNumber] = useState(sheet.header.number)
  const header = sheet.candidates.find(entry => entry.number === headerNumber)!
  const [mapping, setMapping] = useState<Mapping>(header.mapping)
  const [plan, setPlan] = useState<ImportPlan>()
  const [actions, setActions] = useState<Record<string, MissingAction>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState('')
  const query: ImportQuery = { sheet: sheetId, header: headerNumber, mapping }
  const counts = Object.fromEntries(Object.keys(importKinds).map(key => [key, plan?.rows.filter(row => row.kind === key).length ?? 0]))
  const changeHeader = (id: number, number: number, proposed: Mapping) => { setSheetId(id); setHeaderNumber(number); setMapping(proposed); setPlan(undefined); setError('') }
  return <Modal title="Excel importieren" onClose={close} wide locked={busy}>
    <div className="dialog-body excel-body">
      <p className="file-name"><FileSpreadsheet />{workbook.name}</p>
      {!plan ? <>
        <p>Wählen Sie das Arbeitsblatt und prüfen Sie die Zuordnung der Spalten.</p>
        <div className="form-grid import-mapping">
          <label>Arbeitsblatt<select value={sheetId} onChange={event => {
            const next = workbook.sheets.find(item => item.id === Number(event.target.value))!
            changeHeader(next.id, next.header.number, next.header.mapping)
          }}>{workbook.sheets.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Kopfzeile<select value={headerNumber} onChange={event => {
            const next = sheet.candidates.find(item => item.number === Number(event.target.value))!
            changeHeader(sheetId, next.number, next.mapping)
          }}>{sheet.candidates.map(item => <option value={item.number} key={item.number}>Zeile {item.number}</option>)}</select></label>
          {fields.map(field => <label key={field}>{labels[field]}{['first', 'last', 'status'].includes(field) && ' *'}
            <select value={mapping[field] ?? ''} onChange={event => setMapping({ ...mapping, [field]: event.target.value === '' ? null : Number(event.target.value) })}>
              <option value="">Keine Spalte</option>{header.headers.map((title, col) => <option value={col} key={col}>{col + 1} · {title || 'Ohne Überschrift'}</option>)}
            </select>
          </label>)}
        </div>
      </> : <>
        <div className="import-counts">{Object.entries(importKinds).map(([key, text]) => <button type="button" className={kind === key ? 'active' : ''} onClick={() => setKind(kind === key ? '' : key)} key={key}>{text} <b>{counts[key]}</b></button>)}</div>
        <p>Gültige Zeilen können importiert werden. Ungültige und mehrdeutige Zeilen werden übersprungen.</p>
        <div className="table-scroll import-preview"><table><thead><tr><th>Zeile</th><th>Name</th><th>Status</th><th>Ort</th><th>Ergebnis</th></tr></thead><tbody>
          {plan.rows.filter(entry => !kind || entry.kind === kind).map(entry => <tr key={entry.number}>
            <td>{entry.number}</td><td>{fullName(entry.row) || '–'}</td><td>{entry.row.status || '–'}</td><td>{[entry.row.postcode, entry.row.city].join(' ')}</td>
            <td><strong>{importKinds[entry.kind]}</strong>{entry.changes?.length ? <small>{entry.changes.map(field => labels[field]).join(', ')}{entry.changedAddress ? ' · Position wird neu ermittelt' : ''}</small> : null}
              {(entry.errors.length > 0 || entry.warnings.length > 0) && <small className={entry.errors.length ? 'danger-text' : ''}>{[...entry.errors, ...entry.warnings].join(' ')}</small>}</td>
          </tr>)}
        </tbody></table></div>
        {plan.missing.length > 0 && <section className="missing-section"><h3>In der neuen Datei nicht enthalten · {plan.missing.length}</h3><p>Ohne Auswahl bleiben diese Profile erhalten.</p>
          <div className="missing-list">{plan.missing.map(person => <label key={person.id}><span>{fullName(person)} <small>{person.city}</small></span><select aria-label={`Aktion für ${fullName(person)}`} value={actions[person.id] ?? 'keep'} onChange={event => setActions({ ...actions, [person.id]: event.target.value as MissingAction })}><option value="keep">Behalten</option><option value="archive">Archivieren</option><option value="remove">Entfernen</option></select></label>)}</div>
        </section>}
      </>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="dialog-footer">
        <button className="secondary" type="button" disabled={busy} onClick={() => plan ? (setPlan(undefined), setError(''), setActions({}), setKind('')) : close()}>{plan ? 'Zurück zur Zuordnung' : 'Abbrechen'}</button>
        <button className="primary" type="button" disabled={busy || Boolean(plan && (counts.new + counts.updated + counts.unchanged === 0))} onClick={async () => {
          if (plan && Object.values(actions).some(action => action !== 'keep') && !window.confirm('Ausgewählte Profile jetzt archivieren oder dauerhaft entfernen?')) return
          setBusy(true); setError('')
          try {
            if (plan) {
              const result = await window.atlas.commitExcel({ ...query, missingActions: actions })
              await complete(result.initial, result.changed)
            } else setPlan(await window.atlas.previewExcel(query))
          } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
        }}>{busy ? 'Bitte warten …' : plan ? 'Import bestätigen' : 'Vorschau prüfen'}</button>
      </div>
    </div>
  </Modal>
}

export const formattedDate = (date?: string) => date && Number.isFinite(Date.parse(date)) ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date)) : 'Noch nie'

export function Settings({ people, prefs, version, close, excel, sync, backup, refresh, provider, positions, report }: {
  people: Person[]; prefs: Preferences; version: string; close(): void; excel(): void; sync(): void; backup(): void;
  refresh(): void; provider(value: MapProvider): void; positions(): void; report(error: unknown): void
}) {
  const active = people.filter(person => !person.archived)
  return <Modal title="Einstellungen" onClose={close}>
    <div className="dialog-body settings">
      <section><h3>Reiseberaterdaten</h3>
        <div className="settings-row"><div><b>Excel importieren</b><small>Letzter Import · {formattedDate(prefs.lastImport)}</small></div><button className="secondary" onClick={excel}><FileSpreadsheet />Datei auswählen</button></div>
        <div className="settings-row"><div><b>Profilbilder aktualisieren</b><small>Letzter Lauf · {formattedDate(prefs.lastSync)}<br />{active.filter(person => !person.has_photo).length} ohne Profilbild</small></div><button className="secondary" onClick={sync}><Camera />Aktualisieren</button></div>
        <div className="settings-row"><div><b>Kartenpositionen</b><small>{active.filter(person => !person.accuracy).length} ohne Position · {active.filter(person => person.accuracy === 'approximate').length} ungefähr</small></div><button className="secondary" onClick={positions}><MapPin />Prüfen</button></div>
      </section>
      <section><h3>Karte</h3><div className="settings-row"><label htmlFor="provider">Kartenstil</label><select id="provider" value={prefs.provider ?? 'minimal'} onChange={event => provider(event.target.value as MapProvider)}><option value="minimal">Minimal</option><option value="osm">OpenStreetMap</option><option value="basemap">basemap.de Web Raster</option></select></div></section>
      <section><h3>Datensicherung</h3><div className="settings-row"><span>Sicherung erstellen oder wiederherstellen</span><button onClick={backup} className="secondary"><DatabaseBackup />Öffnen</button></div></section>
      <section className="sources"><h3>Quellen und Version</h3><p>Atlas {version}</p>
        <button className="text-button" onClick={() => void window.atlas.source('natural').catch(report)}>Natural Earth</button><button className="text-button" onClick={() => void window.atlas.source('osm').catch(report)}>OpenStreetMap-Mitwirkende</button><button className="text-button" onClick={() => void window.atlas.source('basemap').catch(report)}>basemap.de / GeoBasis-DE</button>
        <button className="text-button" onClick={() => void window.atlas.source('bkg').catch(report)}>© BKG (2026), VG2500, bearbeitet</button><button className="text-button" onClick={() => void window.atlas.source('license').catch(report)}>dl-de/by-2-0</button>
        <button className="text-button" onClick={() => void window.atlas.source('bkgSources').catch(report)}>Datenquellen VG2500</button><button className="text-button" onClick={() => void window.atlas.source('geonames').catch(report)}>GeoNames, CC BY 4.0</button>
      </section>
      <div className="dialog-footer"><button className="secondary" onClick={refresh}>Schließen</button></div>
    </div>
  </Modal>
}

export function Backup({ close, restored }: { close(): void; restored(): Promise<void> }) {
  const [selected, setSelected] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>) {
    setBusy(true); setError('')
    try { await action() } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return <Modal title="Datensicherung" onClose={close} locked={busy}>
    <div className="dialog-body settings">
      <p className="information"><ShieldCheck />Sicherungen enthalten vertrauliche Profile, Fotos und Notizen. Bewahren Sie die Datei an einem geschützten Ort auf.</p>
      <div className="settings-row"><div><b>Sicherung erstellen</b><small>Speichert alle Profile und Einstellungen in einer Datei.</small></div><button className="primary" disabled={busy} onClick={() => void run(async () => { if (await window.atlas.createBackup()) setMessage('Sicherung erstellt.') })}>Sichern</button></div>
      <div className="settings-row"><div><b>Sicherung wiederherstellen</b><small>Atlas legt vorher eine Sicherheitssicherung an.</small></div><button className="secondary" disabled={busy} onClick={() => void run(async () => { setSelected(await window.atlas.chooseBackup() ?? undefined) })}>Datei auswählen</button></div>
      {selected && <div className="information restore-file"><span>{selected}</span><button className="danger" disabled={busy} onClick={() => {
        if (!window.confirm('Die ausgewählte Sicherung ersetzt alle aktuellen Profile, Notizen, Bilder und Einstellungen. Wiederherstellen?')) return
        void run(async () => { await window.atlas.restoreBackup(); setSelected(undefined); await restored(); setMessage('Sicherung wiederhergestellt.') })
      }}>Daten ersetzen</button></div>}
      {message && <p role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </Modal>
}

export function Sync({ close, refresh }: { close(): void; refresh(): Promise<unknown> }) {
  const [progress, setProgress] = useState<SyncProgress>()
  const [allowPositions, setAllowPositions] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => window.atlas.onSync(next => {
    setProgress(next)
    if (next.done) { setRunning(false); void refresh().catch(err => setError(errorMessage(err))) }
  }), [refresh])
  return <Modal title="Profilbilder aktualisieren" onClose={close} locked={running}>
    <div className="dialog-body">
      <p>Atlas gleicht aktive Profile mit dem öffentlichen Reiseberaterverzeichnis ab. Vorhandene Bilder bleiben erhalten, falls ein Bild fehlt oder der Abruf scheitert.</p>
      <label className="check-label"><input type="checkbox" checked={allowPositions} disabled={running} onChange={event => setAllowPositions(event.target.checked)} />Eindeutig zugeordnete öffentliche Kartenpositionen übernehmen</label>
      {progress && <section className="progress-info" aria-live="polite">
        <progress value={progress.processed} max={Math.max(1, progress.total)} />
        <p><b>{progress.processed} von {progress.total}</b> Profilen bearbeitet{progress.cancelled ? ' · Abgebrochen' : progress.done ? ' · Abgeschlossen' : ''}</p>
        <dl>{Object.entries({ 'Bilder heruntergeladen': progress.downloaded, 'Bilder behalten': progress.retained, 'Ohne Bild': progress.missing, 'Mehrdeutige Treffer': progress.ambiguous, 'Fehler': progress.errors, 'Positionen aktualisiert': progress.positions }).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        {progress.message && <p className="form-error" role="alert">{progress.message}</p>}
      </section>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="dialog-footer">{running ? <button className="secondary" onClick={() => void window.atlas.cancelSync().catch(err => setError(errorMessage(err)))}>Abbrechen</button> :
        <><button className="secondary" onClick={close}>Schließen</button><button className="primary" onClick={async () => {
          setRunning(true); setError('')
          try { await window.atlas.startSync({ allowPositions }) } catch (err) { setError(errorMessage(err)); setRunning(false) }
        }}>Aktualisierung starten</button></>}
      </div>
    </div>
  </Modal>
}

export function ExportPreview({ image, partial, close, saved }: { image: string; partial: boolean; close(): void; saved(): void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <Modal title="Kartenvorschau" onClose={close} wide locked={busy}>
    <div className="dialog-body">
      {partial && <p className="form-error" role="alert">Einige Kartenkacheln konnten nicht geladen werden. Prüfen Sie die Vorschau vor dem Speichern.</p>}
      <img className="export-preview" src={image} alt="Vorschau der Karte mit Statuslegende und Quellenangaben" />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-footer"><button className="secondary" disabled={busy} onClick={close}>Schließen</button><button className="primary" disabled={busy} onClick={async () => {
        setBusy(true)
        try { if (await window.atlas.savePng()) saved() } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
      }}><ImageDown />PNG speichern</button></div>
    </div>
  </Modal>
}
