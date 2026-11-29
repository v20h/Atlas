import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, ChartNoAxesColumnIncreasing, ChevronRight, Crosshair, DatabaseBackup, FileSpreadsheet, Flame, ImageDown, Layers2, Map as MapIcon, MapPin, Maximize, Menu, Minus, Plus, Search, Settings as SettingsIcon, SlidersHorizontal, UserPlus, Users, WifiOff, X } from 'lucide-react'
import { AtlasMap, type MapHandle } from './Map'
import type { MapSource } from './basemap'
import { Dot, IconButton, Photo, Profile, StatusBadge } from './components'
import { Backup, Editor, ExcelImport, ExportPreview, Manage, Settings, Sync } from './Dialogs'
import { errorMessage, fullName, hasPoint, matches, statuses, type Draft, type Person, type Preferences, type RecordAction, type Status, type Workbook } from './types'

type View = 'manage' | 'editor' | 'excel' | 'settings' | 'sync' | 'backup' | 'export'
const allStatuses = () => new Set<Status>(statuses)
const menuItems = [
  ['manage', 'Reiseberater verwalten', Users],
  ['editor', 'Reiseberater hinzufügen', UserPlus],
  ['excel', 'Excel importieren', FileSpreadsheet],
  ['sync', 'Profilbilder aktualisieren', Camera],
  ['settings', 'Einstellungen', SettingsIcon],
  ['backup', 'Datensicherung', DatabaseBackup]
] as const

export function App() {
  const [people, setPeople] = useState<Person[]>([])
  const [prefs, setPrefs] = useState<Preferences>({})
  const [version, setVersion] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [view, setView] = useState<View>()
  const [returnTo, setReturnTo] = useState<View>()
  const [editing, setEditing] = useState<Person>()
  const [manageQuery, setManageQuery] = useState('')
  const [positionReview, setPositionReview] = useState(false)
  const [tray, setTray] = useState<'filter' | 'menu' | 'layers'>()
  const [statusFilter, setStatusFilter] = useState(allStatuses)
  const [query, setQuery] = useState('')
  const [suggest, setSuggest] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const [selectedId, setSelectedId] = useState<string>()
  const [placing, setPlacing] = useState<Person>()
  const [candidate, setCandidate] = useState<{ lat: number; lng: number }>()
  const [returnAfterPlacing, setReturnAfterPlacing] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [tileError, setTileError] = useState(false)
  const [mapSource, setMapSource] = useState<MapSource>('natural')
  const [workbook, setWorkbook] = useState<Workbook>()
  const [message, setMessage] = useState<{ text: string; error: boolean }>()
  const [capturing, setCapturing] = useState(false)
  const [exported, setExported] = useState<{ image: string; partial: boolean }>()
  const [busyFile, setBusyFile] = useState(false)
  const map = useRef<MapHandle>(null)
  const search = useRef<HTMLInputElement>(null)
  const trayArea = useRef<HTMLDivElement>(null)
  const layerArea = useRef<HTMLDivElement>(null)
  const lastView = useRef<Preferences['view']>(undefined)
  const ready = useRef(false)

  const report = useCallback((error: unknown) => setMessage({ text: errorMessage(error), error: true }), [])
  const notify = (text: string) => setMessage({ text, error: false })
  const refresh = useCallback(async () => {
    const current = await window.atlas.load()
    setPeople(current.people)
    setPrefs(previous => ({ ...current.settings, view: lastView.current ?? previous.view ?? current.settings.view }))
    setVersion(current.version)
    return current
  }, [])
  useEffect(() => {
    void refresh().then(() => { ready.current = true; setLoaded(true) }).catch(report)
  }, [refresh, report])
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(undefined), message.error ? 10000 : 4600)
    return () => window.clearTimeout(timer)
  }, [message])
  useEffect(() => {
    const listener = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', listener)
    return () => window.removeEventListener('beforeunload', listener)
  }, [dirty])
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!trayArea.current?.contains(target)) setSuggest(false)
      if (!trayArea.current?.contains(target) && !layerArea.current?.contains(target)) setTray(undefined)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])

  const active = useMemo(() => people.filter(person => !person.archived), [people])
  const searched = useMemo(() => active.filter(person => matches(person, query)), [active, query])
  const shown = useMemo(() => searched.filter(person => statusFilter.has(person.status)), [searched, statusFilter])
  const results = query.trim() ? searched.slice(0, 9) : []
  const counts = Object.fromEntries(statuses.map(status => [status, active.filter(p => p.status === status).length]))
  const selected = shown.find(person => person.id === selectedId)
  const heat = prefs.heat === true
  const boundaries = prefs.boundaries ?? true
  const collapsed = prefs.collapsed === true
  const provider = prefs.provider ?? 'minimal'
  const showSuggestions = suggest && Boolean(query.trim()) && !tray
  const welcome = loaded && people.length === 0 && !view && !placing
  const positionsExist = shown.some(hasPoint)

  function canDiscard() {
    if (!dirty) return true
    if (!window.confirm('Ungespeicherte Änderungen verwerfen?')) return false
    setDirty(false)
    return true
  }
  function closeProfile() { if (canDiscard()) setSelectedId(undefined) }
  function preferences(change: Preferences) {
    setPrefs(previous => ({ ...previous, ...change }))
    void window.atlas.preferences(change).catch(report)
  }
  const onMapView = useCallback((value: [number, number, number]) => {
    if (!ready.current) return
    lastView.current = value
    void window.atlas.preferences({ view: value }).catch(report)
  }, [report])

  function select(person: Person, move: boolean) {
    if (selectedId !== person.id && !canDiscard()) return
    setSuggest(false); setTray(undefined)
    if (!hasPoint(person)) {
      setEditing(person); setView('editor'); setReturnTo('manage'); setManageQuery(fullName(person)); setPositionReview(false)
      setSelectedId(undefined)
      notify('Für dieses Profil wurde noch keine Kartenposition gefunden.')
      return
    }
    if (!statusFilter.has(person.status)) setStatusFilter(previous => new Set([...previous, person.status]))
    if (heat) preferences({ heat: false })
    setSelectedId(person.id)
    if (move) map.current?.select(person)
  }
  function changeQuery(value: string) {
    if (selected && !matches(selected, value)) {
      if (!canDiscard()) return
      setSelectedId(undefined)
    }
    setQuery(value); setCursor(-1); setSuggest(true); setTray(undefined)
  }
  function toggleStatus(status: Status) {
    if (selected?.status === status && statusFilter.has(status)) {
      if (!canDiscard()) return
      setSelectedId(undefined)
    }
    const next = new Set(statusFilter)
    if (next.has(status)) next.delete(status); else next.add(status)
    setStatusFilter(next)
  }
  function showHeat(value: boolean) {
    if (value && !canDiscard()) return
    if (value) setSelectedId(undefined)
    preferences({ heat: value })
  }
  function toggleTray(name: typeof tray) { setSuggest(false); setTray(tray === name ? undefined : name) }
  function showEditor(person?: Person, back?: View) {
    if (!canDiscard()) return
    setSelectedId(undefined); setEditing(person); setReturnTo(back); setView('editor'); setTray(undefined)
  }
  async function chooseExcel(back?: View) {
    if (!canDiscard() || busyFile) return
    setTray(undefined); setSuggest(false); setBusyFile(true)
    try {
      const chosen = await window.atlas.chooseExcel()
      if (chosen) { setSelectedId(undefined); setWorkbook(chosen); setReturnTo(back); setView('excel') }
    } catch (err) { report(err) } finally { setBusyFile(false) }
  }
  function open(target: View, back?: View) {
    if (target === 'excel') { void chooseExcel(back); return }
    if (target === 'editor') { showEditor(undefined, back); return }
    if (!canDiscard()) return
    setSelectedId(undefined); setTray(undefined); setSuggest(false); setReturnTo(back); setView(target)
    if (target === 'manage') { setManageQuery(''); setPositionReview(false) }
  }
  function closeDialog() {
    if (!canDiscard()) return
    if (view === 'excel') { setWorkbook(undefined); void window.atlas.clearExcel().catch(report) }
    if (view === 'export') setExported(undefined)
    setView(returnTo); setReturnTo(undefined)
  }
  async function save(profile: Draft) {
    const person = await window.atlas.save({ id: editing?.id, profile })
    setDirty(false); setView(returnTo); setReturnTo(undefined); setEditing(undefined)
    await refresh()
    notify(person.accuracy ? 'Profil gespeichert.' : 'Profil gespeichert. Die Kartenposition kann manuell gesetzt werden.')
  }
  async function saveNote(person: Person, notes: string) {
    try {
      const saved = await window.atlas.save({ id: person.id, profile: { ...person, notes } })
      setPeople(previous => previous.map(row => row.id === saved.id ? saved : row))
      setDirty(false)
    } catch (err) { report(err); throw err }
  }
  async function changeState(person: Person, action: RecordAction) {
    const question = action === 'remove' ? `${fullName(person)} einschließlich Fotos und Notizen dauerhaft entfernen?`
      : action === 'archive' ? `${fullName(person)} archivieren?` : ''
    if (!canDiscard() || (question && !window.confirm(question))) return
    try {
      await window.atlas.state({ id: person.id, action })
      if (selectedId === person.id) setSelectedId(undefined)
      await refresh()
      notify(action === 'remove' ? 'Profil entfernt.' : action === 'archive' ? 'Profil archiviert.' : 'Profil wiederhergestellt.')
    } catch (err) { report(err) }
  }
  function startPlacing(person: Person) {
    if (!canDiscard()) return
    setReturnAfterPlacing(view === 'manage'); setView(undefined); setSelectedId(undefined); setPlacing(person); setCandidate(undefined)
    if (hasPoint(person)) map.current?.select(person)
  }
  function finishPlacing() {
    setPlacing(undefined); setCandidate(undefined)
    if (returnAfterPlacing) setView('manage')
  }
  async function savePosition() {
    if (!placing || !candidate) return
    try {
      await window.atlas.position({ id: placing.id, ...candidate })
      await refresh(); finishPlacing(); notify('Kartenposition gespeichert.')
    } catch (err) { report(err) }
  }

  async function capture() {
    if (capturing || placing || !canDiscard()) return
    setTray(undefined); setSuggest(false); setSelectedId(undefined); setCapturing(true)
    try {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const complete = await map.current?.readyForExport()
      const image = await window.atlas.capture()
      setExported({ image, partial: !complete }); setReturnTo(undefined); setView('export')
    } catch (err) { report(err) } finally { setCapturing(false) }
  }

  function statusRows() {
    return statuses.map(status => <button type="button" className={`status-row ${statusFilter.has(status) ? '' : 'disabled-status'}`} key={status} aria-pressed={statusFilter.has(status)} onClick={() => toggleStatus(status)}>
      <Dot status={status} /><span>{status}</span><b>{counts[status]}</b>
    </button>)
  }
  return <main className={`atlas ${capturing ? 'exporting' : ''}`} onKeyDown={event => {
    if (event.key !== 'Escape' || view) return
    if (placing) finishPlacing()
    else if (tray || suggest) { setTray(undefined); setSuggest(false) }
    else closeProfile()
  }}>
    {loaded && <AtlasMap ref={map} people={shown} selected={placing ? undefined : selected} placing={Boolean(placing)} candidate={candidate} heat={heat} boundaries={boundaries} provider={provider}
      view={prefs.view} onView={onMapView} onTiles={setTileError} onSource={setMapSource}
      onSelect={id => { const person = shown.find(p => p.id === id); if (person) select(person, false) }}
      onEmpty={closeProfile} onPlace={(lat, lng) => setCandidate({ lat, lng })}>
      {selected && <Profile key={selected.id} person={selected} close={closeProfile} edit={() => showEditor(selected)} place={() => startPlacing(selected)}
        archive={() => void changeState(selected, 'archive')} remove={() => void changeState(selected, 'remove')} saveNote={value => saveNote(selected, value)}
        onMail={() => void window.atlas.mail(selected.id).catch(report)} dirty={dirty} onDirty={setDirty} />}
    </AtlasMap>}

    <div className="upper-left map-ui" ref={trayArea}>
      <div className="toolbar">
        <div className="search-box floating">
          <Search aria-hidden="true" />
          <input ref={search} role="combobox" aria-label="Reiseberater suchen" aria-autocomplete="list" aria-expanded={showSuggestions} aria-controls="suggestions"
            aria-activedescendant={showSuggestions && cursor >= 0 ? `result-${cursor}` : undefined} placeholder="Name, Ort oder PLZ suchen"
            value={query} onFocus={() => { setSuggest(true); setTray(undefined) }} onChange={event => changeQuery(event.target.value)} onKeyDown={event => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                if (!results.length) return
                event.preventDefault(); setSuggest(true)
                setCursor(previous => event.key === 'ArrowDown' ? (previous + 1) % results.length : (previous < 0 ? results.length - 1 : (previous - 1 + results.length) % results.length))
              } else if (event.key === 'Enter' && showSuggestions && results.length) {
                event.preventDefault(); select(results[Math.max(cursor, 0)], true)
              } else if (event.key === 'Escape' && suggest) { event.stopPropagation(); setSuggest(false) }
            }} />
          {query && <IconButton label="Suche leeren" onClick={() => { changeQuery(''); search.current?.focus() }}><X /></IconButton>}
        </div>
        <IconButton label="Statusfilter" aria-expanded={tray === 'filter'} className={`floating square ${statusFilter.size < statuses.length ? 'has-filter' : ''}`} onClick={() => toggleTray('filter')}><SlidersHorizontal /></IconButton>
        <IconButton label="Atlas-Menü" aria-expanded={tray === 'menu'} className="floating square" onClick={() => toggleTray('menu')}><Menu /></IconButton>
      </div>
      {showSuggestions && <div id="suggestions" role="listbox" className="floating suggestions">
        {results.length ? results.map((person, i) => <button type="button" tabIndex={-1} role="option" aria-selected={cursor === i} id={`result-${i}`} key={person.id} className={cursor === i ? 'highlighted' : ''} onMouseDown={event => event.preventDefault()} onClick={() => select(person, true)}>
          <Photo person={person} /><span><strong>{fullName(person)}</strong><small>{person.city || 'Ort fehlt'}{!hasPoint(person) && ' · Ohne Position'}</small></span><StatusBadge status={person.status} />
        </button>) : <div className="no-results">Keine passenden Reiseberater.</div>}
      </div>}
      {tray === 'filter' && <div className="floating tray filter-tray"><div className="tray-title"><b>Statusfilter</b><button className="text-button" onClick={() => setStatusFilter(allStatuses())}>Alle anzeigen</button></div>{statusRows()}</div>}
      {tray === 'menu' && <nav className="floating tray menu-tray" aria-label="Atlas-Menü">{menuItems.map(([target, label, Icon]) => <button type="button" key={target} onClick={() => open(target)}><Icon />{label}</button>)}</nav>}
    </div>

    <div className="upper-right map-ui">
      {collapsed ? <IconButton className="floating square" label="Übersicht einblenden" onClick={() => preferences({ collapsed: false })}><ChartNoAxesColumnIncreasing /></IconButton> :
        <section className="floating overview" aria-label="Übersicht">
          <div className="overview-heading"><h1>Übersicht</h1><IconButton label="Übersicht einklappen" onClick={() => preferences({ collapsed: true })}><ChevronRight /></IconButton></div>
          <button type="button" className="total" title="Alle Statusfilter zurücksetzen" onClick={() => setStatusFilter(allStatuses())}><strong>{active.length}</strong><span>Reiseberater insgesamt</span></button>
          <div className="status-list">{statusRows()}</div>
        </section>}
    </div>

    {welcome && <section className="floating welcome map-ui">
      <div className="welcome-icon"><MapPin /></div><div className="welcome-copy"><h2>Willkommen bei Atlas</h2><p>Importieren Sie Ihre Excel-Datei, um Ihre Reiseberater auf der Karte anzuzeigen.</p></div>
      <div className="welcome-actions"><button type="button" className="primary" disabled={busyFile} onClick={() => void chooseExcel()}><FileSpreadsheet />Excel-Datei importieren</button><button type="button" className="text-button" onClick={() => showEditor()}>Reiseberater manuell hinzufügen</button></div>
    </section>}
    {placing && <div className="floating placement map-ui">
      <MapPin /><div><strong>Position korrigieren · {fullName(placing)}</strong><p>{candidate ? 'Position ausgewählt. Sie können den Pin verschieben oder die Position speichern.' : 'Klicken Sie auf die gewünschte Position auf der Karte.'}</p></div>
      <button className="secondary" onClick={finishPlacing}>Abbrechen</button><button className="primary" disabled={!candidate} onClick={() => void savePosition()}>Position speichern</button>
    </div>}
    {tileError && !placing && <div className="tile-alert floating map-ui" role="status"><WifiOff />Karte teilweise offline</div>}

    <div ref={layerArea} className="lower-left map-ui">
      {tray === 'layers' && <div className="floating tray layers-tray"><label className="check-label"><input type="checkbox" checked={boundaries} onChange={event => preferences({ boundaries: event.target.checked })} />Bundesländergrenzen</label></div>}
      <div className="layer-toolbar floating">
        <button type="button" aria-pressed={!heat} onClick={() => showHeat(false)}><MapIcon />Karte</button>
        <button type="button" aria-pressed={heat} onClick={() => showHeat(true)}><Flame />Heatmap</button>
        <IconButton label="Kartenebenen" aria-expanded={tray === 'layers'} onClick={() => toggleTray('layers')}><Layers2 /></IconButton>
      </div>
    </div>
    <div className="lower-right map-ui">
      <div className="floating vertical-tools">
        <IconButton label="Karte als PNG exportieren" disabled={Boolean(placing)} onClick={() => void capture()}><ImageDown /></IconButton>
        <IconButton label="Vollbild umschalten" onClick={() => void window.atlas.fullscreen().catch(report)}><Maximize /></IconButton>
      </div>
      <div className="floating vertical-tools">
        <IconButton label="Vergrößern" onClick={() => map.current?.zoom(1)}><Plus /></IconButton>
        <IconButton label="Verkleinern" onClick={() => map.current?.zoom(-1)}><Minus /></IconButton>
        <IconButton label="Deutschlandansicht zurücksetzen" onClick={() => { if (canDiscard()) { setSelectedId(undefined); map.current?.reset() } }}><Crosshair /></IconButton>
        {positionsExist && <IconButton label="Sichtbare Reiseberater einpassen" onClick={() => { if (canDiscard()) { setSelectedId(undefined); map.current?.fit(shown) } }}><Users /></IconButton>}
      </div>
    </div>
    <div className="attribution">
      {mapSource === 'natural' ? <button onClick={() => void window.atlas.source('natural').catch(report)}>Natural Earth</button> :
        mapSource === 'osm' ? <button onClick={() => void window.atlas.source('osm').catch(report)}>© OpenStreetMap-Mitwirkende</button> :
        <><button onClick={() => void window.atlas.source('basemap').catch(report)}>© GeoBasis-DE / BKG (2026)</button> <button onClick={() => void window.atlas.source('ccby').catch(report)}>CC BY 4.0</button></>}
      {boundaries && <><span> · </span><button onClick={() => void window.atlas.source('bkg').catch(report)}>© BKG (2026)</button> <button onClick={() => void window.atlas.source('license').catch(report)}>dl-de/by-2-0</button><span>, bearbeitet · </span><button onClick={() => void window.atlas.source('bkgSources').catch(report)}>Datenquellen</button></>}
    </div>
    {capturing && <div className="floating export-legend">
      {heat ? <span>Heatmap · Dichte der Reiseberater</span> : <strong>Status</strong>}
      {statuses.filter(status => statusFilter.has(status)).map(status => <span key={status}><Dot status={status} />{status}</span>)}
    </div>}
    {message && <div className={`floating toast map-ui ${message.error ? 'error-toast' : ''}`} role={message.error ? 'alert' : 'status'}><span>{message.text}</span><IconButton label="Meldung schließen" onClick={() => setMessage(undefined)}><X /></IconButton></div>}

    {view === 'manage' && <Manage people={people} initial={manageQuery} positions={positionReview} close={closeDialog} add={() => showEditor(undefined, 'manage')}
      edit={person => showEditor(person, 'manage')} state={(person, action) => void changeState(person, action)} place={startPlacing} />}
    {view === 'editor' && <Editor key={editing?.id ?? 'new'} person={editing} close={closeDialog} save={save} dirty={dirty} onDirty={setDirty} />}
    {view === 'excel' && workbook && <ExcelImport workbook={workbook} close={closeDialog} complete={async (initial, changed) => {
      const current = await refresh()
      setWorkbook(undefined); setView(returnTo); setReturnTo(undefined)
      if (initial) { setQuery(''); setStatusFilter(allStatuses()); map.current?.fit(current.people.filter(person => !person.archived)) }
      notify(changed ? `${changed} Profile importiert oder aktualisiert.` : 'Import abgeschlossen. Profildaten waren bereits aktuell.')
    }} />}
    {view === 'settings' && <Settings people={people} prefs={prefs} version={version} close={closeDialog} refresh={closeDialog} provider={value => preferences({ provider: value })}
      excel={() => void chooseExcel('settings')} sync={() => open('sync', 'settings')} backup={() => open('backup', 'settings')} report={report}
      positions={() => { open('manage', 'settings'); setPositionReview(true) }} />}
    {view === 'backup' && <Backup close={closeDialog} restored={async () => {
      lastView.current = undefined
      const current = await refresh()
      setPrefs(current.settings); setQuery(''); setStatusFilter(allStatuses()); setSelectedId(undefined)
      map.current?.restore(current.settings.view)
    }} />}
    {view === 'sync' && <Sync close={closeDialog} refresh={refresh} />}
    {view === 'export' && exported && <ExportPreview {...exported} close={closeDialog} saved={() => { closeDialog(); notify('Karte als PNG gespeichert.') }} />}
  </main>
}
