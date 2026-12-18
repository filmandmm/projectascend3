import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import pg from 'pg'
import { blankWorkspace } from '../src/model.js'

const schema = [
  'CREATE TABLE IF NOT EXISTS workprint_workspace (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS workprint_sessions (token TEXT PRIMARY KEY, expires BIGINT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS workprint_sessions_expiry ON workprint_sessions(expires)',
  'CREATE TABLE IF NOT EXISTS workprint_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
]

class SQLiteConnection {
  constructor(directory) {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(join(directory, 'workprint.sqlite'))
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000')
  }

  async query(sql, values = [], reads = false) {
    // Convert PostgreSQL placeholders to SQLite positional parameters.
    const positional = []
    const statement = this.db.prepare(sql.replace(/\$(\d+)/g, (_, index) => {
      positional.push(values[Number(index) - 1])
      return '?'
    }))
    if (reads) return { rows: statement.all(...positional) }
    return { rowCount: statement.run(...positional).changes }
  }

  async close() {
    this.db.close()
  }
}

export function postgresOptions(connectionString) {
  const url = new URL(connectionString)
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname) {
    throw new Error('DATABASE_URL must be a PostgreSQL connection string.')
  }
  // pg can let URL SSL options override its SSL object. Always verify the server certificate.
  for (const key of ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) {
    url.searchParams.delete(key)
  }
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
    enableChannelBinding: true,
    max: 3,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 15000,
    statement_timeout: 15000,
  }
}

function postgresConnection(databaseUrl) {
  const pool = new pg.Pool(postgresOptions(databaseUrl))
  pool.on('error', error => console.error('Idle database connection ended:', error.code || error.name))
  return { query: (sql, values) => pool.query(sql, values), close: () => pool.end() }
}

export async function openStorage({ directory, databaseUrl, connection }) {
  const database = connection || (databaseUrl ? postgresConnection(databaseUrl) : new SQLiteConnection(directory))
  const query = (sql, values, reads) => database.query(sql, values, reads)
  const run = async (sql, ...values) => (await query(sql, values)).rowCount
  const first = async (sql, ...values) => (await query(sql, values, true)).rows[0]

  try {
    // Keep data in place when a Windows or earlier paid deployment upgrades in place.
    if (database instanceof SQLiteConnection) {
      for (const name of ['workspace', 'sessions', 'settings']) {
        const legacy = await first('SELECT name FROM sqlite_master WHERE type = $1 AND name = $2', 'table', name)
        const current = await first('SELECT name FROM sqlite_master WHERE type = $1 AND name = $2', 'table', 'workprint_' + name)
        if (legacy && !current) await run('ALTER TABLE ' + name + ' RENAME TO workprint_' + name)
      }
    }
    for (const sql of schema) await run(sql)
    await run('INSERT INTO workprint_workspace VALUES (1, 0, $1) ON CONFLICT (id) DO NOTHING', JSON.stringify(blankWorkspace()))
    return {
      probe: () => first('SELECT 1 AS ok'),
      close: () => database.close(),
      read: () => first('SELECT revision, data FROM workprint_workspace WHERE id = 1'),
      update: (data, revision) => run('UPDATE workprint_workspace SET data = $1, revision = revision + 1 WHERE id = 1 AND revision = $2', data, revision),
      readSetting: async key => (await first('SELECT value FROM workprint_settings WHERE key = $1', key))?.value,
      writeSetting: (key, value) => run('INSERT INTO workprint_settings VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, value),
      addSetting: (key, value) => run('INSERT INTO workprint_settings VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', key, value),
      hasSession: async (token, now) => Boolean(await first('SELECT token FROM workprint_sessions WHERE token = $1 AND expires > $2', token, now)),
      issueSession: (token, expires) => run('INSERT INTO workprint_sessions VALUES ($1, $2)', token, expires),
      deleteSession: token => run('DELETE FROM workprint_sessions WHERE token = $1', token),
      pruneSessions: now => run('DELETE FROM workprint_sessions WHERE expires <= $1', now),
      revokeSessions: () => run('DELETE FROM workprint_sessions'),
    }
  } catch (error) {
    await database.close()
    throw error
  }
}
