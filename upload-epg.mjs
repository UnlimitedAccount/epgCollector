import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { put } from '@vercel/blob'
import parser from 'epg-parser'
import { EPGGrabber } from 'epg-grabber'

const [guidePath, channelsPath] = process.argv.slice(2)
const xml = await readFile(guidePath, 'utf8')
const { programs } = parser.parse(xml)

if (!programs.length) {
  throw new Error('La guida è vuota: mantengo quella già pubblicata.')
}

if (channelsPath) {
  const channels = EPGGrabber.parseChannelsXML(await readFile(channelsPath, 'utf8'))
  const cutoff = Date.now() + 24 * 60 * 60 * 1000
  const covered = new Set(programs.filter(program => new Date(program.stop).getTime() >= cutoff)
    .map(program => program.channel))
  const missing = channels.map(channel => channel.toObject())
    .map(channel => channel.xmltv_id || channel.site_id)
    .filter(id => !covered.has(id))

  if (!channels.length || missing.length) {
    throw new Error(`Guida con meno di 24 ore di copertura per: ${missing.join(', ') || 'nessun canale configurato'}`)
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
