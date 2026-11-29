import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [directory] = process.argv.slice(2)
if (!directory) throw new Error('Usage: node scripts/prepare-overview.mjs <Natural Earth GeoJSON directory>')

const read = async file => JSON.parse(await readFile(join(directory, `${file}.geojson`), 'utf8')).features
const [countries, rivers, lakes, places] = await Promise.all([
  read('ne_50m_admin_0_countries'),
  read('ne_50m_rivers_lake_centerlines'),
  read('ne_50m_lakes'),
  read('ne_10m_populated_places')
])

const primary = new Set(['Berlin', 'Hamburg', 'München', 'Köln', 'Frankfurt am Main', 'Stuttgart', 'Leipzig', 'Dresden', 'Hannover', 'Nürnberg',
  'Amsterdam', 'Brüssel', 'Paris', 'Kopenhagen', 'Prag', 'Wien', 'Zürich', 'Warschau'])
const secondary = new Set(['Kiel', 'Rostock', 'Lübeck', 'Bremen', 'Potsdam', 'Magdeburg', 'Schwerin',
  'Düsseldorf', 'Dortmund', 'Münster', 'Bielefeld', 'Erfurt', 'Kassel', 'Mainz', 'Saarbrücken', 'Karlsruhe',
  'Freiburg im Breisgau', 'Regensburg', 'Augsburg', 'Ulm', 'Chemnitz'])
const majorRivers = new Set(['Danube', 'Elbe', 'Oder', 'Rhine'])
const regionalLake = coordinates => typeof coordinates[0] === 'number'
  ? coordinates[0] >= -12 && coordinates[0] <= 29 && coordinates[1] >= 42 && coordinates[1] <= 62
  : coordinates.some(regionalLake)
const round = values => typeof values[0] === 'number'
  ? values.slice(0, 2).map(value => Number(value.toFixed(4)))
  : values.map(round)
const feature = (source, properties) => ({
  type: 'Feature',
  properties,
  geometry: { type: source.geometry.type, coordinates: round(source.geometry.coordinates) }
})

const features = [
  ...countries.map(item => feature(item, { kind: 'country', germany: item.properties.ADM0_A3 === 'DEU' })),
  ...lakes.filter(item => regionalLake(item.geometry.coordinates)).map(item => feature(item, { kind: 'lake' })),
  ...rivers.filter(item => majorRivers.has(item.properties.name)).map(item => feature(item, { kind: 'river' }))
]
const names = new Set()
for (const item of [...places].sort((a, b) => b.properties.POP_MAX - a.properties.POP_MAX)) {
  const { NAME, NAME_DE, ADM0_A3 } = item.properties
  const name = ADM0_A3 === 'DEU' && NAME === 'Frankfurt' ? 'Frankfurt am Main'
    : ADM0_A3 === 'DEU' && NAME === 'Freiburg' ? 'Freiburg im Breisgau' : (NAME_DE || NAME)
  if (names.has(name) || (!primary.has(name) && (!secondary.has(name) || ADM0_A3 !== 'DEU'))) continue
  names.add(name)
  features.push(feature(item, { kind: 'city', name, primary: primary.has(name), domestic: ADM0_A3 === 'DEU' }))
}
if (!names.has('Berlin') || !names.has('München') || names.size < 25) throw new Error('Incomplete overview place data')
await writeFile('public/data/overview.geojson', JSON.stringify({ type: 'FeatureCollection', features }) + '\n')
