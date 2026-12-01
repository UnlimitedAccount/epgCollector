import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { put } from '@vercel/blob'
import parser from 'epg-parser'
import { XmlDocument } from 'libxml2-wasm'

const minimumCoverage = 0.75

const [guidePath, channelsPath] = process.argv.slice(2)
const xml = await readFile(guidePath, 'utf8')
const { programs } = parser.parse(xml)

if (!programs.length) {
  throw new Error('La guida è vuota: mantengo quella già pubblicata.')
}

if (channelsPath) {
  const channels = XmlDocument.fromString(await readFile(channelsPath, 'utf8'))
  let expected
  try {
    expected = [...new Set(channels.find('/channels/channel[not(@optional = "true")]')
      .map(channel => channel.attr('xmltv_id')?.value || channel.attr('site_id')?.value)
      .filter(Boolean))]
  } finally {
    channels.dispose()
  }

  if (!expected.length) {
    throw new Error('Nessun canale richiesto configurato: mantengo la guida già pubblicata.')
  }

  const cutoff = Date.now() + 24 * 60 * 60 * 1000
  const covered = new Set(programs.filter(program => new Date(program.stop).getTime() >= cutoff)
    .map(program => program.channel))
  const missing = expected.filter(id => !covered.has(id))
  const coveredCount = expected.length - missing.length
  const coverage = `Copertura a 24 ore: ${coveredCount}/${expected.length} canali`

  if (coveredCount < Math.ceil(expected.length * minimumCoverage)) {
    throw new Error(`${coverage} (minimo ${minimumCoverage * 100}%): mantengo la guida già pubblicata.`)
  }

  if (missing.length) {
    console.warn(`${coverage}. Copertura insufficiente per: ${missing.join(', ')}`)
  }
}

const { url } = await put('guide.xml.gz', gzipSync(xml), {
  access: 'public',
  contentType: 'application/gzip',
  addRandomSuffix: false,
  allowOverwrite: true,
  cacheControlMaxAge: 60,
})

console.log(url)
