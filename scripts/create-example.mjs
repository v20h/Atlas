// Run with the spreadsheet workspace bundle available as @oai/artifact-tool.
import { writeFile } from 'node:fs/promises'
import { Workbook, SpreadsheetFile } from '@oai/artifact-tool'
import { demoHeaders, demoRows } from './fictional-profiles.mjs'

const workbook = Workbook.create()
const sheet = workbook.worksheets.add('Fiktive Reiseberater')
sheet.getRange('A1:G1').values = [demoHeaders]
sheet.getRange(`A2:G${demoRows.length + 1}`).values = demoRows
const heading = sheet.getRange('A1:G1')
heading.format.fill = '#25496E'
heading.format.font.color = '#FFFFFF'
heading.format.font.bold = true
heading.format.rowHeight = 26
heading.format.verticalAlignment = 'center'
sheet.getRange('A:A').format.columnWidth = 16
sheet.getRange('B:B').format.columnWidth = 21
sheet.getRange('C:C').format.columnWidth = 15
sheet.getRange('D:D').format.columnWidth = 37
sheet.getRange('E:E').format.columnWidth = 26
sheet.getRange('F:F').format.columnWidth = 12
sheet.getRange('G:G').format.columnWidth = 27
sheet.getRange(`F2:F${demoRows.length + 1}`).format.numberFormat = '00000'
sheet.freezePanes.freezeRows(1)
const output = await SpreadsheetFile.exportXlsx(workbook)
await output.save(process.argv[2] ?? 'examples/Atlas-Beispiel.xlsx')
if (process.argv[3]) {
  const preview = await workbook.render({ sheetName: sheet.name, range: 'A1:G15', scale: 1 })
  await writeFile(process.argv[3], Buffer.from(await preview.arrayBuffer()))
}
