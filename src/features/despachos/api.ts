import { auth } from '@/lib/firebase'

const BASE_URL = `${import.meta.env.VITE_API_URL}/api/logistica/despachos`

export interface DespachoCandidato {
  pedidoId: number
  codigo: string
  estadoEntrega: string
  nombreCliente: string
  telefonoCliente: string | null
  direccion: string | null
  ubigeo: string | null
  latitud: number | null
  longitud: number | null
  pesoEstimadoKg: number | null
  elegible: boolean
  motivoBloqueo: string | null
}

export interface DespachoParada {
  pedidoId: number
  codigo: string
  secuencia: number
  estado: string
  nombreCliente: string
  telefonoCliente: string | null
  direccion: string | null
  ubigeo: string | null
  latitud: number | null
  longitud: number | null
  pesoEstimadoKg: number
  observacion: string | null
  entregadoEn: string | null
}

export interface DespachoEvento {
  id: number
  pedidoId: number | null
  tipoEvento: string
  estadoAnterior: string | null
  estadoNuevo: string
  detalle: string | null
  creadoEn: string
}

export interface DespachoRuta {
  id: number
  estado: 'PLANIFICADA' | 'EN_RUTA' | 'COMPLETADA' | 'CON_INCIDENCIAS' | 'CANCELADA'
  vehiculoId: number
  placa: string
  conductorId: number
  conductor: string
  origenDireccion: string
  origenLatitud: number
  origenLongitud: number
  pesoTotalKg: number
  distanciaMetros: number
  duracionSegundos: number
  proveedorRuteo: string
  rutaGeojson: string
  planificadaEn: string
  inicioEn: string | null
  finEn: string | null
  paradas: DespachoParada[]
  eventos: DespachoEvento[]
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const user = auth.currentUser
  if (!user) throw new Error('Inicia sesión para gestionar los despachos.')
  const token = await user.getIdToken()
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    let message = `No se pudo completar la operación (${response.status}).`
    try { const data = await response.json(); message = data.message || data.detail || message } catch { /* fallback */ }
    throw new Error(message)
  }
  return response.json() as Promise<T>
}

export const getDespachoCandidatos = () => request<DespachoCandidato[]>('/candidatos')
export const getDespachos = () => request<DespachoRuta[]>('')
export const planificarDespacho = (body: {
  vehiculoId: number
  conductorId: number
  pedidoIds: number[]
  origenDireccion: string
  origenLatitud: number
  origenLongitud: number
}) => request<DespachoRuta>('/planificar', 'POST', body)
export const iniciarDespacho = (id: number) => request<DespachoRuta>(`/${id}/iniciar`, 'POST', {})
export const actualizarEstadoParada = (rutaId: number, pedidoId: number, estado: 'ENTREGADO' | 'INCIDENCIA' | 'REPROGRAMADO', observacion?: string) =>
  request<DespachoRuta>(`/${rutaId}/paradas/${pedidoId}/estado`, 'POST', { estado, observacion })
export const cancelarDespacho = (id: number, motivo: string) =>
  request<DespachoRuta>(`/${id}/cancelar?motivo=${encodeURIComponent(motivo)}`, 'POST', {})
export const completarPesosPedido = (id: number) => request<DespachoCandidato>(`/pedidos/${id}/completar-pesos`, 'POST', {})
export const actualizarUbicacionPedido = (id: number, body: {
  direccion: string
  ubigeo: string
  referencia?: string
  latitud: number
  longitud: number
}) => request<DespachoCandidato>(`/pedidos/${id}/ubicacion`, 'PUT', body)
