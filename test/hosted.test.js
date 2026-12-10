import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createWorkprintServer } from '../server/http.js'
import { demoWorkspace } from '../src/demo.js'

const passphrase = 'test-only hosted workspace passphrase'

test('hosted workspace authenticates, rejects stale writes, and persists across server restarts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'workprint-test-'))
  const dist = join(root, 'dist')
  await mkdir(dist)
  await writeFile(join(dist, 'index.html'), '<head><title>Workprint</title></head>')
  // The browser sees the HTTPS proxy origin. The test client talks to the backend directly.
  const origin = 'https://workprint.example'
  const options = { origin, directory: join(root, 'data'), webRoot: dist, password: passphrase }
  let server
  let url
  const start = async (settings = options) => {
    server = await createWorkprintServer(settings)
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${server.address().port}`
  }
  const stop = () => new Promise(resolve => server.close(resolve))
  const request = (path, { method = 'GET', cookie, data, site = origin } = {}) => fetch(url + path, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(method !== 'GET' ? { Origin: site } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  })
  const login = async () => {
    const result = await request('/api/session', { method: 'POST', data: { password: passphrase } })
    assert.equal(result.status, 200)
    const cookie = result.headers.get('set-cookie')
    assert.match(cookie, /^__Host-workprint=/)
    assert.match(cookie, /HttpOnly; SameSite=Strict; Path=\/; Max-Age=\d+; Secure/)
    return cookie.split(';')[0]
  }
  try {
    await start()
    assert.equal((await request('/healthz')).status, 200)
    assert.match(await (await request('/')).text(), /content="hosted"/)
    assert.equal((await request('/api/workspace')).status, 401)
    assert.equal((await request('/api/session', { method: 'POST', data: { password: passphrase }, site: 'https://elsewhere.example' })).status, 403)
    assert.equal((await request('/api/session', { method: 'POST', data: { password: 'wrong' } })).status, 401)
    const desktop = await login()
    const phone = await login()
    assert.notEqual(desktop, phone)
    const first = await (await request('/api/workspace', { cookie: desktop })).json()
    const second = await (await request('/api/workspace', { cookie: phone })).json()
    assert.equal(first.revision, 0)
    assert.equal(second.revision, 0)
    const state = demoWorkspace()
    const invalid = await request('/api/workspace', { method: 'PUT', cookie: desktop, data: { revision: 0, state: { jobs: [] } } })
    assert.equal(invalid.status, 400)
    const saved = await request('/api/workspace', { method: 'PUT', cookie: desktop, data: { revision: 0, state } })
    assert.deepEqual(await saved.json(), { revision: 1 })
    const stale = await request('/api/workspace', { method: 'PUT', cookie: phone, data: { revision: 0, state: second.state } })
    assert.equal(stale.status, 409)
    assert.equal((await (await request('/api/workspace', { cookie: phone })).json()).state.jobs[0].title, state.jobs[0].title)

    await stop()
    await start()
    assert.equal((await (await request('/api/workspace', { cookie: desktop })).json()).revision, 1)
    const logout = await request('/api/session', { method: 'DELETE', cookie: desktop })
    assert.match(logout.headers.get('set-cookie'), /Max-Age=0/)
    assert.equal((await request('/api/workspace', { cookie: desktop })).status, 401)
    assert.equal((await request('/api/workspace', { cookie: phone })).status, 200)

    await stop()
    await start({ ...options, password: 'a different test-only passphrase' })
    assert.equal((await request('/api/workspace', { cookie: phone })).status, 401)
  } finally {
    if (server?.listening) await stop()
    await rm(root, { recursive: true, force: true })
  }
})
