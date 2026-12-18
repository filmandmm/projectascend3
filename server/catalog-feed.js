import { createCatalog, loadCatalog } from './catalog.js'

const branchUrl = 'https://raw.githubusercontent.com/filmandmm/projectascend3/fieldwork-data/research/results.json'
const maxBytes = 12 * 1024 * 1024
const refreshInterval = 3 * 60 * 1000

export function catalogFeed({ initial = loadCatalog(), url = branchUrl, fetcher = fetch, now = Date.now } = {}) {
  let current = initial
  let lastAttempt = -Infinity
  let refreshing
  let closed = false

  const health = {lastAttemptAt:null,lastSuccessAt:null,lastStatus:null,lastError:null,etag:null,enabled:Boolean(url)}
  function refresh(force=false) {
    if (!url || closed) return
    if (refreshing) return refreshing
    if (!force && now() - lastAttempt < refreshInterval) return
    lastAttempt = now()
    health.lastAttemptAt = new Date(lastAttempt).toISOString()
    health.lastStatus = null
    refreshing = (async () => {
      try {
        const response = await fetcher(url, {
          signal: AbortSignal.timeout(6000),
          headers: { ...(health.etag ? {'If-None-Match':health.etag} : {}), Accept: 'application/json', 'Cache-Control': 'no-cache' },
        })
        health.lastStatus = response.status
        if (response.status===304 && health.etag) return true
        if (!response.ok || Number(response.headers.get('content-length')) > maxBytes || !response.body) return
        const reader = response.body.getReader()
        let size = 0
        const chunks = []
        while (true) {
          const part = await reader.read()
          if (part.done) break
          size += part.value.byteLength
          if (size > maxBytes) {
            await reader.cancel()
            return
          }
          chunks.push(part.value)
        }
        const next = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        const checked = Date.parse(next.checkedAt)
        if (!Number.isFinite(checked) || closed) return
        const previousTime = Date.parse(current.snapshot().checkedAt) || 0
        if (checked < previousTime) return
        if (checked === previousTime) {
          health.etag = response.headers.get('etag')
          return true
        }
        const catalog = createCatalog(next)
        const previous = current
        current = catalog
        previous.close()
        health.etag = response.headers.get('etag')
        return true
      } catch {
        // An unavailable feed never replaces the last usable employer snapshot.
      }
    })().then(ok=>{
      health.lastError = ok ? null : 'Feed unavailable, invalid, older or oversized'
      if (ok) health.lastSuccessAt = new Date(now()).toISOString()
    }).finally(() => { refreshing = undefined })
    return refreshing
  }

  let initialRead
  function poll() {
    if (lastAttempt === -Infinity && url && !closed) {
      initialRead = refresh().finally(()=>{initialRead=undefined})
    } else if (!initialRead) void refresh()
    return initialRead
  }
  const feedHealth = () => ({...health,refreshing:Boolean(refreshing)})
  return {
    feedHealth,
    refresh: ()=>refresh(true),
    async snapshot() {
      await poll()
      return {...current.snapshot(),feedHealth:feedHealth()}
    },
    async search(filters) {
      await poll()
      return current.search(filters)
    },
    close() {
      closed = true
      current.close()
    },
  }
}
