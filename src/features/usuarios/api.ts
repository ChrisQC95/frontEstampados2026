import { auth } from '@/lib/firebase'
import type {
  Rol,
  UsuarioCreateRequest,
  UsuarioCreateResponse,
  UsuarioEstadoRequest,
  UsuarioSistema,
  UsuarioUpdateRequest,
  UsuarioUpdateRolRequest,
} from './types'

const API_URL = `${import.meta.env.VITE_API_URL}/api`

const getToken = async (): Promise<string> => {
  const currentUser = auth.currentUser
  if (!currentUser) throw new Error('No hay una sesión activa')
  return currentUser.getIdToken()
}

async function fetchJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = await getToken()
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  })

  if (!response.ok) {
    const text = await response.text()
    let message = text
    try {
      const errorBody = JSON.parse(text) as { message?: string; error?: string; status?: number }
      message = errorBody.message || errorBody.error || text
    } catch {
      message = text
    }

    if (response.status === 503) {
      message = 'Firebase Admin no está configurado en el backend. Configura las credenciales del servidor para crear usuarios.'
    }
    if (response.status === 409) {
      message = 'Ese correo ya está registrado. Busca la cuenta en Usuarios y asígnale el rol TRANSPORTISTA en lugar de crearla otra vez.'
    }
    if (response.status === 502 && !errorBodyMessage(text)) {
      message = 'Firebase no pudo completar el alta. Revisa el log del backend; si la cuenta ya existe en Firebase Authentication, vuelve a intentar para que se vincule al sistema.'
    }

    throw new Error(message || `Error HTTP ${response.status}`)
  }

  return response.json() as Promise<T>
}

function errorBodyMessage(text: string): boolean {
  try {
    const body = JSON.parse(text) as { message?: string; detail?: string }
    return Boolean(body.message || body.detail)
  } catch {
    return false
  }
}

export const getRoles = async (): Promise<Rol[]> => {
  return fetchJson<Rol[]>(`${API_URL}/roles`)
}

export const getUsuarios = async (): Promise<UsuarioSistema[]> => {
  return fetchJson<UsuarioSistema[]>(`${API_URL}/usuarios/admin`)
}

export const createUsuario = async (
  payload: UsuarioCreateRequest
): Promise<UsuarioCreateResponse> => {
  return fetchJson<UsuarioCreateResponse>(`${API_URL}/usuarios/admin`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export const updateUsuarioNombre = async (
  id: number,
  payload: UsuarioUpdateRequest
): Promise<UsuarioSistema> => {
  return fetchJson<UsuarioSistema>(`${API_URL}/usuarios/admin/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export const updateUsuarioRol = async (
  id: number,
  payload: UsuarioUpdateRolRequest
): Promise<UsuarioSistema> => {
  return fetchJson<UsuarioSistema>(`${API_URL}/usuarios/admin/${id}/rol`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export const updateUsuarioEstado = async (
  id: number,
  payload: UsuarioEstadoRequest
): Promise<UsuarioSistema> => {
  return fetchJson<UsuarioSistema>(`${API_URL}/usuarios/admin/${id}/estado`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

