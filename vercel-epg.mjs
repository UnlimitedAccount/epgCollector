import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const channels = 'joytv.channels.xml'
let running = false

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

async function refreshGuide(oidcToken) {
  const directory = await mkdtemp(join(tmpdir(), 'joytv-epg-'))
  try {
    const output = join(directory, 'guide.xml')
    const { stdout } = await run(process.execPath, [
      '-r', '@swc-node/register', 'scripts/commands/epg/grab.ts',
      `--channels=${channels}`, '--days=3', `--output=${output}`
    ], { timeout: 240_000 })
    console.log(stdout.trim())
    // The uploader runs in a separate process and cannot read Vercel's request headers.
    const uploadEnv = typeof oidcToken === 'string' && oidcToken
      ? { ...process.env, VERCEL_OIDC_TOKEN: oidcToken }
      : process.env
    const upload = await run(process.execPath, ['upload-epg.mjs', output, channels], {
      timeout: 30_000,
      env: uploadEnv
    })
    return upload.stdout.trim()
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(error => console.warn(error.message))
  }
}

createServer(async (request, response) => {
  if (request.url?.split('?')[0] !== '/api/refresh-epg') {
    return send(response, 404, { error: 'Not found' })
  }
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    return send(response, 405, { error: 'Method not allowed' })
  }
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.authorization !== `Bearer ${secret}`) {
    return send(response, 401, { error: 'Unauthorized' })
  }
  if (running) return send(response, 409, { error: 'Refresh already running' })

  running = true
  try {
    const url = await refreshGuide(request.headers['x-vercel-oidc-token'])
    console.log(`EPG pubblicato: ${url}`)
    send(response, 200, { url })
  } catch (error) {
    console.error('Aggiornamento EPG fallito:', error.stderr?.trim() || error.message)
    send(response, 502, { error: 'EPG refresh failed' })
  } finally {
    running = false
  }
}).listen(Number(process.env.PORT ?? 80), '0.0.0.0')
