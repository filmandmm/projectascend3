export const hosted = document.querySelector('meta[name="workprint-storage"]')?.content === 'hosted'

export async function request(path, method = 'GET', payload) {
  const response = await fetch('/api/' + path, {
    method, credentials: 'same-origin', cache: 'no-store',
    ...(payload === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  })
  const data = await response.json()
  if (!response.ok) {
    const error = new Error(data.error || 'This request could not be completed.')
    error.status = response.status
    throw error
  }
  return data
}
