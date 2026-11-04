import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Loader2, Navigation, PackageCheck, Play, RefreshCw, Route, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/context/AuthContext'
import DeliveryLocationMap from '@/components/landing/DeliveryLocationMap'
import { getVehiculos } from '@/features/vehiculos/api'
import { getConductores } from '@/features/conductores/api'
import type { Vehiculo } from '@/features/vehiculos/types'
import type { Conductor } from '@/features/conductores/types'
import {
  actualizarEstadoParada,
  actualizarUbicacionPedido,
  cancelarDespacho,
  completarPesosPedido,
  getDespachoCandidatos,
  getDespachos,
  iniciarDespacho,
  planificarDespacho,
  type DespachoCandidato,
  type DespachoRuta,
} from './api'
import { RouteGeometryPreview } from './RouteGeometryPreview'

function estadoLabel(value: string) { return value.replaceAll('_', ' ') }

const WAREHOUSE_ADDRESS = 'Céntrica Centro Empresarial, Av. Nicolás Ayllón 2941, El Agustino 15022'
// Coordenadas del punto de Céntrica Centro Empresarial usado como base de salida.
const WAREHOUSE_COORDINATES = { latitude: -12.058810, longitude: -76.975586 }

export default function DespachosPage() {
  const { dbUser } = useAuth()
  const [candidates, setCandidates] = useState<DespachoCandidato[]>([])
  const [routes, setRoutes] = useState<DespachoRuta[]>([])
  const [vehicles, setVehicles] = useState<Vehiculo[]>([])
  const [drivers, setDrivers] = useState<Conductor[]>([])
  const [selectedOrders, setSelectedOrders] = useState<number[]>([])
  const [vehicleId, setVehicleId] = useState('')
  const [driverId, setDriverId] = useState('')
  const originAddress = WAREHOUSE_ADDRESS
  const [origin] = useState<{ latitude: number; longitude: number }>(WAREHOUSE_COORDINATES)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [actionKey, setActionKey] = useState('')
  const [fixOrderId, setFixOrderId] = useState<number | null>(null)
  const [fixAddress, setFixAddress] = useState('')
  const [fixUbigeo, setFixUbigeo] = useState('')
  const [fixCoordinates, setFixCoordinates] = useState<{ latitude: number; longitude: number } | null>(null)

  const load = useCallback(async () => {
    if (!dbUser?.id) { setLoading(false); return }
    setLoading(true)
    try {
      const [candidateRows, routeRows, vehicleRows, driverRows] = await Promise.all([
        getDespachoCandidatos(), getDespachos(), getVehiculos(dbUser.id), getConductores(dbUser.id),
      ])
      setCandidates(candidateRows)
      setRoutes(routeRows)
      setVehicles(vehicleRows)
      setDrivers(driverRows)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar la bandeja de despacho.')
    } finally { setLoading(false) }
  }, [dbUser?.id])

  useEffect(() => { void load() }, [load])

  const selectedWeight = useMemo(() => candidates
    .filter((candidate) => selectedOrders.includes(candidate.pedidoId))
    .reduce((total, candidate) => total + Number(candidate.pesoEstimadoKg || 0), 0), [candidates, selectedOrders])
  const selectedVehicle = vehicles.find((vehicle) => String(vehicle.id) === vehicleId)

  const selectForFix = (order: DespachoCandidato) => {
    setFixOrderId(order.pedidoId)
    setFixAddress(order.direccion ?? '')
    setFixUbigeo(order.ubigeo ?? '')
    setFixCoordinates(order.latitud != null && order.longitud != null ? { latitude: order.latitud, longitude: order.longitud } : null)
  }

  const toggleOrder = (id: number) => setSelectedOrders((current) => current.includes(id)
    ? current.filter((item) => item !== id) : [...current, id])

  const createRoute = async () => {
    if (!selectedOrders.length || !vehicleId || !driverId || !originAddress.trim() || !origin) {
      toast.error('Selecciona pedidos, vehículo, conductor y el punto de origen del almacén.')
      return
    }
    if (selectedVehicle?.capacidadCargaKg == null || selectedWeight > Number(selectedVehicle.capacidadCargaKg)) {
      toast.error('La capacidad del vehículo no alcanza para el peso estimado de los pedidos.')
      return
    }
    setSaving(true)
    try {
      const route = await planificarDespacho({
        vehiculoId: Number(vehicleId), conductorId: Number(driverId), pedidoIds: selectedOrders,
        origenDireccion: originAddress.trim(), origenLatitud: origin.latitude, origenLongitud: origin.longitude,
      })
      setSelectedOrders([])
      toast.success(`Ruta ${route.id} planificada con ${route.paradas.length} paradas.`)
      await load()
    } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo planificar la ruta.') }
    finally { setSaving(false) }
  }

  const runAction = async (key: string, operation: () => Promise<unknown>, message: string) => {
    setActionKey(key)
    try { await operation(); toast.success(message); await load() }
    catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo actualizar el despacho.') }
    finally { setActionKey('') }
  }

  const updateStop = (route: DespachoRuta, orderId: number, status: 'ENTREGADO' | 'INCIDENCIA' | 'REPROGRAMADO') => {
    const text = status === 'ENTREGADO' ? '¿Confirmas que el cliente recibió el pedido?' : window.prompt(`Motivo para marcar ${estadoLabel(status)} (obligatorio):`, '')
    if (text === null) return
    if (status !== 'ENTREGADO' && !text.trim()) { toast.error('Registra el motivo para continuar.'); return }
    if (status === 'ENTREGADO' && !window.confirm('¿Confirmas que el cliente recibió el pedido?')) return
    void runAction(`${route.id}-${orderId}`, () => actualizarEstadoParada(route.id, orderId, status, status === 'ENTREGADO' ? '' : text), `Parada actualizada: ${estadoLabel(status)}.`)
  }

  return <main className='space-y-6 p-4 sm:p-6'>
    <header className='flex flex-wrap items-center justify-between gap-3'>
      <div><p className='text-xs font-bold uppercase tracking-[.18em] text-violet-700'>Logística</p><h1 className='mt-1 flex items-center gap-2 text-2xl font-bold text-slate-900'><Route className='h-6 w-6' />Despachos y rutas</h1><p className='mt-1 text-sm text-slate-500'>Asigna pedidos facturados, valida la carga y controla salida y cierre de cada recorrido.</p></div>
      <Button variant='outline' onClick={() => void load()} disabled={loading}><RefreshCw className='mr-2 h-4 w-4' />Actualizar</Button>
    </header>
    <aside className='rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950'>Esta vista administra la asignación y el seguimiento operativo de rutas para pedidos ya facturados. La planificación de ruta no emite ni modifica una guía de remisión electrónica (GRE); esa emisión legal debe seguir el flujo de facturación/documentos habilitado para ello.</aside>

    <section className='grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(380px,.9fr)]'>
      <div className='space-y-4'>
      <div className='overflow-hidden rounded-2xl border bg-white shadow-sm'>
        <div className='border-b p-4'><h2 className='font-bold text-slate-900'>Pedidos listos para despacho</h2><p className='mt-1 text-sm text-slate-500'>Solo pedidos pagados y facturados. No se asigna carga si falta el peso o la ubicación.</p></div>
        {loading ? <div className='p-10 text-center text-slate-500'><Loader2 className='mx-auto mb-2 h-5 w-5 animate-spin' />Cargando pedidos...</div>
          : candidates.length === 0 ? <p className='p-10 text-center text-sm text-slate-500'>No hay pedidos facturados pendientes de despacho.</p>
            : <div className='max-h-[460px] overflow-auto'><table className='w-full min-w-[620px] text-left text-sm'><thead className='sticky top-0 bg-slate-50 text-xs uppercase text-slate-500'><tr><th className='p-3'>Sel.</th><th className='p-3'>Pedido / cliente</th><th className='p-3'>Destino</th><th className='p-3 text-right'>Peso</th><th className='p-3'>Validación</th></tr></thead><tbody className='divide-y'>{candidates.map((order) => <tr key={order.pedidoId} className='align-top hover:bg-slate-50'><td className='p-3'><input type='checkbox' checked={selectedOrders.includes(order.pedidoId)} disabled={!order.elegible || saving} onChange={() => toggleOrder(order.pedidoId)} aria-label={`Seleccionar pedido ${order.codigo}`} /></td><td className='p-3 font-semibold'>{order.codigo}<div className='text-xs font-normal text-slate-500'>{order.nombreCliente}</div><div className='text-xs font-normal text-slate-500'>{order.telefonoCliente || ''}</div></td><td className='max-w-[220px] p-3'>{order.direccion || 'Sin dirección'}<div className='text-xs text-slate-500'>Ubigeo {order.ubigeo || '—'}</div></td><td className='p-3 text-right'>{order.pesoEstimadoKg != null ? `${Number(order.pesoEstimadoKg).toFixed(3)} kg` : '—'}</td><td className='p-3'>{order.elegible ? <span className='text-emerald-700'>Listo</span> : <div><span className='text-xs text-rose-700'>{order.motivoBloqueo}</span><div className='mt-1 flex flex-col items-start gap-1'><Button type='button' size='sm' variant='outline' className='h-7 px-2 text-xs' onClick={() => selectForFix(order)}>Completar datos</Button><Button type='button' size='sm' variant='outline' className='h-7 px-2 text-xs' onClick={() => void runAction(`weight-${order.pedidoId}`, () => completarPesosPedido(order.pedidoId), 'Pesos faltantes guardados desde el catálogo.')}>Actualizar peso del catálogo</Button></div></div>}</td></tr>)}</tbody></table></div>}
      </div>
      {fixOrderId != null && <div className='space-y-3 rounded-2xl border bg-white p-4 shadow-sm'><div className='flex items-center justify-between gap-2'><div><h3 className='font-bold'>Completar ubicación del pedido #{fixOrderId}</h3><p className='text-xs text-slate-500'>Se guarda en el pedido y permanece disponible para futuras consultas.</p></div><Button type='button' variant='ghost' onClick={() => setFixOrderId(null)}>Cerrar</Button></div><Label htmlFor='fix-address'>Dirección de entrega</Label><Input id='fix-address' value={fixAddress} onChange={(event) => setFixAddress(event.target.value)} placeholder='Calle, número, urbanización y referencia cercana' /><Label htmlFor='fix-ubigeo'>Ubigeo (6 dígitos)</Label><Input id='fix-ubigeo' value={fixUbigeo} onChange={(event) => setFixUbigeo(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode='numeric' placeholder='150101' /><DeliveryLocationMap value={fixCoordinates} onChange={setFixCoordinates} /><Button type='button' disabled={!fixAddress.trim() || !/^\d{6}$/.test(fixUbigeo) || !fixCoordinates || saving} onClick={() => { if (fixOrderId != null && fixCoordinates) void runAction(`location-${fixOrderId}`, () => actualizarUbicacionPedido(fixOrderId, { direccion: fixAddress.trim(), ubigeo: fixUbigeo, latitud: fixCoordinates.latitude, longitud: fixCoordinates.longitude }), 'Ubicación guardada en el pedido.') }}>Guardar ubicación</Button></div>}
      </div>

      <div className='space-y-4 rounded-2xl border bg-white p-4 shadow-sm sm:p-5'>
        <div><h2 className='font-bold text-slate-900'>Preparar asignación</h2><p className='mt-1 text-sm text-slate-500'>El sistema calcula el peso total y ordena las paradas en carretera.</p></div>
        <div className='grid gap-3 sm:grid-cols-2'>
          <label className='text-sm font-semibold text-slate-700'>Vehículo<select value={vehicleId} onChange={(event) => setVehicleId(event.target.value)} className='mt-1 h-10 w-full rounded-md border bg-white px-3 font-normal'><option value=''>Selecciona</option>{vehicles.filter((item) => item.activo).map((item) => <option key={item.id} value={item.id}>{item.placa} · {item.capacidadCargaKg ? `${item.capacidadCargaKg} kg` : 'sin capacidad'}</option>)}</select></label>
          <label className='text-sm font-semibold text-slate-700'>Conductor<select value={driverId} onChange={(event) => setDriverId(event.target.value)} className='mt-1 h-10 w-full rounded-md border bg-white px-3 font-normal'><option value=''>Selecciona</option>{drivers.filter((item) => item.activo).map((item) => <option key={item.id} value={item.id} disabled={!item.transportistaUsuarioId}>{item.nombreCompleto}{item.transportistaUsuarioId ? '' : ' · vincula su cuenta TRANSPORTISTA'}</option>)}</select></label>
        </div>
        <div className='rounded-xl bg-slate-50 p-3 text-sm'><div className='flex items-center justify-between'><span>Pedidos seleccionados</span><strong>{selectedOrders.length}</strong></div><div className='mt-1 flex items-center justify-between'><span>Peso estimado</span><strong className={selectedVehicle?.capacidadCargaKg != null && selectedWeight > Number(selectedVehicle.capacidadCargaKg) ? 'text-rose-700' : ''}>{selectedWeight.toFixed(3)} kg / {selectedVehicle?.capacidadCargaKg ?? '—'} kg</strong></div></div>
        <div className='space-y-2'><Label htmlFor='origin-address'>Origen del recorrido</Label><Input id='origin-address' value={originAddress} readOnly /><DeliveryLocationMap value={origin} onChange={() => undefined} interactive={false} /></div>
        <Button onClick={() => void createRoute()} disabled={saving || loading || !selectedOrders.length} className='w-full bg-violet-700 text-white hover:bg-violet-800'>{saving ? <Loader2 className='mr-2 h-4 w-4 animate-spin' /> : <Navigation className='mr-2 h-4 w-4' />}Planificar y asignar ruta</Button>
        <p className='text-xs text-slate-500'>La ruta vuelve al origen. OSRM ofrece un orden estimado por carretera; el tiempo real puede variar por tráfico y condiciones del día.</p>
      </div>
    </section>

    <section className='space-y-4'>
      <div><h2 className='text-lg font-bold text-slate-900'>Rutas y seguimiento</h2><p className='text-sm text-slate-500'>El inicio y cierre quedan registrados con hora, usuario y eventos.</p></div>
      {routes.length === 0 && !loading ? <div className='rounded-2xl border bg-white p-10 text-center text-sm text-slate-500'>Aún no se han planificado rutas.</div> : routes.map((route) => <article key={route.id} className='space-y-4 rounded-2xl border bg-white p-4 shadow-sm sm:p-5'>
        <div className='flex flex-wrap items-center justify-between gap-3'><div><div className='flex flex-wrap items-center gap-2'><h3 className='font-bold text-slate-900'>Ruta #{route.id}</h3><span className='rounded-full bg-violet-50 px-2.5 py-1 text-xs font-bold text-violet-800'>{estadoLabel(route.estado)}</span></div><p className='mt-1 text-sm text-slate-600'>{route.placa} · {route.conductor} · {route.paradas.length} parada(s) · {Number(route.pesoTotalKg).toFixed(3)} kg</p><p className='text-xs text-slate-500'>Planificada {new Date(route.planificadaEn).toLocaleString('es-PE')}{route.inicioEn ? ` · Salida ${new Date(route.inicioEn).toLocaleString('es-PE')}` : ''}{route.finEn ? ` · Fin ${new Date(route.finEn).toLocaleString('es-PE')}` : ''}</p></div><div className='flex gap-2'>{route.estado === 'PLANIFICADA' && <><Button size='sm' onClick={() => void runAction(`${route.id}-start`, () => iniciarDespacho(route.id), 'Inicio de ruta registrado.')} disabled={actionKey === `${route.id}-start`}><Play className='mr-1 h-4 w-4' />Iniciar ruta</Button><Button size='sm' variant='outline' className='text-rose-700' onClick={() => { const reason = window.prompt('Motivo de cancelación de ruta:', ''); if (reason?.trim()) void runAction(`${route.id}-cancel`, () => cancelarDespacho(route.id, reason), 'Ruta cancelada y pedidos liberados.') }}><XCircle className='mr-1 h-4 w-4' />Cancelar</Button></>}</div></div>
        <div className='grid gap-4 lg:grid-cols-[1fr_1fr]'><div className='space-y-2'><h4 className='text-sm font-bold text-slate-700'>Orden de entrega</h4><ol className='space-y-2'>{route.paradas.map((stop) => <li key={stop.pedidoId} className='rounded-xl border p-3'><div className='flex items-start gap-3'><span className='flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-700 text-xs font-bold text-white'>{stop.secuencia}</span><div className='min-w-0 flex-1'><div className='flex flex-wrap items-center justify-between gap-2'><strong>{stop.codigo} · {stop.nombreCliente}</strong><span className='text-xs font-semibold text-slate-500'>{estadoLabel(stop.estado)}</span></div><p className='mt-1 text-sm text-slate-600'>{stop.direccion || 'Sin dirección'} · {stop.ubigeo || '—'}</p><p className='text-xs text-slate-500'>{Number(stop.pesoEstimadoKg).toFixed(3)} kg{stop.telefonoCliente ? ` · ${stop.telefonoCliente}` : ''}</p>{stop.observacion && <p className='mt-1 text-xs text-rose-700'>{stop.observacion}</p>}{route.estado === 'EN_RUTA' && !['ENTREGADO','INCIDENCIA','REPROGRAMADO'].includes(stop.estado) && <div className='mt-2 flex flex-wrap gap-2'><Button size='sm' variant='outline' className='h-8 text-emerald-700' onClick={() => updateStop(route, stop.pedidoId, 'ENTREGADO')} disabled={actionKey === `${route.id}-${stop.pedidoId}`}><Check className='mr-1 h-3.5 w-3.5' />Entregado</Button><Button size='sm' variant='outline' className='h-8 text-amber-700' onClick={() => updateStop(route, stop.pedidoId, 'INCIDENCIA')} disabled={actionKey === `${route.id}-${stop.pedidoId}`}>Incidencia</Button><Button size='sm' variant='outline' className='h-8 text-slate-700' onClick={() => updateStop(route, stop.pedidoId, 'REPROGRAMADO')} disabled={actionKey === `${route.id}-${stop.pedidoId}`}>Reprogramar</Button></div>}</div></div></li>)}</ol></div><div className='space-y-3'><RouteGeometryPreview route={route} /><div className='rounded-xl border p-3'><h4 className='flex items-center gap-2 text-sm font-bold text-slate-700'><PackageCheck className='h-4 w-4' />Historial de eventos</h4><ul className='mt-2 max-h-40 space-y-2 overflow-auto'>{route.eventos.map((event) => <li key={event.id} className='border-l-2 border-violet-200 pl-2 text-xs'><strong>{estadoLabel(event.tipoEvento)} · {estadoLabel(event.estadoNuevo)}</strong><div className='text-slate-500'>{new Date(event.creadoEn).toLocaleString('es-PE')} {event.detalle ? `· ${event.detalle}` : ''}</div></li>)}</ul></div></div></div>
      </article>)}
    </section>
  </main>
}
