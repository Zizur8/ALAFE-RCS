const API_URL = (import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL
  ?? `http://${window.location.hostname}:5000`).replace(/\/$/, '')
const REFRESH_PATH = '/api/auth/refresh'

let sessionEpoch = 0
let accessToken: string | null = null
let refreshInFlight: Promise<string | null> | null = null
let authFailureHandler: (() => void) | null = null

export function getAccessToken(): string | null {
  return accessToken
}

export function setAccessToken(token: string): void {
  sessionEpoch++
  accessToken = token
}

export function clearAccessToken(): void {
  sessionEpoch++
  refreshInFlight = null
  accessToken = null
}

export function setAuthFailureHandler(handler: (() => void) | null): void {
  authFailureHandler = handler
}

export class ApiError extends Error {
  readonly statusCode: number
  readonly code?: string
  readonly traceId?: string
  readonly errors?: Record<string, string[]>
  readonly meta?: unknown

  constructor(message: string, statusCode: number, details: {
    code?: string
    traceId?: string
    errors?: Record<string, string[]>
    meta?: unknown
  } = {}) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = details.code
    this.traceId = details.traceId
    this.errors = details.errors
    this.meta = details.meta
  }
}

export interface AccessTokenResponse {
  accessToken: string
  accessTokenExpiraEn: string
}

export interface ApiRequestOptions extends Omit<RequestInit, 'headers'> {
  headers?: Record<string, string>
}

async function parseError(response: Response): Promise<ApiError> {
  let message = `Error ${response.status}`
  let code: string | undefined
  let traceId: string | undefined
  let errors: Record<string, string[]> | undefined
  let meta: unknown
  try {
    const body: unknown = await response.json()
    if (body && typeof body === 'object') {
      const record = body as Record<string, unknown>
      if (typeof record.code === 'string') code = record.code
      if (typeof record.traceId === 'string') traceId = record.traceId
      if ('meta' in record) meta = record.meta

      if (record.errors && typeof record.errors === 'object' && !Array.isArray(record.errors)) {
        errors = Object.fromEntries(Object.entries(record.errors as Record<string, unknown>)
          .map(([field, value]) => [field, (Array.isArray(value) ? value : [value])
            .filter((item): item is string => typeof item === 'string')])
          .filter(([, messages]) => messages.length > 0))
      }

      const firstValidationMessage = errors ? Object.values(errors).flat()[0] : undefined
      const candidates = [firstValidationMessage, record.detail, record.message, record.title]
      message = candidates.find((value): value is string => typeof value === 'string' && value.trim().length > 0) ?? message
    }
  } catch {
    // Keep the HTTP status message when the response has no JSON body.
  }
  return new ApiError(message, response.status, { code, traceId, errors, meta })
}

function isAuthEndpoint(endpoint: string): boolean {
  return ['/api/auth/login', REFRESH_PATH, '/api/auth/logout'].some((path) => endpoint.split('?')[0].endsWith(path))
}

export function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight

  const epoch = sessionEpoch
  const refresh = async (): Promise<string | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (epoch !== sessionEpoch) return null
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 10_000)
      let response: Response
      try {
        response = await fetch(`${API_URL}${REFRESH_PATH}`, {
          method: 'POST', credentials: 'include', signal: controller.signal,
        })
        if (epoch !== sessionEpoch) return null
        if (response.status === 401) {
          clearAccessToken()
          authFailureHandler?.()
          return null
        }
        if (!response.ok) {
          const error = await parseError(response)
          if (attempt === 0 && error.statusCode === 409 && error.code === 'REFRESH_CONCURRENT_ROTATION') {
            await new Promise((resolve) => setTimeout(resolve, 250))
            continue
          }
          throw error
        }
        const result = await response.json() as AccessTokenResponse
        if (epoch !== sessionEpoch) return null
        accessToken = result.accessToken
        return result.accessToken
      } catch (error) {
        if (error instanceof TypeError) {
          throw new ApiError('No fue posible conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.', 0, { code: 'NETWORK_ERROR' })
        }
        throw error
      } finally {
        clearTimeout(timeout)
      }
    }
    return null
  }

  const promise = (async () => {
    if (typeof navigator === 'undefined' || typeof navigator.locks?.request !== 'function') return refresh()
    let entered = false
    try {
      return await navigator.locks.request('alafe_auth_refresh', { mode: 'exclusive' }, () => {
        entered = true
        return refresh()
      })
    } catch (error) {
      if (!entered && error instanceof Error && (error.name === 'SecurityError' || error.name === 'NotSupportedError')) return refresh()
      throw error
    }
  })().finally(() => {
    if (refreshInFlight === promise) refreshInFlight = null
  })
  refreshInFlight = promise
  return promise
}

async function send<T>(endpoint: string, options: ApiRequestOptions, token: string | null): Promise<T> {
  const { headers = {}, ...rest } = options
  const requestHeaders: Record<string, string> = { ...headers }
  if (rest.body !== undefined && !requestHeaders['Content-Type']) {
    requestHeaders['Content-Type'] = 'application/json'
  }
  if (token) requestHeaders.Authorization = `Bearer ${token}`

  return fetch(`${API_URL}${endpoint}`, {
    ...rest,
    credentials: 'include',
    headers: requestHeaders,
  }).then(async (response) => {
    if (!response.ok) throw await parseError(response)
    if (response.status === 204) return undefined as T
    return await response.json() as T
  })
}

export async function apiClient<T>(endpoint: string, options: ApiRequestOptions = {}): Promise<T> {
  const requestToken = getAccessToken()
  try {
    return await send<T>(endpoint, options, requestToken)
  } catch (error) {
    if (!(error instanceof ApiError) || error.statusCode !== 401 || isAuthEndpoint(endpoint)) throw error

    const latestToken = getAccessToken()
    if (latestToken && latestToken !== requestToken) return send<T>(endpoint, options, latestToken)

    const refreshedToken = await refreshAccessToken()
    if (!refreshedToken) throw error
    return send<T>(endpoint, options, refreshedToken)
  }
}

export const api = {
  get: <T>(endpoint: string, options: ApiRequestOptions = {}) => apiClient<T>(endpoint, { ...options, method: 'GET' }),
  post: <T>(endpoint: string, body?: unknown) =>
    apiClient<T>(endpoint, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: <T>(endpoint: string, body?: unknown) =>
    apiClient<T>(endpoint, { method: 'PUT', body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T>(endpoint: string) => apiClient<T>(endpoint, { method: 'DELETE' }),
}
