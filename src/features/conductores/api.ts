import type { Conductor } from './types'
import { auth } from '@/lib/firebase'

const BASE_URL = `${import.meta.env.VITE_API_URL}/api/conductores`
const USERS_URL = `${import.meta.env.VITE_API_URL}/api/usuarios`

export interface UsuarioTransportista {
  id: number
  nombre: string
  email: string
  activo: boolean
  rol?: { codigo: string; nombre: string } | null
}

const getToken = async (): Promise<string> => {
  const currentUser = auth.currentUser
  if (!currentUser) throw new Error('No hay una sesión activa')
  return currentUser.getIdToken()
}

const responseError = async (response: Response, fallback: string) => {
  try {
    const body = await response.json() as { message?: string; detail?: string; error?: string }
    return new Error(body.message || body.detail || (response.status === 500
      ? 'El backend no pudo leer conductores. Verifica que la migración de columnas de logística esté aplicada en la base de datos.'
      : fallback))
  } catch {
    return new Error(fallback)
  }
}

export const getConductores = async (usuarioId: number): Promise<Conductor[]> => {
  const token = await getToken()
  const res = await fetch(`${BASE_URL}/usuario/${usuarioId}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })

  if (!res.ok) throw await responseError(res, 'Error al cargar los conductores')
  return res.json()
}

export const getUsuariosTransportistas = async (): Promise<UsuarioTransportista[]> => {
  const token = await getToken()
  const res = await fetch(`${USERS_URL}/transportistas`, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) throw await responseError(res, 'No se pudieron cargar las cuentas TRANSPORTISTA')
  return res.json()
}

export const saveConductor = async (
  conductor: Omit<Conductor, 'id'> & { id?: number },
  usuarioId: number
): Promise<Conductor> => {
  const token = await getToken()
  const payload: Conductor = { ...conductor, usuarioId }

  const res = await fetch(BASE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })

  if (!res.ok) throw await responseError(res, 'Error al guardar el conductor')
  return res.json()
}

export const deleteConductor = async (id: number): Promise<void> => {
  const token = await getToken()
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })

  if (!res.ok) throw await responseError(res, 'Error al eliminar el conductor')
}
