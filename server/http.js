import { isIP } from 'node:net'
export function clientIP(req, trust) {
  const forwarded = req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()
  return trust && forwarded && isIP(forwarded) ? forwarded : req.socket.remoteAddress || 'unknown'
}
import { catalogFeed } from './catalog-feed.js'
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import { restoreWorkspace } from './validation.js'
import { openStorage } from './storage.js'

const scrypt = promisify(scryptCallback)
const sessionLifetime = 30 * 24 * 60 * 60
export const maxWorkspaceBytes = 8 * 1024 * 1024
const tokenHash = value => createHash('sha256').update(value).digest('hex')
const assets = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' }

class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function body(req, limit) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new RequestError(415, 'Use JSON for this request.')
  if (Number(req.headers['content-length']) > limit) throw new RequestError(413, 'The data exceeds the storage limit.')
  const chunks = []
  let size = 0
  for await (const bytes of req.iterator({ destroyOnReturn: false })) {
    size += bytes.length
    if (size > limit) {
      req.resume()
      throw new RequestError(413, 'The data exceeds the storage limit.')
    }
    chunks.push(bytes)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new RequestError(400, 'The request contains invalid JSON.')
  }
}

export async function createWorkprintServer({ origin, password, directory, databaseUrl, connection, webRoot, trustProxy=false, catalogUrl,
  catalog = catalogFeed({url:catalogUrl ?? (new URL(origin).protocol === 'https:' ? undefined : '')}) }) {
  if (!password || password.length < 16 || password.length > 256) throw new Error('Set WORKPRINT_PASSWORD to a private passphrase of 16–256 characters.')
  const publicUrl = new URL(origin)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(publicUrl.hostname)
  if (publicUrl.href !== publicUrl.origin + '/' || (publicUrl.protocol !== 'https:' && !(loopback && publicUrl.protocol === 'http:'))) {
    throw new Error('WORKPRINT_ORIGIN must be an HTTPS origin or an HTTP loopback origin.')
  }
  const secure = publicUrl.protocol === 'https:'
  const cookieName = secure ? '__Host-workprint' : 'workprint'
  const cookie = (value, ttl) => `${cookieName}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ttl}${secure ? '; Secure' : ''}`
  const html = readFileSync(join(webRoot, 'index.html'), 'utf8').replace('<head>', '<head><meta name="workprint-storage" content="hosted">')
  const storage = await openStorage({ directory, databaseUrl, connection })
  let salt
  let passwordKey
  try {
    await storage.addSetting('salt', randomBytes(32).toString('hex'))
    salt = await storage.readSetting('salt')
    passwordKey = await scrypt(password, salt, 64)
    const fingerprint = tokenHash(passwordKey)
    if (await storage.readSetting('passphrase-version') !== fingerprint) {
      await storage.revokeSessions()
      await storage.writeSetting('passphrase-version', fingerprint)
    }
  } catch (error) {
    await storage.close()
    throw error
  }
  let nextRefresh = 0
  const rates = new Map()
  let inFlightLogins = 0

  function loginAllowed(key) {
    const now = Date.now()
    if (rates.size >= 2048) for (const [entry, window] of rates) if (window.until <= now) rates.delete(entry)
    let window = rates.get(key)
    if (!window || window.until <= now) {
      if (!window && rates.size >= 2048) return false
      window = { attempts: 0, until: now + 10 * 60 * 1000 }
      rates.set(key, window)
    }
    window.attempts += 1
    return window.attempts <= 12 && inFlightLogins < 4
  }

  const server = createServer({ requestTimeout: 30000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob: data:; worker-src 'self' blob:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
    if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000')
    try {
      const url = new URL(req.url, publicUrl)
      const path = url.pathname
      const method = req.method
      if (path === '/healthz' && method === 'GET') {
        return json(res, 200, { status: 'ok' })
      }
      if (path === '/status' && method === 'GET') {
        const { checkedAt, coverage, counts, feedHealth } = await catalog.snapshot()
        return json(res, 200, { service: 'Fieldwork', checkedAt, sourcesRead: coverage.filter(row => row.status === 'ok').length,
          sourcesPartial: coverage.filter(row => row.status === 'partial').length,
          sources: coverage.length, counts, feedHealth })
      }
      if (path.startsWith('/api/')) {
        const now = Math.floor(Date.now() / 1000)
        const raw = (req.headers.cookie || '').split(';').map(part => part.trim())
          .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
        const token = /^[A-Za-z0-9_-]{43}$/.test(raw || '') ? tokenHash(raw) : null
        if (path === '/api/health' && method === 'GET') {
          try {
            if (!token || !await storage.hasSession(token, now)) return json(res,401,{error:'Sign in to check storage.'})
            await storage.probe()
          } catch {
            return json(res,503,{status:'storage unavailable'})
          }
          return json(res,200,{status:'ok',feedHealth:catalog.feedHealth?.() ?? {enabled:false}})
        }
        const authenticated = Boolean(token && await storage.hasSession(token, now))
        if (method !== 'GET' && req.headers.origin !== publicUrl.origin) throw new RequestError(403, 'This request is from another origin.')
        if (path === '/api/session' && method === 'GET') return json(res, 200, { authenticated })
        if (path === '/api/session' && method === 'POST') {
          const key = clientIP(req,trustProxy)
          if (!loginAllowed(key)) {
            res.setHeader('Retry-After', '600')
            throw new RequestError(429, 'Too many sign-in attempts. Try again in ten minutes.')
          }
          inFlightLogins += 1
          try {
            const data = await body(req, 4096)
            if (typeof data?.password !== 'string' || data.password.length > 256 ||
                !timingSafeEqual(await scrypt(data.password, salt, 64), passwordKey)) throw new RequestError(401, 'Incorrect passphrase.')
            await storage.pruneSessions(now)
            if (token) await storage.deleteSession(token)
            const fresh = randomBytes(32).toString('base64url')
            await storage.issueSession(tokenHash(fresh), now + sessionLifetime)
            rates.delete(key)
            res.setHeader('Set-Cookie', cookie(fresh, sessionLifetime))
            return json(res, 200, { authenticated: true })
          } finally {
            inFlightLogins -= 1
          }
        }
        if (path === '/api/session' && method === 'DELETE') {
          if (token) await storage.deleteSession(token)
          res.setHeader('Set-Cookie', cookie('', 0))
          return json(res, 200, { authenticated: false })
        }
        if (path === '/api/catalog/refresh' && method === 'POST') {
          if (!authenticated) throw new RequestError(401,'Sign in to refresh.')
          if (Date.now()<nextRefresh) throw new RequestError(429,'Wait 15 seconds before refreshing again.')
          nextRefresh = Date.now()+15000
          await catalog.refresh()
          return json(res,200,await catalog.snapshot())
        }
        if (method === 'GET' && ['/api/catalog', '/api/catalog/search'].includes(path)) {
          if (!authenticated) throw new RequestError(401, 'Sign in to open your workspace.')
          if (path === '/api/catalog') return json(res, 200, await catalog.snapshot())
          const params = url.searchParams
          return json(res, 200, await catalog.search({
            query: params.get('q') || '', track: params.get('track') || '', review: params.get('review') || '',
            page: Number(params.get('page') || '1'),
          }))
        }
        if (path !== '/api/workspace' || !['GET', 'PUT'].includes(method)) throw new RequestError(404, 'Unknown endpoint.')
        if (!authenticated) throw new RequestError(401, 'Sign in to open your workspace.')
        if (method === 'GET') {
          const { revision, data } = await storage.read()
          return json(res, 200, { revision, state: JSON.parse(data) })
        }
        const payload = await body(req, maxWorkspaceBytes)
        if (!Number.isSafeInteger(payload?.revision) || payload.revision < 0) throw new RequestError(400, 'A workspace revision is required.')
        let restored
        try {
          restored = restoreWorkspace(payload.state)
        } catch (error) {
          throw new RequestError(400, error.message)
        }
        if (!await storage.update(JSON.stringify(restored), payload.revision)) throw new RequestError(409, 'A newer version is available. Refresh the workspace and retry your changes.')
        return json(res, 200, { revision: payload.revision + 1 })
      }
      if (method === 'GET' || method === 'HEAD') {
        if (path === '/' || path === '/index.html') {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' })
          return res.end(method === 'HEAD' ? undefined : html)
        }
        if (/^\/assets\/[A-Za-z0-9_.-]+$/.test(path)) {
          const filename = join(webRoot, path)
          const type = assets[extname(filename)]
          if (type && existsSync(filename) && statSync(filename).isFile()) {
            res.writeHead(200, { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' })
            if (method === 'HEAD') return res.end()
            return createReadStream(filename).on('error', () => res.destroy()).pipe(res)
          }
        }
      }
      return json(res, 404, { error: 'Not found.' })
    } catch (error) {
      if (!(error instanceof RequestError)) console.error('Unexpected request failure:', error.code || error.name)
      if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : 'The service could not complete the request.' })
    }
  })
  server.on('close', () => {
    catalog.close()
    void storage.close().catch(error => console.error('Database close failed:', error.code || error.name))
  })
  return server
}
