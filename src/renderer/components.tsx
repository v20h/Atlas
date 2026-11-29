import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, FileText, Mail, MapPin, Pencil, X } from 'lucide-react'
import { accuracyLabel, colors, fullName, type Person, type Status } from './types'

export function IconButton({ label, children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" title={label} aria-label={label} className={`icon-button ${className}`} {...props}>{children}</button>
}
export function Dot({ status }: { status: Status }) {
  return <span aria-hidden="true" className="status-dot" style={{ backgroundColor: colors[status] }} />
}
export function StatusBadge({ status }: { status: Status }) {
  return <span className="status-badge" style={{ color: colors[status] }}><Dot status={status} />{status}</span>
}
export function Photo({ person, className = '' }: { person: Person; className?: string }) {
  const url = `/photos/${person.id}?v=${encodeURIComponent(person.photo_at ?? '')}`
  const [failed, setFailed] = useState<string>()
  return person.has_photo && failed !== url ? <img className={`portrait ${className}`} src={url} alt="" onError={() => setFailed(url)} /> : null
}
export function Modal({ title, children, onClose, wide = false, locked = false }: { title: string; children: ReactNode; onClose(): void; wide?: boolean; locked?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className={`dialog ${wide ? 'dialog-wide' : ''}`} aria-label={title} onCancel={event => { event.preventDefault(); if (!locked) onClose() }}>
    <div className="dialog-header"><h2>{title}</h2><IconButton label="Schließen" onClick={onClose} disabled={locked}><X /></IconButton></div>
    {children}
  </dialog>
}

export function Profile({ person, close, edit, place, archive, remove, saveNote, onMail, dirty, onDirty }: {
  person: Person; close(): void; edit(): void; place(): void; archive(): void; remove(): void; saveNote(value: string): Promise<void>; onMail(): void; dirty: boolean; onDirty(value: boolean): void
}) {
  const [expanded, setExpanded] = useState(false)
  const [more, setMore] = useState(false)
  const [draft, setDraft] = useState(person.notes)
  const [loading, setLoading] = useState(false)
  const [saved, setSaved] = useState(false)
  return <article className="profile" aria-label={`Profil von ${fullName(person)}`}>
    <div className="profile-top">
      <Photo person={person} />
      <div><h2>{fullName(person)}</h2><StatusBadge status={person.status} /></div>
      <IconButton label="Profil schließen" onClick={close}><X /></IconButton>
    </div>
    <div className="profile-info">
      <div className="contact-line"><MapPin />
        <div><div>{person.street || 'Straße fehlt'}</div><div>{[person.postcode, person.city].filter(Boolean).join(' ') || 'Ort fehlt'}</div>
          <small>{accuracyLabel(person)}</small>
        </div>
      </div>
      {person.email && <div className="contact-line"><Mail /><a href={`mailto:${person.email}`} onClick={event => { event.preventDefault(); onMail() }}>{person.email}</a></div>}
    </div>
    <div className="notes">
      <button type="button" className="notes-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <FileText /><span>{person.notes ? 'Notizen' : 'Notizen hinzufügen …'}</span>{expanded ? <ChevronDown /> : <ChevronRight />}
      </button>
      {!expanded && person.notes && <p className="note-preview">{person.notes}</p>}
      {expanded && <div className="note-editor">
        <textarea aria-label="Persönliche Notizen" rows={4} maxLength={20000} placeholder="Persönliche Notizen" value={draft} onChange={event => {
          setDraft(event.target.value); onDirty(event.target.value !== person.notes); setSaved(false)
        }} />
        <div>{saved && <small role="status">Gespeichert</small>}<button className="primary compact" type="button" disabled={!dirty || loading} onClick={async () => {
          setLoading(true)
          try { await saveNote(draft); setSaved(true); onDirty(false) } catch { /* Reported by the application. */ }
          finally { setLoading(false) }
        }}>Speichern</button></div>
      </div>}
    </div>
    <div className="profile-actions">
      <button type="button" className="text-button" onClick={edit}><Pencil />Bearbeiten</button>
      <button type="button" className="text-button neutral" aria-expanded={more} onClick={() => setMore(!more)}>Aktionen <ChevronDown /></button>
    </div>
    {more && <div className="profile-more">
      <button type="button" onClick={place}>Position korrigieren</button>
      <button type="button" onClick={archive}>Archivieren</button>
      <button type="button" className="danger-text" onClick={remove}>Entfernen</button>
    </div>}
  </article>
}
