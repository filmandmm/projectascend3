import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { mkdirSync, existsSync, readFileSync, createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { blankWorkspace } from '../src/model.js'
import { restoreWorkspace } from './validation.js'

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

export async function createWorkprintServer({ origin, password, directory, webRoot }) {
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
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(directory, 'workprint.sqlite'))
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `)
  db.prepare('INSERT OR IGNORE INTO workspace VALUES (1, 0, ?)').run(JSON.stringify(blankWorkspace()))
  const set = db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  const setting = db.prepare('SELECT value FROM settings WHERE key = ?')
  const salt = setting.get('salt')?.value || randomBytes(32).toString('hex')
  set.run('salt', salt)
  const passwordKey = await scrypt(password, salt, 64)
  const fingerprint = tokenHash(passwordKey)
  if (setting.get('passphrase-version')?.value !== fingerprint) {
    db.exec('DELETE FROM sessions')
    set.run('passphrase-version', fingerprint)
  }
  const session = db.prepare('SELECT expires FROM sessions WHERE token = ? AND expires > ?')
  const read = db.prepare('SELECT revision, data FROM workspace WHERE id = 1')
  const update = db.prepare('UPDATE workspace SET data = ?, revision = revision + 1 WHERE id = 1 AND revision = ?')
  const remove = db.prepare('DELETE FROM sessions WHERE token = ?')
  const prune = db.prepare('DELETE FROM sessions WHERE expires <= ?')
  const issue = db.prepare('INSERT INTO sessions VALUES (?, ?)')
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
      const path = new URL(req.url, publicUrl).pathname
      const method = req.method
      if (path === '/healthz' && method === 'GET') {
        read.get()
        return json(res, 200, { status: 'ok' })
      }
      if (path.startsWith('/api/')) {
        const now = Math.floor(Date.now() / 1000)
        const raw = (req.headers.cookie || '').split(';').map(part => part.trim())
          .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
        const token = /^[A-Za-z0-9_-]{43}$/.test(raw || '') ? tokenHash(raw) : null
        const authenticated = Boolean(token && session.get(token, now))
        if (method !== 'GET' && req.headers.origin !== publicUrl.origin) throw new RequestError(403, 'This request is from another origin.')
        if (path === '/api/session' && method === 'GET') return json(res, 200, { authenticated })
        if (path === '/api/session' && method === 'POST') {
          const key = req.socket.remoteAddress || 'unknown'
          if (!loginAllowed(key)) {
            res.setHeader('Retry-After', '600')
            throw new RequestError(429, 'Too many sign-in attempts. Try again in ten minutes.')
          }
          inFlightLogins += 1
          try {
            const data = await body(req, 4096)
            if (typeof data?.password !== 'string' || data.password.length > 256 ||
                !timingSafeEqual(await scrypt(data.password, salt, 64), passwordKey)) throw new RequestError(401, 'Incorrect passphrase.')
            prune.run(now)
            if (token) remove.run(token)
            const fresh = randomBytes(32).toString('base64url')
            issue.run(tokenHash(fresh), now + sessionLifetime)
            rates.delete(key)
            res.setHeader('Set-Cookie', cookie(fresh, sessionLifetime))
            return json(res, 200, { authenticated: true })
          } finally {
            inFlightLogins -= 1
          }
        }
        if (path === '/api/session' && method === 'DELETE') {
          if (token) remove.run(token)
          res.setHeader('Set-Cookie', cookie('', 0))
          return json(res, 200, { authenticated: false })
        }
        if (path !== '/api/workspace' || !['GET', 'PUT'].includes(method)) throw new RequestError(404, 'Unknown endpoint.')
        if (!authenticated) throw new RequestError(401, 'Sign in to open your workspace.')
        if (method === 'GET') {
          const { revision, data } = read.get()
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
        if (!update.run(JSON.stringify(restored), payload.revision).changes) throw new RequestError(409, 'A newer version is available. Refresh the workspace and retry your changes.')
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
  server.on('close', () => db.close())
  return server
}
