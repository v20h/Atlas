import { readFileSync } from 'node:fs'
import { clean, fold } from './domain.mjs'

export function postcodeResolver(filename) {
  const byPostcode = new Map()
  const byCity = new Map()
  for (const line of readFileSync(filename, 'utf8').split('\n')) {
    const [postcode, city, latitude, longitude] = line.trimEnd().split('\t')
    const lat = Number(latitude)
    const lng = Number(longitude)
    if (!/^\d{5}$/.test(postcode) || !city || !Number.isFinite(lat) || !Number.isFinite(lng)) continue
    const point = { postcode, city: fold(city), lat, lng }
    if (!byPostcode.has(postcode)) byPostcode.set(postcode, [])
    if (!byCity.has(point.city)) byCity.set(point.city, [])
    byPostcode.get(postcode).push(point)
    byCity.get(point.city).push(point)
  }
  return ({ postcode, city }) => {
    const name = fold(city)
    const postal = byPostcode.get(postcode)
    const local = byCity.get(name)
    const matches = postal?.filter(point => point.city === name)
    if (clean(city) && postal && !matches?.length) return null
    const candidates = matches?.length ? matches : postal ?? local
    if (!candidates?.length) return null
    const { lat, lng } = candidates[0]
    const spread = postcode ? 0.12 : 0.23
    if (candidates.some(point => Math.abs(point.lat - lat) > spread || Math.abs(point.lng - lng) > spread)) return null
    return {
      lat: candidates.reduce((sum, point) => sum + point.lat, 0) / candidates.length,
      lng: candidates.reduce((sum, point) => sum + point.lng, 0) / candidates.length,
      coordinate_source: postal ? 'postcode' : 'municipality'
    }
  }
}
