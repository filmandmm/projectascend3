import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createWorkprintServer } from './http.js'

const port = Number(process.env.PORT || 3000)
const origin = process.env.WORKPRINT_ORIGIN || process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`
const publicHost = new URL(origin).protocol === 'https:'
const directory = process.env.WORKPRINT_DATA_DIR
const databaseUrl = process.env.DATABASE_URL
if (publicHost && !directory && !databaseUrl) throw new Error('Set DATABASE_URL for hosted PostgreSQL or WORKPRINT_DATA_DIR for a mounted disk.')
const server = await createWorkprintServer({
  origin,
  databaseUrl,
  catalogUrl:process.env.FIELDWORK_CATALOG_URL,
  trustProxy:process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true',
  directory: resolve(directory || '.workprint'),
  password: process.env.WORKPRINT_PASSWORD,
  webRoot: fileURLToPath(new URL('../dist/', import.meta.url)),
})
server.listen(port, publicHost ? '0.0.0.0' : (new URL(origin).hostname === '[::1]' ? '::1' : '127.0.0.1'), () => {
  console.log(`Workprint is listening on port ${port}.`)
})
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close())
