const cheerio = require('cheerio')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')

dayjs.extend(utc)

module.exports = {
  site: 'legaseriea.it',
  days: 3,
  url: 'https://www.legaseriea.it/radiotv/palinsesto',
  request: { cache: { ttl: 10 * 60 * 1000 } },
  parser({ content, date }) {
    const $ = cheerio.load(content)
    const chunks = []
    $('script').each((_, script) => {
      const call = $(script).text().trim().match(/^self\.__next_f\.push\((.*)\);?$/s)
      if (!call) return
      const chunk = parseJson(call[1])
      if (chunk?.[0] === 1 && typeof chunk[1] === 'string') chunks.push(chunk[1])
    })

    const programs = new Map()
    for (const line of chunks.join('').split('\n')) {
      const record = line.match(/^[\da-f]+:([\[{].*)$/i)
      if (!record || !record[1].includes('"conduzione_nome"')) continue
      collectPrograms(parseJson(record[1]), date, programs)
    }

    return [...programs.values()].sort((a, b) => a.start.valueOf() - b.start.valueOf())
  }
}

function collectPrograms(value, date, programs) {
  if (!value || typeof value !== 'object') return

  if (typeof value.conduzione_nome === 'string' && value.inizio && value.fine) {
    const title = value.conduzione_nome.trim()
    const start = dayjs.utc(value.inizio)
    const stop = dayjs.utc(value.fine)
    if (title && start.isValid() && stop.isAfter(start) && start.isSame(date, 'day')) {
      const key = `${value.inizio}|${value.fine}|${title}`
      programs.set(key, { title, description: value.descrizione_programma || undefined, start, stop })
    }
    return
  }

  for (const child of Object.values(value)) collectPrograms(child, date, programs)
}

function parseJson(value) {
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}
