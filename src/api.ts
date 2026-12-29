export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL as string | undefined
  if (configured !== undefined && configured !== '') return configured.replace(/\/$/, '')
  return import.meta.env.PROD ? '' : 'http://localhost:4000'
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export function hasApiToken(): boolean {
  return Boolean(localStorage.getItem('planora-token'))
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const apiUrl = getApiBaseUrl()
  const token = localStorage.getItem('planora-token')
  if (!token) throw new ApiError('Sesi login belum tersedia. Silakan login ulang.', 401)
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...init.headers,
    },
  })
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => ({ error: 'Respons API tidak valid.' }))
  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem('planora-token')
      window.dispatchEvent(new Event('planora-session-expired'))
      throw new ApiError('Sesi login berakhir. Silakan login ulang.', 401)
    }
    throw new ApiError(data.error || 'Permintaan API gagal.', response.status)
  }
  return data as T
}
