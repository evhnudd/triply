const API_URL = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, status, code, details) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = Array.isArray(details) ? details : []
  }
}

export async function api(path, options = {}) {
  const token = localStorage.getItem('triply_token')
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData
  const headers = { ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
  if (token) headers.Authorization = `Bearer ${token}`

  let response
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError('Сервер недоступен. Проверь подключение и повтори попытку.', 0, 'network_error')
  }

  if (response.status === 204) return null
  const contentType = response.headers.get('content-type') || ''
  const json = contentType.includes('application/json')
  let payload
  if (json) {
    try {
      payload = await response.json()
    } catch (error) {
      if (error.name === 'AbortError') throw error
      throw new ApiError('Сервер вернул неполный ответ. Повтори попытку.', response.status, 'invalid_response')
    }
  }
  if (response.ok && !json) {
    throw new ApiError('Сервер вернул неожиданный ответ.', response.status, 'invalid_response')
  }
  if (!response.ok) {
    const detail = payload?.detail
    const message = typeof detail === 'string' ? detail : detail?.message || payload?.message || 'Произошла ошибка запроса'
    if (response.status === 401 && token && !path.startsWith('/auth/') && localStorage.getItem('triply_token') === token) {
      localStorage.removeItem('triply_token')
      window.dispatchEvent(new Event('triply:session-expired'))
    }
    throw new ApiError(message, response.status, detail?.code || payload?.code, payload?.details)
  }
  return payload
}

export const apiUrl = API_URL

export function assetUrl(path) {
  if (!path) return ''
  if (/^https?:\/\//i.test(path)) return path
  const apiOrigin = API_URL.replace(/\/api\/v1\/?$/, '')
  return `${apiOrigin}${path.startsWith('/') ? path : `/${path}`}`
}

export function writeTrip(path, method, data, version, scope = 'Plan') {
  return api(path, {
    method,
    headers: { ['X-' + scope + '-Version']: String(version) },
    body: data === undefined ? undefined : JSON.stringify(data),
  })
}
