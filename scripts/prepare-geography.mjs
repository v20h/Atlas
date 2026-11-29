import { readFile, writeFile } from 'node:fs/promises'
import JSZip from 'jszip'

const [statesFile, postcodesFile] = process.argv.slice(2)
if (!statesFile || !postcodesFile) throw new Error('Usage: node scripts/prepare-geography.mjs states.json DE.zip')
const source = JSON.parse(await readFile(statesFile, 'utf8'))
const features = source.features.filter(({ properties }) => Number(properties.gf) === 9)
  .map(({ properties, geometry }) => ({ type: 'Feature', properties: { name: properties.gen, code: properties.ags }, geometry }))
if (features.length !== 16 || new Set(features.map(f => f.properties.code)).size !== 16) throw new Error('Expected all 16 BKG land-state features')
await writeFile('public/data/states.geojson', JSON.stringify({ type: 'FeatureCollection', features }))

const archive = await JSZip.loadAsync(await readFile(postcodesFile))
const data = await archive.file('DE.txt').async('string')
const rows = new Set()
for (const line of data.split(/\r?\n/)) {
  const [country, postcode, city, , , , , , , lat, lng] = line.split('\t')
  if (country === 'DE' && /^\d{5}$/.test(postcode) && city && lat && lng) rows.add([postcode, city, lat, lng].join('\t'))
}
if (rows.size < 6000) throw new Error('Postal dataset incomplete')
await writeFile('public/data/postcodes.tsv', [...rows].sort().join('\n') + '\n')
