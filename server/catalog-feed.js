import { createCatalog, loadCatalog } from './catalog.js'

const branchUrl = 'https://raw.githubusercontent.com/filmandmm/projectascend3/fieldwork-data/research/results.json'
const maxBytes = 4 * 1024 * 1024
const refreshInterval = 10 * 60 * 1000

export function catalogFeed({ initial = loadCatalog(), url = branchUrl, fetcher = fetch, now = Date.now } = {}) {
  let current = initial
  let lastAttempt = -Infinity
  let refreshing
  let closed = false

  async function refresh() {
    if (!url || closed) return
    if (refreshing) return refreshing
    if (now() - lastAttempt < refreshInterval) return
    lastAttempt = now()
    refreshing = (async () => {
      try {
        const response = await fetcher(url, {
          signal: AbortSignal.timeout(6000),
          headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        })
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
        if (!Number.isFinite(checked) || checked <= (Date.parse(current.snapshot().checkedAt) || 0) || closed) return
        const catalog = createCatalog(next)
        const previous = current
        current = catalog
        previous.close()
      } catch {
        // An unavailable feed never replaces the last usable employer snapshot.
      }
    })().finally(() => { refreshing = undefined })
    return refreshing
  }

  return {
    async snapshot() {
      await refresh()
      return current.snapshot()
    },
    async search(filters) {
      await refresh()
      return current.search(filters)
    },
    close() {
      closed = true
      current.close()
    },
  }
}
