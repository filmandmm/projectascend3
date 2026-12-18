export const hosted = document.querySelector('meta[name="workprint-storage"]')?.content === 'hosted'

export async function request(path, method = 'GET', payload) {
  const response = await fetch('/api/' + path, {
    method, credentials: 'same-origin', cache: 'no-store',
    ...(payload === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  })
  let data
  try { data = await response.json() }
  catch { throw Object.assign(new Error('Service unavailable ('+response.status+'). Retry in a moment.'),{status:response.status}) }
  if (!response.ok) {
    const error = new Error(data.error || 'This request could not be completed.')
    error.status = response.status
    throw error
  }
  return data
}
