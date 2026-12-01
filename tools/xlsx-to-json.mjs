#!/usr/bin/env node
// Turns the crisis database workbook into src/data/db.js (a plain JS module, so the
// browser build and plain Node can both import it).
// No dependencies: an .xlsx file is a zip of XML, and Node can read both.
//
//   npm run data                       (uses the workbook in data/)
//   node tools/xlsx-to-json.mjs my.xlsx src/data/db.js

import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const defaultIn = () => {
  const dir = join(root, 'data')
  const file = readdirSync(dir).find((f) => f.endsWith('.xlsx') && !f.startsWith('~'))
  if (!file) throw new Error(`No .xlsx file found in ${dir}`)
  return join(dir, file)
}
const input = resolve(process.argv[2] ?? defaultIn())
const output = resolve(process.argv[3] ?? join(root, 'src/data/db.js'))

// ---------- zip ----------
function unzip(buf) {
  // find the end-of-central-directory record, then walk the central directory
  let eocd = buf.length - 22
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--
  if (eocd < 0) throw new Error('Not a zip / xlsx file')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const files = {}
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10)
    const compSize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const raw = buf.subarray(dataStart, dataStart + compSize)
    files[name] = () => (method === 0 ? raw : inflateRawSync(raw)).toString('utf8')
    p += 46 + nameLen + extraLen + commentLen
  }
  return files
}

// ---------- xml helpers ----------
const unescape = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
const textOf = (xml) => [...xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unescape(m[1])).join('')
const colIndex = (ref) => {
  let n = 0
  for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

// Excel stores dates as day numbers. Columns with these names are timestamps.
const isTimeColumn = (h) => /(_at|_time)$/.test(h) || h === 'at' || h === 'deadline'
const excelDate = (serial) => {
  const ms = Math.round((serial - 25569) * 86400 * 1000)
  return new Date(ms).toISOString().slice(0, 19) // local wall-clock time, no zone
}

// ---------- workbook ----------
const zip = unzip(readFileSync(input))
const shared = zip['xl/sharedStrings.xml']
  ? [...zip['xl/sharedStrings.xml']().matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]))
  : []
const rels = Object.fromEntries(
  [...zip['xl/_rels/workbook.xml.rels']().matchAll(/<Relationship\b[^>]*>/g)].map((m) => [
    m[0].match(/Id="([^"]+)"/)[1],
    m[0].match(/Target="([^"]+)"/)[1].replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/'),
  ]),
)
const sheets = [...zip['xl/workbook.xml']().matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
  name: m[0].match(/name="([^"]+)"/)[1],
  path: rels[m[0].match(/r:id="([^"]+)"/)[1]],
}))

function readSheet(xml) {
  const rows = []
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = []
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]
      const body = c[2] ?? ''
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] ?? 'n'
      const v = body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1]
      let value = null
      if (type === 'inlineStr') value = textOf(body)
      else if (v === undefined || v === '') value = null
      else if (type === 's') value = shared[+v]
      else if (type === 'str') value = unescape(v)
      else if (type === 'b') value = v === '1'
      else value = Number(v)
      if (value === '') value = null
      cells[colIndex(attrs.match(/\br="([A-Z]+\d+)"/)[1])] = value
    }
    rows.push(cells)
  }
  return rows
}

const db = {}
for (const { name, path } of sheets) {
  const rows = readSheet(zip[path]()).filter((r) => r.some((c) => c != null))
  if (!rows.length) continue
  const header = rows[0].filter((h) => h != null)
  db[name] = rows.slice(1).map((r) =>
    Object.fromEntries(
      header.map((h, i) => {
        let value = r[i] ?? null
        if (typeof value === 'number' && isTimeColumn(h)) value = excelDate(value)
        return [h, value]
      }),
    ),
  )
}

// severity_calc ends with free-text notes about the formulas; keep them apart from the rows
if (db.severity_calc) {
  const isRow = (r) => /^INC-\d+$/.test(r.incident_id ?? '')
  db.severity_notes = db.severity_calc.filter((r) => !isRow(r)).map((r) => r.incident_id)
  db.severity_calc = db.severity_calc.filter(isRow)
}

const banner = `// Generated from ${basename(input)} by tools/xlsx-to-json.mjs. Do not edit by hand: run "npm run data".\n`
writeFileSync(output, `${banner}export default ${JSON.stringify(db, null, 1)}\n`)
console.log(
  `${output}\n` +
    Object.entries(db)
      .map(([k, v]) => `  ${k}: ${v.length}`)
      .join('\n'),
)
