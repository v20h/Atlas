import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import 'leaflet.markercluster'
import 'leaflet.heat'
import { buildOverview, placeOverviewLabels, streetRaster, streetTileMinZoom, type MapProvider, type MapSource } from './basemap'
import { colors, fullName, hasPoint, statuses, type Person, type Preferences, type Status } from './types'

declare module 'leaflet' {
  function heatLayer(points: Array<[number, number, number]>, options: object): Layer
}

export interface MapHandle {
  zoom(delta: number): void
  reset(): void
  fit(people: Person[]): void
  restore(view?: Preferences['view']): void
  select(person: Person): void
  readyForExport(): Promise<boolean>
}
interface Props {
  people: Person[]
  selected?: Person
  placing: boolean
  candidate?: { lat: number; lng: number }
  heat: boolean
  boundaries: boolean
  provider: MapProvider
  view?: Preferences['view']
  onView(view: [number, number, number]): void
  onSelect(id: string): void
  onEmpty(): void
  onPlace(lat: number, lng: number): void
  onTiles(broken: boolean): void
  onSource(source: MapSource): void
  children?: ReactNode
}
const germany: L.LatLngBoundsLiteral = [[47.22, 5.85], [55.1, 15.12]]
const pinIcon = (status: Status, selected: boolean) => L.divIcon({
  className: `atlas-pin${selected ? ' is-selected' : ''}`,
  html: `<svg viewBox="0 0 30 38" aria-hidden="true"><path fill="${colors[status]}" stroke="#fff" stroke-width="2" d="M15 2C7.8 2 2 7.5 2 14.6c0 9 9.9 19.3 12 21.3a1.4 1.4 0 0 0 2 0c2.1-2 12-12.3 12-21.3C28 7.5 22.2 2 15 2Z"/><circle cx="15" cy="14.6" r="4.3" fill="#fff"/></svg>`,
  iconSize: [28, 36], iconAnchor: [14, 35], tooltipAnchor: [0, -31]
})
type StatusMarker = L.Marker & { atlasStatus: Status }
function clusterIcon(cluster: L.MarkerCluster) {
  const markers = cluster.getAllChildMarkers() as StatusMarker[]
  const count = markers.length
  let offset = 0
  const stops = statuses.flatMap(status => {
    const portion = markers.filter(marker => marker.atlasStatus === status).length * 100 / count
    if (!portion) return []
    const start = offset
    offset += portion
    return [`${colors[status]} ${start.toFixed(2)}% ${offset.toFixed(2)}%`]
  })
  const accessible = `${count} Reiseberater, zum Vergrößern auswählen`
  const fill = stops.length === 1 ? colors[markers[0].atlasStatus] : `conic-gradient(${stops.join(',')})`
  return L.divIcon({ className: 'atlas-cluster', iconSize: [43, 43], iconAnchor: [22, 22],
    html: `<span class="cluster-ring" role="img" aria-label="${accessible}" style="background:${fill}"><b>${count}</b></span>` })
}

export const AtlasMap = forwardRef<MapHandle, Props>(function AtlasMap(props, ref) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map>(null)
  const layer = useRef<L.TileLayer>(null)
  const overviewReady = useRef(false)
  const updateLabels = useRef(() => {})
  const cluster = useRef<L.MarkerClusterGroup>(null)
  const markers = useRef(new Map<string, StatusMarker>())
  const popup = useRef<L.Popup>(null)
  const flyingTo = useRef<string>(undefined)
  const callback = useRef(props)
  callback.current = props
  const [popupTarget, setPopupTarget] = useState<HTMLDivElement | null>(null)
  const markerKey = JSON.stringify(props.people.map(({ id, first, last, status, lat, lng }) => [id, first, last, status, lat, lng]))

  function fitDefault(instance: L.Map) {
    instance.fitBounds(germany, { paddingTopLeft: [22, 38], paddingBottomRight: [22, 40], animate: false, maxZoom: 7 })
  }

  useEffect(() => {
    const element = container.current!
    const instance = L.map(element, { zoomControl: false, attributionControl: false, zoomSnap: 0.25, zoomDelta: 0.75, wheelDebounceTime: 65, wheelPxPerZoomLevel: 85, minZoom: 4, maxZoom: 19, worldCopyJump: true, preferCanvas: false, closePopupOnClick: false })
    map.current = instance
    instance.createPane('overview').style.zIndex = '190'
    instance.createPane('overview-labels').style.zIndex = '191'
    instance.createPane('basemap').style.zIndex = '200'
    const view = callback.current.view
    if (view) instance.setView([view[0], view[1]], view[2])
    else fitDefault(instance)
    instance.on('moveend', () => {
      const center = instance.getCenter().wrap()
      callback.current.onView([center.lat, center.lng, instance.getZoom()])
    })
    instance.on('click', event => {
      if (callback.current.placing) callback.current.onPlace(event.latlng.lat, event.latlng.lng)
      else callback.current.onEmpty()
    })
    const observer = new ResizeObserver(() => instance.invalidateSize({ debounceMoveend: true }))
    observer.observe(element)
    return () => { observer.disconnect(); instance.remove(); map.current = null }
  }, [])

  function visibleTilesLoaded() {
    const rect = container.current!.getBoundingClientRect()
    const tiles = [...container.current!.querySelectorAll<HTMLImageElement>('.leaflet-tile-container img')]
      .filter(image => {
        const box = image.getBoundingClientRect()
        return box.right > rect.left + 1 && box.bottom > rect.top + 1 && box.left < rect.right - 1 && box.top < rect.bottom - 1
      })
    return tiles.length > 0 && tiles.every(tile => tile.complete && tile.naturalWidth > 0 && tile.classList.contains('leaflet-tile-loaded'))
  }

  useEffect(() => {
    const instance = map.current!
    const abort = new AbortController()
    const minimal = props.provider === 'minimal'
    const useOsm = props.provider !== 'basemap'
    // The tile level is rounded, but Leaflet prunes against the fractional map zoom.
    const tiles = L.tileLayer(streetRaster[useOsm ? 'osm' : 'basemap'], {
      pane: 'basemap', minZoom: minimal ? streetTileMinZoom - 0.5 : 4, maxZoom: 19, maxNativeZoom: useOsm ? 19 : 18,
      keepBuffer: 2
    })
    let background: Awaited<ReturnType<typeof buildOverview>>
    let timer = 0
    let labelFrame = 0
    const relabel = () => {
      if (!minimal || layer.current) return
      cancelAnimationFrame(labelFrame)
      labelFrame = requestAnimationFrame(() => { if (container.current) placeOverviewLabels(container.current) })
    }
    updateLabels.current = relabel
    const check = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (layer.current === tiles) callback.current.onTiles(!visibleTilesLoaded())
      }, 850)
    }
    const setLayer = () => {
      const zoom = instance.getZoom()
      container.current?.classList.toggle('show-place-labels', zoom >= 5.25)
      container.current?.classList.toggle('show-regional-places', zoom >= 7.75)
      const streetsVisible = !minimal || Math.round(zoom) >= streetTileMinZoom
      container.current?.classList.toggle('street-detail', minimal && streetsVisible)
      if (!streetsVisible) {
        layer.current = null
        window.clearTimeout(timer)
        callback.current.onSource('natural')
        callback.current.onTiles(false)
      } else {
        callback.current.onSource(useOsm ? 'osm' : 'bkg')
        if (layer.current !== tiles) {
          layer.current = tiles
          callback.current.onTiles(false)
          check()
        }
      }
    }
    overviewReady.current = false
    if (minimal) void buildOverview(abort.signal).then(value => {
      if (abort.signal.aborted || !value) return
      background = value
      background.geometry.addTo(instance)
      overviewReady.current = true
      relabel()
    }).catch(() => {
      if (!abort.signal.aborted && !layer.current) callback.current.onTiles(true)
    })
    tiles.on('loading load tileerror', check)
    instance.on('zoomend', setLayer)
    instance.on('moveend', relabel)
    setLayer()
    tiles.addTo(instance)
    return () => {
      abort.abort()
      window.clearTimeout(timer)
      cancelAnimationFrame(labelFrame)
      instance.off('zoomend', setLayer)
      instance.off('moveend', relabel)
      tiles.remove()
      background?.geometry.remove()
      background?.renderer.remove()
      layer.current = null
      overviewReady.current = false
    }
  }, [props.provider])

  useEffect(() => {
    if (!props.boundaries) return
    const instance = map.current!
    const abort = new AbortController()
    let overlay: L.GeoJSON | undefined
    fetch(new URL('data/states.geojson', document.baseURI), { signal: abort.signal }).then(response => {
      if (!response.ok) throw new Error()
      return response.json()
    }).then(data => {
      if (!abort.signal.aborted) overlay = L.geoJSON(data, { interactive: false, style: { color: '#66828b', opacity: 0.62, weight: 1.15, fill: false, dashArray: '4 4' } }).addTo(instance)
    }).catch(() => {})
    return () => { abort.abort(); overlay?.remove() }
  }, [props.boundaries])

  useEffect(() => {
    if (!props.placing || !props.candidate) return
    const marker = L.marker(props.candidate, { icon: pinIcon('Classic', true), draggable: true, zIndexOffset: 2000, title: 'Gewählte Position' }).addTo(map.current!)
    marker.on('dragend', () => {
      const point = marker.getLatLng()
      callback.current.onPlace(point.lat, point.lng)
    })
    return () => { marker.remove() }
  }, [props.placing, props.candidate])

  useEffect(() => {
    const instance = map.current!
    const people = props.people.filter(hasPoint)
    if (props.heat && !props.placing) {
      const heating = L.heatLayer(people.map(person => [person.lat, person.lng, 1]), {
        radius: 29, blur: 24, maxZoom: 10, minOpacity: 0.4,
        gradient: { 0.2: '#4779df', 0.48: '#31ccb0', 0.69: '#f1cf45', 0.86: '#f58f43', 1: '#db3f77' }
      }).addTo(instance)
      updateLabels.current()
      return () => { heating.remove() }
    }
    const group = L.markerClusterGroup({ maxClusterRadius: zoom => zoom < 8 ? 54 : 41, showCoverageOnHover: false, iconCreateFunction: clusterIcon, spiderfyDistanceMultiplier: 1.25, animate: false })
    cluster.current = group
    for (const person of people) {
      const marker = L.marker([person.lat, person.lng], { icon: pinIcon(person.status, false), title: fullName(person), alt: fullName(person), keyboard: true, riseOnHover: true }) as StatusMarker
      marker.atlasStatus = person.status
      const caption = document.createElement('span')
      caption.textContent = fullName(person)
      marker.bindTooltip(caption, { direction: 'top', opacity: 1, className: 'atlas-tooltip' })
      marker.on('click', event => {
        L.DomEvent.stopPropagation(event.originalEvent)
        marker.closeTooltip()
        if (callback.current.placing) callback.current.onPlace(event.latlng.lat, event.latlng.lng)
        else callback.current.onSelect(person.id)
      })
      markers.current.set(person.id, marker)
    }
    group.addLayers([...markers.current.values()])
    group.addTo(instance)
    group.on('spiderfied unspiderfied', () => updateLabels.current())
    updateLabels.current()
    return () => { group.remove(); cluster.current = null; markers.current.clear() }
  }, [markerKey, props.heat, props.placing])

  useEffect(() => {
    const person = props.selected
    const instance = map.current
    if (!instance || !person || !hasPoint(person)) { setPopupTarget(null); return }
    const marker = markers.current.get(person.id)
    if (!marker) { setPopupTarget(null); return }
    let active = true
    const target = document.createElement('div')
    marker.setIcon(pinIcon(person.status, true))
    marker.setZIndexOffset(1000)
    const open = () => {
      if (!active || popup.current) return
      popup.current = L.popup({ className: 'atlas-leaflet-popup', closeButton: false, autoClose: false, closeOnEscapeKey: false, maxWidth: 342,
        minWidth: 304, offset: L.point(0, -32), autoPan: false })
        .setLatLng(marker.getLatLng()).setContent(target).addTo(instance)
      setPopupTarget(target)
    }
    const showMarker = () => {
      if (!active) return
      if (instance.hasLayer(marker)) open()
      else cluster.current?.zoomToShowLayer(marker, open)
    }
    if (flyingTo.current === person.id) instance.once('moveend', showMarker)
    else showMarker()
    return () => {
      active = false
      instance.off('moveend', showMarker)
      popup.current?.remove()
      popup.current = null
      marker.setIcon(pinIcon(person.status, false))
      marker.setZIndexOffset(0)
    }
  }, [props.selected?.id, props.selected?.status, props.selected?.lat, props.selected?.lng, markerKey, props.heat, props.placing])

  useEffect(() => {
    if (!popupTarget) return
    let frame = 0
    const keepVisible = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const opened = popup.current
        const instance = map.current
        if (!opened || !instance || !popupTarget.isConnected) return
        opened.update()
        const card = popupTarget.getBoundingClientRect()
        const rect = container.current!.getBoundingClientRect()
        const top = rect.top + 82
        const bottom = rect.bottom - 42
        const left = rect.left + 24
        const right = rect.right - (card.top < rect.top + 293 ? 235 : 78)
        const dx = card.right > right ? card.right - right : Math.min(0, card.left - left)
        const dy = card.top < top ? card.top - top : Math.max(0, card.bottom - bottom)
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) instance.panBy([dx, dy], { animate: false })
      })
    }
    const observer = new ResizeObserver(keepVisible)
    observer.observe(popupTarget)
    keepVisible()
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [popupTarget])

  useImperativeHandle(ref, () => ({
    zoom(delta) { if (delta > 0) map.current?.zoomIn(); else map.current?.zoomOut() },
    reset() { if (map.current) fitDefault(map.current) },
    fit(people) {
      const positions = people.filter(hasPoint).map(person => L.latLng(person.lat, person.lng))
      if (positions.length && map.current) map.current.fitBounds(L.latLngBounds(positions), { paddingTopLeft: [44, 78], paddingBottomRight: [92, 66], maxZoom: 11, animate: false })
    },
    restore(view) { if (view) map.current?.setView([view[0], view[1]], view[2]); else if (map.current) fitDefault(map.current) },
    select(person) {
      if (!hasPoint(person) || !map.current) return
      const instance = map.current
      instance.stop()
      const target = L.latLng(person.lat, person.lng)
      const zoom = Math.max(instance.getZoom(), 12)
      if (instance.getCenter().equals(target) && instance.getZoom() === zoom) return
      flyingTo.current = person.id
      instance.once('moveend', () => { flyingTo.current = undefined })
      instance.flyTo(target, zoom, { duration: 0.55 })
    },
    async readyForExport() {
      map.current?.stop()
      const end = Date.now() + 6500
      do {
        if (layer.current ? !layer.current.isLoading() && visibleTilesLoaded() : overviewReady.current) return true
        await new Promise(resolve => window.setTimeout(resolve, 100))
      } while (Date.now() < end)
      return false
    }
  }))

  const classes = ['map', props.placing && 'placing', props.provider === 'osm' && 'muted-tiles', props.provider === 'minimal' && 'minimal-map']
  return <><div ref={container} className={classes.filter(Boolean).join(' ')} aria-label="Interaktive Karte von Deutschland" />{popupTarget && props.children && createPortal(props.children, popupTarget)}</>
})
