import L from 'leaflet'

export type MapProvider = 'minimal' | 'osm' | 'basemap'
export type MapSource = 'natural' | 'osm' | 'bkg'
export const overviewMaxZoom = 10
export const streetRaster = {
  osm: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  basemap: 'https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png',
  grey: 'https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_grau/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png'
}

type OverviewProperties = {
  kind: 'country' | 'lake' | 'river'
  germany?: boolean
} | {
  kind: 'city'
  name: string
  primary: boolean
  domestic: boolean
}
type OverviewData = GeoJSON.FeatureCollection<GeoJSON.Geometry, OverviewProperties>

let overview: Promise<OverviewData> | undefined
function loadOverview() {
  overview ??= fetch(new URL('data/overview.geojson', document.baseURI)).then(async response => {
    if (!response.ok) throw new Error('Die Grundkarte konnte nicht geladen werden.')
    return await response.json() as OverviewData
  }).catch(error => { overview = undefined; throw error })
  return overview
}

export async function buildOverview(signal: AbortSignal) {
  const data = await loadOverview()
  if (signal.aborted) return
  const renderer = L.svg({ pane: 'overview' })
  const options: L.GeoJSONOptions<OverviewProperties> & L.PathOptions = {
    renderer,
    pane: 'overview',
    interactive: false,
    style: feature => {
      switch (feature?.properties.kind) {
        case 'country': return {
          color: feature.properties.germany ? '#a8baad' : '#cbd6ce', weight: feature.properties.germany ? 1.15 : 0.7,
          fillColor: feature.properties.germany ? '#e5eddf' : '#f0f3eb', fillOpacity: 1, opacity: 1
        }
        case 'river': return { color: '#aacdd8', weight: 0.9, opacity: 0.85, fill: false }
        default: return { stroke: false, fillColor: '#dcebef', fillOpacity: 1 }
      }
    },
    pointToLayer: ({ properties }, latlng) => {
      if (properties.kind !== 'city') return L.layerGroup()
      const label = document.createElement('span')
      label.textContent = properties.name
      const prominence = properties.primary ? (properties.domestic ? 'domestic' : 'neighbor') : 'regional'
      return L.marker(latlng, {
        pane: 'overview-labels', keyboard: false, interactive: false,
        icon: L.divIcon({ className: `overview-place ${prominence}`, html: label, iconSize: [0, 0], iconAnchor: [0, 0] })
      })
    }
  }
  return { geometry: L.geoJSON<OverviewProperties>(data, options), renderer }
}

export function placeOverviewLabels(map: HTMLElement) {
  const occupied = [...map.querySelectorAll('.atlas-pin, .atlas-cluster')].map(pin => pin.getBoundingClientRect())
  const viewport = map.getBoundingClientRect()
  for (const label of map.querySelectorAll<HTMLElement>('.overview-place span')) {
    const { width, height } = label.getBoundingClientRect()
    if (!width) continue
    const { x, y } = label.parentElement!.getBoundingClientRect()
    const offsets = [[6, -height / 2], [-width - 6, -height / 2], [25, -height / 2], [-width - 25, -height / 2],
      [-width / 2, -height - 24], [-width / 2, 24]]
    const box = offsets.map(([dx, dy]) => new DOMRect(x + dx, y + dy, width, height)).find(candidate =>
      candidate.left >= viewport.left && candidate.right <= viewport.right &&
      candidate.top >= viewport.top && candidate.bottom <= viewport.bottom &&
      !occupied.some(other => candidate.left < other.right + 3 && candidate.right > other.left - 3 &&
        candidate.top < other.bottom + 2 && candidate.bottom > other.top - 2))
    label.style.visibility = box ? '' : 'hidden'
    if (box) {
      label.style.transform = `translate(${box.x - x}px, ${box.y - y}px)`
      occupied.push(box)
    }
  }
}
