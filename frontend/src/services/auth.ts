export type AuthUser = {
  id: string
  email: string
  username: string
  full_name: string
  avatar_url: string | null
  bio?: string | null
  headline?: string | null
  role: string
  xp: number
  level: number
  streak: number
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? `Request failed (${response.status})`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export async function signUp(email: string, password: string, fullName: string, username: string) {
  return request<{ user: AuthUser }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, fullName, username }),
  })
}

export async function signIn(email: string, password: string) {
  return request<{ user: AuthUser }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export async function signOut() {
  return request<void>('/auth/logout', { method: 'POST' })
}

export async function getCurrentUser() {
  return request<{ user: AuthUser | null }>('/auth/me')
}
