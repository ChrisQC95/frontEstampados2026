import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { BrowserQRCodeReader } from '@zxing/browser'
import { AlertTriangle, Camera, CheckCircle2, Clock3, Loader2, LogOut, MapPinned, Navigation, Phone, Play, RefreshCw, Star, Truck, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { RouteGeometryPreview } from '@/features/despachos/RouteGeometryPreview'
import type { DespachoParada, DespachoRuta } from '@/features/despachos/api'
import { actualizarParadaTransportista, getKpisTransportista, getMisRutasTransportista, iniciarRutaTransportista, type TransportistaKpi } from './api'

function QrScanner({ pedidoId, onCode, onClose }: { pedidoId: number; onCode: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const controlsRef = useRef<{ stop: () => void } | null>(null)
  const [starting, setStarting] = useState(false)
  const [message, setMessage] = useState('Pulsa “Activar cámara” y permite el acceso cuando Safari lo solicite.')

  useEffect(() => {
    return () => controlsRef.current?.stop()
  }, [])

  const startScanner = async () => {
    if (!window.isSecureContext) {
      setMessage('Safari solo permite usar la cámara en HTTPS. Abre el portal con el enlace HTTPS seguro configurado para esta red.')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage('Este navegador no ofrece acceso a la cámara. Usa Safari actualizado o ingresa el código manualmente.')
      return
    }
    if (!videoRef.current || starting) return
    setStarting(true)
    setMessage('Solicitando permiso de cámara…')
    const reader = new BrowserQRCodeReader()
    try {
      controlsRef.current = await reader.decodeFromConstraints({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      }, videoRef.current, (result) => {
        if (!result) return
        try {
          const payload = JSON.parse(result.getText()) as { pedidoId?: number; codigo?: string }
          if (Number(payload.pedidoId) === pedidoId && typeof payload.codigo === 'string' && payload.codigo.trim()) {
            onCode(payload.codigo)
            controlsRef.current?.stop()
            controlsRef.current = null
            onClose()
            return
          }
          setMessage('Ese QR pertenece a otro pedido. Escanea el QR mostrado por este cliente.')
        } catch {
          setMessage('El QR no contiene un código de conformidad válido.')
        }
      })
      setMessage('Usa la cámara trasera. Centra el QR completo y mantén el teléfono quieto.')
    } catch (error) {
      const name = error instanceof DOMException ? error.name : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setMessage('Safari bloqueó la cámara. Permite Cámara para este sitio en Ajustes de Safari y vuelve a intentarlo.')
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        setMessage('No se encontró una cámara disponible en este dispositivo.')
      } else if (name === 'NotReadableError' || name === 'AbortError') {
        setMessage('La cámara está ocupada por otra aplicación. Ciérrala y vuelve a intentarlo.')
      } else {
        setMessage('No se pudo iniciar la cámara. Revisa el permiso del sitio o ingresa el código manualmente.')
      }
    } finally {
      setStarting(false)
    }
  }

  const closeScanner = () => {
    controlsRef.current?.stop()
    controlsRef.current = null
    onClose()
  }

  return <div className='fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4' role='dialog' aria-modal='true' aria-label='Escanear código QR'>
    <div className='w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl'>
      <div className='flex items-center justify-between border-b p-4'><div className='font-bold'>Escanear conformidad · Pedido #{pedidoId}</div><button type='button' onClick={closeScanner} aria-label='Cerrar cámara'><X className='h-5 w-5' /></button></div>
      <div className='relative bg-slate-950'>
        <video ref={videoRef} className='aspect-[4/3] w-full object-cover' muted playsInline autoPlay />
        <div className='pointer-events-none absolute inset-[15%] rounded-2xl border-2 border-white/90 shadow-[0_0_0_999px_rgba(2,6,23,0.28)]' />
      </div>
      <div className='space-y-3 p-4'><p aria-live='polite' className='text-sm text-slate-600'>{message}</p><Button type='button' className='h-12 w-full bg-violet-700 font-bold hover:bg-violet-800' onClick={() => void startScanner()} disabled={starting || Boolean(controlsRef.current)}>{starting ? <Loader2 className='mr-2 h-4 w-4 animate-spin' /> : <Camera className='mr-2 h-4 w-4' />}{controlsRef.current ? 'Cámara activa · Escaneando' : starting ? 'Activando cámara…' : 'Activar cámara'}</Button></div>
    </div>
  </div>
}

function stopIsOpen(stop: DespachoParada) {
  return !['ENTREGADO', 'INCIDENCIA', 'REPROGRAMADO'].includes(stop.estado)
}

function uniqueStops(stops: DespachoParada[]) {
  const seen = new Set<number>()
  return stops.filter((stop) => {
    if (seen.has(stop.pedidoId)) return false
    seen.add(stop.pedidoId)
    return true
  })
}

export default function TransportistaPortal() {
  const navigate = useNavigate()
  const { dbUser, loading, sessionReady, signOut } = useAuth()
  const [routes, setRoutes] = useState<DespachoRuta[]>([])
  const [kpis, setKpis] = useState<TransportistaKpi | null>(null)
  const [loadingRoutes, setLoadingRoutes] = useState(false)
  const [action, setAction] = useState('')
  const [codes, setCodes] = useState<Record<number, string>>({})
  const [scannerPedidoId, setScannerPedidoId] = useState<number | null>(null)

  useEffect(() => {
    if (loading) return
    if (!sessionReady || !dbUser) {
      void navigate({ to: '/loginTransportista' })
      return
    }
    if (dbUser.rol?.codigo !== 'TRANSPORTISTA') {
      toast.error('Este portal está reservado para cuentas TRANSPORTISTA.')
      void signOut().finally(() => navigate({ to: '/loginTransportista' }))
    }
  }, [loading, sessionReady, dbUser, navigate, signOut])

  const loadRoutes = useCallback(async () => {
    if (dbUser?.rol?.codigo !== 'TRANSPORTISTA') return
    setLoadingRoutes(true)
    try {
      const [nextRoutes, nextKpis] = await Promise.all([getMisRutasTransportista(), getKpisTransportista()])
      setRoutes(nextRoutes)
      setKpis(nextKpis)
    }
    catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudieron cargar tus rutas.') }
    finally { setLoadingRoutes(false) }
  }, [dbUser?.rol?.codigo])

  useEffect(() => { void loadRoutes() }, [loadRoutes])

  const activeRoutes = useMemo(() => routes.filter((route) => ['PLANIFICADA', 'EN_RUTA'].includes(route.estado)), [routes])
  const historyRoutes = useMemo(() => routes.filter((route) => !['PLANIFICADA', 'EN_RUTA'].includes(route.estado)), [routes])

  const updateRoute = (updated: DespachoRuta) => setRoutes((current) => current.map((route) => route.id === updated.id ? updated : route))

  const startRoute = async (routeId: number) => {
    const route = routes.find((item) => item.id === routeId)
    const pending = route ? uniqueStops(route.paradas).filter(stopIsOpen).length : 0
    if (!window.confirm(`¿Iniciar la ruta #${routeId}? Se registrará la hora de salida y comenzará el seguimiento de sus ${pending} entregas.`)) return
    setAction(`${routeId}-start`)
    try { updateRoute(await iniciarRutaTransportista(routeId)); toast.success('Salida del almacén registrada.') }
    catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo iniciar la ruta.') }
    finally { setAction('') }
  }

  const changeStop = async (route: DespachoRuta, stop: DespachoParada, status: 'ENTREGADO' | 'INCIDENCIA' | 'REPROGRAMADO') => {
    const key = `${route.id}-${stop.pedidoId}`
    const payload: { codigoConformidad?: string; observacion?: string } = {}
    if (status === 'ENTREGADO') {
      const code = (codes[stop.pedidoId] ?? '').trim().toUpperCase()
      if (code.length !== 8) { toast.error('El código de conformidad debe tener 8 caracteres. Pídele al cliente que muestre su código o QR.'); return }
      payload.codigoConformidad = code
    } else {
      const reason = window.prompt(status === 'INCIDENCIA' ? 'Describe la incidencia:' : 'Motivo para reprogramar la entrega:', '')
      if (reason === null) return
      if (!reason.trim()) { toast.error('El motivo es obligatorio.'); return }
      payload.observacion = reason.trim()
    }
    setAction(key)
    try {
      updateRoute(await actualizarParadaTransportista(route.id, stop.pedidoId, status, payload))
      setCodes((current) => { const next = { ...current }; delete next[stop.pedidoId]; return next })
      toast.success(status === 'ENTREGADO' ? 'Entrega confirmada.' : `Pedido marcado: ${status === 'INCIDENCIA' ? 'incidencia' : 'reprogramado'}.`)
      if (status === 'ENTREGADO') {
        try { setKpis(await getKpisTransportista()) }
        catch { /* La entrega ya se guardó; se podrá actualizar el KPI después. */ }
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la entrega.') }
    finally { setAction('') }
  }

  const handleQrCode = useCallback((pedidoId: number, code: string) => {
    setCodes((current) => ({ ...current, [pedidoId]: code.toUpperCase() }))
    toast.success('Código leído. Confirma la entrega para guardarla.')
  }, [])

  if (loading || !sessionReady || dbUser?.rol?.codigo !== 'TRANSPORTISTA') {
    return <main className='flex min-h-screen items-center justify-center bg-slate-950 text-white'><Loader2 className='mr-3 h-5 w-5 animate-spin' />Preparando tu portal…</main>
  }

  return <main className='min-h-screen bg-slate-100 pb-12 text-slate-950'>
    <header className='bg-slate-950 text-white'>
      <div className='mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6'>
        <div className='flex items-center gap-3'><span className='flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-600'><Truck className='h-6 w-6' /></span><div><p className='text-xs font-bold uppercase tracking-[.18em] text-violet-300'>Portal de transporte</p><h1 className='text-lg font-black sm:text-xl'>Hola, {dbUser.nombre || 'transportista'}</h1></div></div>
        <Button variant='outline' className='border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white' onClick={() => void signOut()}><LogOut className='mr-2 h-4 w-4' /><span className='hidden sm:inline'>Cerrar sesión</span></Button>
      </div>
    </header>

    <div className='mx-auto max-w-5xl space-y-6 px-3 py-5 sm:px-6 sm:py-8'>
      <section className='flex flex-wrap items-end justify-between gap-3'>
        <div><h2 className='text-2xl font-black'>Mis entregas</h2><p className='mt-1 text-sm text-slate-600'>Consulta tu vehículo, inicia el recorrido y registra cada entrega.</p><p className='mt-1 text-xs text-slate-500'>La aplicación registra los estados y horarios del servicio; no realiza seguimiento GPS en tiempo real.</p></div>
        <Button variant='outline' onClick={() => void loadRoutes()} disabled={loadingRoutes}><RefreshCw className={`mr-2 h-4 w-4 ${loadingRoutes ? 'animate-spin' : ''}`} />Actualizar</Button>
      </section>

      <section className='grid grid-cols-2 gap-3 sm:gap-4'>
        <article className='rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5'><p className='flex items-center gap-2 text-xs font-semibold text-slate-500 sm:text-sm'><Truck className='h-4 w-4 text-violet-700' />Entregas realizadas</p><p className='mt-2 text-3xl font-black'>{kpis?.entregasRealizadas ?? '—'}</p></article>
        <article className='rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5'><p className='flex items-center gap-2 text-xs font-semibold text-slate-500 sm:text-sm'><Star className='h-4 w-4 text-amber-500' />Satisfacción promedio</p><p className='mt-2 text-3xl font-black'>{kpis ? Number(kpis.satisfaccion) > 0 ? `${Number(kpis.satisfaccion).toFixed(2)} / 5` : 'Sin calificaciones' : '—'}</p><p className='mt-1 text-xs text-slate-500'>Promedio de calificaciones de clientes</p></article>
      </section>

      {loadingRoutes && routes.length === 0 ? <div className='rounded-2xl border bg-white p-12 text-center text-slate-500'><Loader2 className='mx-auto mb-2 h-5 w-5 animate-spin' />Cargando asignaciones…</div>
        : activeRoutes.length === 0 ? <div className='rounded-2xl border border-dashed bg-white p-10 text-center'><Truck className='mx-auto mb-3 h-9 w-9 text-slate-300' /><h3 className='font-bold'>No tienes rutas activas</h3><p className='mt-1 text-sm text-slate-500'>Cuando te asignen pedidos, aparecerán aquí junto con el vehículo y el orden de entrega.</p></div>
          : activeRoutes.map((route) => <article key={route.id} className='overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm'>
            <div className='space-y-4 border-b bg-white p-4 sm:p-6'>
              <div className='flex flex-wrap items-start justify-between gap-3'>
                <div><div className='flex flex-wrap items-center gap-2'><h3 className='text-xl font-black'>Ruta #{route.id}</h3><span className={`rounded-full px-3 py-1 text-xs font-bold ${route.estado === 'EN_RUTA' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{route.estado === 'EN_RUTA' ? 'EN RUTA' : 'LISTA PARA INICIAR'}</span></div><p className='mt-2 flex items-center gap-2 text-sm text-slate-600'><Truck className='h-4 w-4' />Vehículo {route.placa} · {Number(route.pesoTotalKg).toFixed(3)} kg</p><p className='mt-1 flex items-center gap-2 text-xs text-slate-500'><Clock3 className='h-3.5 w-3.5' />{route.inicioEn ? `Salida ${new Date(route.inicioEn).toLocaleString('es-PE')}` : `Asignada ${new Date(route.planificadaEn).toLocaleString('es-PE')}`}</p></div>
                {route.estado === 'PLANIFICADA' && <Button className='min-h-12 w-full bg-violet-700 text-base font-bold hover:bg-violet-800 sm:w-auto' disabled={action === `${route.id}-start`} onClick={() => void startRoute(route.id)}>{action === `${route.id}-start` ? <Loader2 className='mr-2 h-5 w-5 animate-spin' /> : <Play className='mr-2 h-5 w-5' />}Iniciar ruta</Button>}
              </div>
              {(() => {
                const stops = uniqueStops(route.paradas)
                const delivered = stops.filter((stop) => stop.estado === 'ENTREGADO').length
                const exceptions = stops.filter((stop) => ['INCIDENCIA', 'REPROGRAMADO'].includes(stop.estado)).length
                const pending = stops.filter(stopIsOpen).length
                const percent = stops.length ? Math.round((delivered / stops.length) * 100) : 0
                return <div className='rounded-xl border bg-slate-50 p-3' aria-label={`Avance de ruta: ${delivered} de ${stops.length} entregas completadas`}>
                  <div className='flex flex-wrap justify-between gap-2 text-xs font-semibold text-slate-700'><span>{delivered} de {stops.length} entregas completadas</span><span>{pending} pendientes · {exceptions} con incidencia o reprogramación</span></div>
                  <div className='mt-2 h-2 overflow-hidden rounded-full bg-slate-200'><div className='h-full rounded-full bg-emerald-500 transition-all' style={{ width: `${percent}%` }} /></div>
                </div>
              })()}
              <p className='flex items-start gap-2 rounded-xl border border-violet-100 bg-violet-50 px-3 py-2 text-sm text-violet-950'><MapPinned className='mt-0.5 h-4 w-4 shrink-0 text-violet-700' /><span><strong>Salida:</strong> {route.origenDireccion}</span></p>
              <RouteGeometryPreview route={{ ...route, paradas: uniqueStops(route.paradas) }} />
            </div>
            <div className='space-y-3 p-3 sm:p-6'>
              <h4 className='px-1 text-sm font-black uppercase tracking-wide text-slate-500'>Orden de entrega · {uniqueStops(route.paradas).filter(stopIsOpen).length} pendiente(s)</h4>
              {uniqueStops(route.paradas).map((stop) => <section key={stop.pedidoId} className={`rounded-2xl border p-4 ${stop.estado === 'ENTREGADO' ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200 bg-white'}`}>
                <div className='flex gap-3'>
                  <span className='flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-700 font-black text-white'>{stop.secuencia}</span>
                  <div className='min-w-0 flex-1'>
                    <div className='flex flex-wrap items-start justify-between gap-2'><div><p className='font-bold'>{stop.nombreCliente}</p><p className='text-xs text-slate-500'>{stop.codigo} · {stop.estado.replaceAll('_', ' ')}</p></div>{stop.estado === 'ENTREGADO' && <CheckCircle2 className='h-5 w-5 text-emerald-600' />}</div>
                    <p className='mt-2 flex items-start gap-2 text-sm text-slate-700'><MapPinned className='mt-0.5 h-4 w-4 shrink-0 text-violet-600' /><span>{stop.direccion || 'Dirección no registrada'} · Ubigeo {stop.ubigeo || '—'}</span></p>
                    <div className='mt-2 flex flex-wrap gap-3 text-xs text-slate-600'>{stop.telefonoCliente && <a className='flex items-center gap-1 font-semibold text-violet-700' href={`tel:${stop.telefonoCliente}`}><Phone className='h-3.5 w-3.5' />{stop.telefonoCliente}</a>}{stop.latitud != null && stop.longitud != null && <a className='flex items-center gap-1 font-semibold text-violet-700' href={`https://www.google.com/maps/dir/?api=1&destination=${stop.latitud},${stop.longitud}`} target='_blank' rel='noreferrer'><Navigation className='h-3.5 w-3.5' />Abrir navegación</a>}</div>
                    {stop.observacion && <p className='mt-2 flex gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900'><AlertTriangle className='h-4 w-4 shrink-0' />{stop.observacion}</p>}
                    {route.estado === 'EN_RUTA' && stopIsOpen(stop) && <div className='mt-4 space-y-3 border-t pt-3'>
                      <label className='block text-xs font-bold text-slate-600' htmlFor={`confirmation-${stop.pedidoId}`}>Código de conformidad del cliente</label>
                      <p className='text-xs text-slate-500'>Pídele el código de 8 caracteres o escanea el QR que muestra en Mis pedidos.</p>
                      <div className='flex gap-2'><Input id={`confirmation-${stop.pedidoId}`} inputMode='text' autoCapitalize='characters' autoComplete='off' maxLength={8} placeholder='8 caracteres' value={codes[stop.pedidoId] ?? ''} onChange={(event) => setCodes((current) => ({ ...current, [stop.pedidoId]: event.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase() }))} className='h-12 flex-1 font-mono text-lg tracking-[.16em]' /><Button type='button' variant='outline' className='h-12 px-4' aria-label='Escanear QR de conformidad' onClick={() => setScannerPedidoId(stop.pedidoId)}><Camera className='h-5 w-5' /><span className='ml-2 hidden sm:inline'>Escanear QR</span></Button></div>
                      <Button type='button' className='min-h-12 w-full bg-emerald-600 text-base font-bold hover:bg-emerald-700' disabled={action === `${route.id}-${stop.pedidoId}` || (codes[stop.pedidoId] ?? '').trim().length !== 8} onClick={() => void changeStop(route, stop, 'ENTREGADO')}>{action === `${route.id}-${stop.pedidoId}` ? <Loader2 className='mr-2 h-5 w-5 animate-spin' /> : <CheckCircle2 className='mr-2 h-5 w-5' />}Confirmar entrega</Button>
                      <div className='grid grid-cols-2 gap-2'><Button type='button' variant='outline' className='min-h-11 text-amber-800' disabled={Boolean(action)} onClick={() => void changeStop(route, stop, 'INCIDENCIA')}><AlertTriangle className='mr-1 h-4 w-4' />Incidencia</Button><Button type='button' variant='outline' className='min-h-11' disabled={Boolean(action)} onClick={() => void changeStop(route, stop, 'REPROGRAMADO')}>Reprogramar</Button></div>
                    </div>}
                  </div>
                </div>
              </section>)}
            </div>
          </article>)}

      {historyRoutes.length > 0 && <section className='space-y-3'><h3 className='text-lg font-black'>Rutas anteriores</h3>{historyRoutes.map((route) => <details key={route.id} className='rounded-2xl border bg-white p-4'><summary className='cursor-pointer font-bold'>Ruta #{route.id} · {route.estado.replaceAll('_', ' ')} · {route.placa} · {new Date(route.planificadaEn).toLocaleDateString('es-PE')}</summary><div className='mt-3 space-y-2 text-sm text-slate-600'><p>Inicio: {route.inicioEn ? new Date(route.inicioEn).toLocaleString('es-PE') : 'No iniciado'} · Fin: {route.finEn ? new Date(route.finEn).toLocaleString('es-PE') : '—'}</p>{route.paradas.map((stop) => <p key={stop.pedidoId}>{stop.secuencia}. {stop.codigo} · {stop.nombreCliente} · {stop.estado.replaceAll('_', ' ')}</p>)}</div></details>)}</section>}
    </div>
    {scannerPedidoId != null && <QrScanner pedidoId={scannerPedidoId} onCode={(code) => handleQrCode(scannerPedidoId, code)} onClose={() => setScannerPedidoId(null)} />}
  </main>
}
