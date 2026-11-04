import { auth } from '@/lib/firebase'
import type { DespachoRuta } from '@/features/despachos/api'

const BASE_URL = `${import.meta.env.VITE_API_URL}/api/transportista/rutas`

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const user = auth.currentUser
  if (!user) throw new Error('Inicia sesión en el portal de transportista.')
  const token = await user.getIdToken()
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    let message = `No se pudo completar la solicitud (${response.status}).`
    try { const data = await response.json(); message = data.message || data.detail || message } catch { /* Keep fallback. */ }
    throw new Error(message)
  }
  return response.json() as Promise<T>
}

export const getMisRutasTransportista = () => request<DespachoRuta[]>('')
export type TransportistaKpi = { conductorId: number; nombre: string; entregasRealizadas: number; satisfaccion: number }
export const getKpisTransportista = () => request<TransportistaKpi>('/kpis')
export const iniciarRutaTransportista = (id: number) => request<DespachoRuta>(`/${id}/iniciar`, 'POST', {})
export const actualizarParadaTransportista = (
  rutaId: number,
  pedidoId: number,
  estado: 'ENTREGADO' | 'INCIDENCIA' | 'REPROGRAMADO',
  payload: { codigoConformidad?: string; observacion?: string } = {},
) => request<DespachoRuta>(`/${rutaId}/paradas/${pedidoId}/estado`, 'POST', { estado, ...payload })
