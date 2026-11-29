import { load } from 'cheerio'
import { setTimeout as delay } from 'node:timers/promises'
import { clean, fold, location } from './domain.mjs'

export const directoryUrl = 'https://reiseberatung.de/reiseberatung/'
const host = 'https://reiseberatung.de'
const normalizePhoto = filename => filename.replace(/-\d+x\d+(?=\.[a-z]+$)/i, '')
const blockedPicture = /(?:placeholder|platzhalter|default|avatar|dummy|logo|banner|no[-_]?image|kein[-_]?(?:foto|bild)|profilbild[-_]?dummy)/i
const urlOf = (value, route) => {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value, host)
    return url.origin === host && !url.username && !url.password && !url.search && !url.hash && route.test(url.pathname) ? url.href : null
  } catch { return null }
}
const profileUrl = value => urlOf(value, /^\/b\/[\w%-]+\/?$/)
const portraitUrl = value => {
  const url = urlOf(value, /^\/wp-content\/uploads\/\d{4}\/\d{2}\/[\w.%+~()'-]+\.(?:jpe?g|png|webp)$/i)
  return url && !blockedPicture.test(url.split('/').at(-1)) ? url : null
}

export function parseDirectory(html) {
  const $ = load(html)
  const script = $('script').toArray().map(node => $(node).text()).find(text => /\bvar mapsAdressList\s*=/.test(text))
  const match = script?.match(/\bvar mapsAdressList\s*=\s*(\[[\s\S]*?\])\s*;/)
  if (!match) throw new Error('Das öffentliche Reiseberaterverzeichnis hat sich geändert.')
  let data
  try { data = JSON.parse(match[1]) } catch { throw new Error('Die Profildaten des Verzeichnisses sind derzeit nicht lesbar.') }
  const rows = data.filter(row => Array.isArray(row) && row.length >= 9 && profileUrl(row[8]) && clean(row[1]) && clean(row[2]))
    .map(([, first, last, postcode, city, lat, lng, photo, url]) =>
      ({ first: clean(first), last: clean(last), postcode: clean(postcode), city: clean(city), lat, lng, photo: portraitUrl(photo), url: profileUrl(url) }))
  if (!rows.length) throw new Error('Im Reiseberaterverzeichnis wurden keine lesbaren Profile gefunden.')
  const shared = Map.groupBy(rows.filter(row => row.photo), row => normalizePhoto(row.photo))
  for (const group of shared.values()) if (new Set(group.map(row => row.url)).size > 1) for (const row of group) row.photo = null
  return rows
}

export function matchProfile(person, directory) {
  const sameName = directory.filter(row => fold(row.first) === fold(person.first) && fold(row.last) === fold(person.last))
  if (!sameName.length) return { kind: 'missing' }
  const samePlace = sameName.filter(row => row.postcode === person.postcode && /^\d{5}$/.test(person.postcode) &&
    fold(row.city) === fold(person.city) && Boolean(person.city))
  const unique = [...new Map(samePlace.map(row => [row.url, row])).values()]
  return unique.length === 1 ? { kind: 'match', entry: unique[0] } : { kind: 'ambiguous' }
}

export function profilePortrait(html, expected) {
  if (!expected) return null
  const $ = load(html)
  const photos = $('.image-widget-mobile img').toArray().map(node => portraitUrl($(node).attr('src'))).filter(Boolean)
  return photos.find(url => normalizePhoto(url) === normalizePhoto(expected)) ?? null
}

export function imageType(buffer) {
  if (buffer.length < 16) return null
  if (buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'image/jpeg'
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

export function permittedRedirect(original, current, target) {
  try {
    if (!target) return null
    const next = new URL(target, current).href
    const slug = profileUrl(original) && new URL(original).pathname.split('/').filter(Boolean).at(-1)
    if (slug) {
      const candidate = urlOf(next, /^\/(?:b|reiseberatung)\/[\w%-]+\/?$/)
      return candidate && new URL(candidate).pathname.split('/').filter(Boolean).at(-1) === slug ? candidate : null
    }
    const candidate = portraitUrl(next)
    return candidate && portraitUrl(original) && normalizePhoto(candidate) === normalizePhoto(original) ? candidate : null
  } catch { return null }
}

async function request(url, signal, maxBytes) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(12000)])
      let current = url
      let response
      for (let redirects = 0; redirects <= 3; redirects++) {
        response = await fetch(current, {
          redirect: 'manual', signal: timeout,
          headers: { 'User-Agent': 'Atlas/1.0 (internal travel consultant directory; manually initiated requests)' }
        })
        if (![301, 302, 303, 307, 308].includes(response.status)) break
        const next = permittedRedirect(url, current, response.headers.get('location'))
        await response.body?.cancel()
        if (!next || redirects === 3) throw new Error('redirect')
        current = next
      }
      if (response.status === 429 || response.status === 403) throw new Error('blocked')
      if (!response.ok) throw new Error('request')
      const chunks = []
      let total = 0
      for await (const chunk of response.body) {
        total += chunk.length
        if (total > maxBytes) throw new Error('size')
        chunks.push(chunk)
      }
      return Buffer.concat(chunks)
    } catch (error) {
      if (attempt || signal.aborted || ['blocked', 'size', 'redirect'].includes(error.message)) throw error
      await delay(900, undefined, { signal })
    }
  }
}

export async function synchronize(store, { signal, report, allowPositions, validatePhoto = () => true, fetchResource = request, wait = delay }) {
  const people = store.list().filter(row => !row.archived)
  const progress = { total: people.length, processed: 0, downloaded: 0, retained: 0, missing: 0, ambiguous: 0, errors: 0, positions: 0, done: false, cancelled: false, message: '' }
  const publish = () => report({ ...progress })
  publish()
  try {
    if (!people.length) return
    const directory = parseDirectory((await fetchResource(directoryUrl, signal, 8_000_000)).toString('utf8'))
    for (const person of people) {
      if (signal.aborted) break
      const current = store.get(person.id)
      if (!current || current.archived || ['first', 'last', 'city', 'postcode'].some(key => current[key] !== person[key])) continue
      const match = matchProfile(person, directory)
      let downloaded = false
      try {
        if (match.kind === 'ambiguous') progress.ambiguous++
        if (match.kind === 'match') {
          const { entry } = match
          if (entry.photo && !(current.has_photo && current.source_url === entry.url && Date.now() - Date.parse(current.photo_at) < 86_400_000)) {
            await wait(400, undefined, { signal })
            const html = (await fetchResource(entry.url, signal, 3_000_000)).toString('utf8')
            const url = profilePortrait(html, entry.photo)
            if (url) {
              await wait(400, undefined, { signal })
              const bytes = await fetchResource(url, signal, 8_000_000)
              const type = imageType(bytes)
              if (!type || !validatePhoto(bytes)) throw new Error('image')
              const latest = store.get(current.id)
              if (latest && !latest.archived && ['first', 'last', 'city', 'postcode'].every(key => latest[key] === current[key])) {
                const name = fold(`${current.first}_${current.last}`).replace(/[^a-z0-9_-]/g, '_').slice(0, 90)
                store.setPhoto(current.id, bytes, type, entry.url, `${name}_${current.id}.${type === 'image/jpeg' ? 'jpg' : type.split('/')[1]}`)
                progress.downloaded++
                downloaded = true
              }
            }
          }
          const latest = store.get(current.id)
          if (allowPositions && latest && !latest.archived && latest.accuracy !== 'exact' &&
              ['first', 'last', 'street', 'city', 'postcode'].every(key => latest[key] === current[key]) &&
              typeof entry.lat === 'number' && typeof entry.lng === 'number') {
            try {
              location(entry.lat, entry.lng)
              if (latest.lat !== entry.lat || latest.lng !== entry.lng) {
                store.position(current.id, entry.lat, entry.lng, 'public-directory', 'approximate')
                progress.positions++
              }
            } catch { /* Invalid public coordinate. Keep the local fallback. */ }
          }
        }
      } catch (error) {
        if (!signal.aborted) progress.errors++
        if (error.message === 'blocked') { progress.message = 'Die Website begrenzt derzeit den Zugriff. Bitte versuchen Sie es später erneut.'; break }
      } finally {
        if (!downloaded && current.has_photo) progress.retained++
        if (!downloaded && !current.has_photo) progress.missing++
        progress.processed++
        publish()
      }
    }
    if (!signal.aborted && !progress.message && progress.errors === 0) store.setting('lastSync', new Date().toISOString())
  } catch {
    if (!signal.aborted) progress.message = 'Die Website oder das öffentliche Verzeichnis konnte nicht gelesen werden. Vorhandene Bilder bleiben erhalten.'
  } finally {
    progress.done = true
    progress.cancelled = signal.aborted
    publish()
  }
}
