import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { put } from '@vercel/blob'
import parser from 'epg-parser'

const xml = await readFile(process.argv[2], 'utf8')

if (!parser.parse(xml).programs.length) {
  throw new Error('La guida è vuota: mantengo quella già pubblicata.')
}

const { url } = await put('guide.xml.gz', gzipSync(xml), {
  access: 'public',
  contentType: 'application/gzip',
  addRandomSuffix: false,
  allowOverwrite: true,
  cacheControlMaxAge: 60,
})

console.log(url)
