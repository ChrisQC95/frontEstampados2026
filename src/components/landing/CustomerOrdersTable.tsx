import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Loader2, Maximize2, Package, RefreshCw, Search, Star, X, XCircle } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { calificarEntregaPedido, cancelarPedidoTienda, getMisPedidosTienda, type PedidoTiendaResumen } from '@/features/tienda-pedidos/api'

function money(value: number) { return `S/ ${Number(value || 0).toFixed(2)}` }
function orderDate(value: string) { return new Date(value).toLocaleDateString('es-PE', { year: 'numeric', month: 'short', day: 'numeric' }) }
function orderStatus(order: PedidoTiendaResumen) {
  if (order.estadoProceso === 'CANCELADO' || order.estadoEntrega === 'CANCELADO') return 'CANCELADO'
  if (order.estadoEntrega === 'ENTREGADO') return 'ENTREGADO'
  if (order.estadoEntrega === 'EN_RUTA') return 'EN_RUTA'
  if (order.estadoProceso === 'PENDIENTE_PAGO') return 'PENDIENTE_PAGO'
  if (order.estadoProceso === 'PAGO_RECHAZADO') return 'PAGO_RECHAZADO'
  if (order.estadoProceso === 'REVISAR') return 'EN_REVISION'
  return order.estadoPedido || order.estadoGestion
}
function statusLabel(status: string) {
  return ({ PENDIENTE_PAGO: 'Pendiente de pago', PAGO_RECHAZADO: 'Pago rechazado', EN_PRODUCCION: 'En producción', LISTO_ENTREGA: 'Listo para despacho', EN_RUTA: 'En camino', ENTREGADO: 'Entregado', CANCELADO: 'Cancelado', EN_REVISION: 'En revisión', PENDIENTE: 'Pendiente' } as Record<string, string>)[status] || status.replaceAll('_', ' ')
}
function statusClass(status: string) {
  if (status === 'ENTREGADO') return 'bg-emerald-100 text-emerald-800'
  if (status === 'CANCELADO' || status === 'PAGO_RECHAZADO') return 'bg-rose-100 text-rose-800'
  if (status === 'EN_RUTA') return 'bg-sky-100 text-sky-800'
  if (status === 'EN_REVISION') return 'bg-violet-100 text-violet-800'
  return 'bg-amber-100 text-amber-800'
}

function ConformityQr({ order }: { order: PedidoTiendaResumen }) {
  const [expanded, setExpanded] = useState(false)
  if (!order.codigoConformidad) return null
  const value = JSON.stringify({ pedidoId: order.pedidoId, codigo: order.codigoConformidad })
  return <>
    <div className='mt-3 rounded-xl border border-violet-200 bg-violet-50 p-3'>
      <p className='text-xs font-black text-violet-950'>Código para recibir tu pedido</p>
      <p className='mt-1 text-xs leading-5 text-slate-700'>Compártelo con el repartidor <strong>cuando te entregue el pedido</strong>. Sin este código no podrá confirmar la entrega. También podrás encontrarlo aquí en el detalle de tu pedido.</p>
      <div className='mt-3 flex items-center gap-3'>
        <button type='button' onClick={() => setExpanded(true)} className='group relative rounded-lg bg-white p-1 ring-1 ring-violet-200' aria-label='Ampliar código QR de conformidad'>
          <QRCodeSVG value={value} size={88} level='M' includeMargin />
          <span className='absolute inset-0 grid place-items-center rounded-lg bg-slate-950/0 text-white transition group-hover:bg-slate-950/35'><Maximize2 className='h-5 w-5 opacity-0 drop-shadow group-hover:opacity-100' /></span>
        </button>
        <div><p className='text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Código de entrega</p><p className='mt-1 break-all font-mono text-xl font-black tracking-[.12em] text-slate-950'>{order.codigoConformidad}</p><button type='button' onClick={() => setExpanded(true)} className='mt-1 text-xs font-bold text-violet-800 underline underline-offset-2'>Ampliar QR</button></div>
      </div>
    </div>
    {expanded && <div className='fixed inset-0 z-[110] grid place-items-center bg-slate-950/75 p-4' role='dialog' aria-modal='true' aria-label={`QR de entrega del pedido ${order.codigo}`} onClick={() => setExpanded(false)}>
      <div className='w-full max-w-sm rounded-3xl bg-white p-5 text-center shadow-2xl sm:p-7' onClick={(event) => event.stopPropagation()}>
        <div className='flex items-center justify-between text-left'><div><p className='text-xs font-bold uppercase tracking-wider text-violet-700'>Conformidad de entrega</p><h3 className='mt-1 font-black text-slate-950'>Pedido {order.codigo}</h3></div><button type='button' onClick={() => setExpanded(false)} aria-label='Cerrar QR ampliado' className='rounded-full p-2 hover:bg-slate-100'><X className='h-5 w-5' /></button></div>
        <div className='mx-auto mt-5 inline-block rounded-2xl border border-violet-100 bg-white p-3'><QRCodeSVG value={value} size={280} level='H' includeMargin /></div>
        <p className='mt-4 text-sm text-slate-600'>Muestra este QR al repartidor al recibir tu pedido.</p>
        <p className='mt-2 font-mono text-2xl font-black tracking-[.16em] text-violet-900'>{order.codigoConformidad}</p>
      </div>
    </div>}
  </>
}

export function CustomerOrdersTable({ refreshKey = 0 }: { refreshKey?: number }) {
  type OrderFilter = 'TODOS' | 'ACTIVOS' | 'ENTREGADOS' | 'CANCELADOS'
  const [orders, setOrders] = useState<PedidoTiendaResumen[]>([])
  const [loading, setLoading] = useState(true)
  const [cancelingId, setCancelingId] = useState<number | null>(null)
  const [ratingOrderId, setRatingOrderId] = useState<number | null>(null)
  const [ratingScore, setRatingScore] = useState(5)
  const [ratingComment, setRatingComment] = useState('')
  const [savingRating, setSavingRating] = useState(false)
  const [filter, setFilter] = useState<OrderFilter>('TODOS')
  const [query, setQuery] = useState('')

  const load = async () => {
    setLoading(true)
    try { setOrders(await getMisPedidosTienda()) }
    catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudieron cargar tus pedidos.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [refreshKey])

  useEffect(() => {
    if (ratingOrderId != null) return
    const pendingRating = orders.find((order) => order.estadoEntrega === 'ENTREGADO' && order.calificacionEntrega == null)
    if (pendingRating) {
      setFilter('TODOS')
      setQuery('')
      setRatingOrderId(pendingRating.pedidoId)
      setRatingScore(5)
    }
  }, [orders, ratingOrderId])

  const filteredOrders = useMemo(() => orders.filter((order) => {
    const status = orderStatus(order)
    const matchesFilter = filter === 'TODOS'
      || (filter === 'ENTREGADOS' && status === 'ENTREGADO')
      || (filter === 'CANCELADOS' && status === 'CANCELADO')
      || (filter === 'ACTIVOS' && status !== 'ENTREGADO' && status !== 'CANCELADO')
    const searchText = `${order.codigo} ${order.nombreCliente} ${order.items.map((item) => item.productoNombre).join(' ')}`.toLowerCase()
    return matchesFilter && searchText.includes(query.trim().toLowerCase())
  }), [orders, filter, query])

  const cancel = async (order: PedidoTiendaResumen) => {
    if (!window.confirm(`¿Cancelar el pedido ${order.codigo}? Esta acción devolverá los productos al stock.`)) return
    setCancelingId(order.pedidoId)
    try {
      const updated = await cancelarPedidoTienda(order.pedidoId)
      setOrders((current) => current.map((item) => item.pedidoId === updated.pedidoId ? updated : item))
      toast.success(`El pedido ${order.codigo} fue cancelado.`)
    } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo cancelar el pedido.') }
    finally { setCancelingId(null) }
  }

  const submitRating = async (order: PedidoTiendaResumen) => {
    setSavingRating(true)
    try {
      const updated = await calificarEntregaPedido(order.pedidoId, ratingScore, ratingComment)
      setOrders((current) => current.map((item) => item.pedidoId === updated.pedidoId ? updated : item))
      setRatingOrderId(null)
      setRatingComment('')
      toast.success('Gracias por calificar la entrega.')
    } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo guardar la calificación.') }
    finally { setSavingRating(false) }
  }

  const actions = (order: PedidoTiendaResumen) => <div className='space-y-2'>
    {order.estadoGestion === 'PENDIENTE' && <Button type='button' variant='outline' size='sm' className='text-rose-700 hover:bg-rose-50' disabled={cancelingId === order.pedidoId} onClick={() => void cancel(order)}>{cancelingId === order.pedidoId ? <Loader2 className='mr-1 h-4 w-4 animate-spin' /> : <XCircle className='mr-1 h-4 w-4' />}Cancelar pedido</Button>}
    {order.estadoEntrega === 'ENTREGADO' && (order.calificacionEntrega == null ? <>
      {ratingOrderId !== order.pedidoId ? <Button type='button' variant='outline' size='sm' onClick={() => { setRatingOrderId(order.pedidoId); setRatingScore(5) }}><Star className='mr-1 h-4 w-4' />Calificar entrega</Button> : <div className='min-w-52 space-y-2 rounded-xl border bg-white p-3'>
        <p className='text-xs font-semibold text-slate-700'>¿Cómo fue tu entrega?</p><div className='flex items-center gap-1' aria-label='Selecciona de una a cinco estrellas'>{[1, 2, 3, 4, 5].map((score) => <button key={score} type='button' onClick={() => setRatingScore(score)} aria-label={`${score} estrellas`}><Star className={`h-6 w-6 ${score <= ratingScore ? 'fill-amber-400 text-amber-500' : 'text-slate-300'}`} /></button>)}</div>
        <textarea value={ratingComment} onChange={(event) => setRatingComment(event.target.value)} maxLength={1000} placeholder='Observación opcional' className='w-full resize-y rounded-md border p-2 text-xs' rows={2} />
        <p className='text-[11px] text-slate-500'>Tu puntuación es necesaria para completar la evaluación; el comentario es opcional.</p><Button size='sm' disabled={savingRating} onClick={() => void submitRating(order)}>{savingRating ? <Loader2 className='h-4 w-4 animate-spin' /> : 'Enviar calificación'}</Button>
      </div>}
    </> : <span className='text-sm font-semibold text-amber-700' aria-label={`Calificación enviada: ${order.calificacionEntrega} de 5`}>{'★'.repeat(order.calificacionEntrega)}<span className='text-slate-400'>{'★'.repeat(5 - order.calificacionEntrega)}</span><span className='ml-2 text-xs text-slate-500'>Calificado</span></span>)}
  </div>

  const orderContent = (order: PedidoTiendaResumen) => <>
    <ul className='space-y-2'>{order.items.map((item) => <li key={item.id} className='flex min-w-0 items-center gap-2 text-sm'>
      {item.imagenClientePath ? <a href={item.imagenClientePath} target='_blank' rel='noreferrer' title='Abrir diseño del cliente'><img src={item.imagenClientePath} alt='Diseño enviado' className='h-10 w-10 shrink-0 rounded-lg border object-cover' /></a> : <Package className='h-4 w-4 shrink-0 text-violet-600' />}
      <span className='min-w-0'>{item.cantidad} × {item.productoNombre}{item.talla ? ` · Talla ${item.talla}` : ''}{item.color ? ` · ${item.color}` : ''}</span>
    </li>)}</ul>
    <p className='mt-3 text-xs text-slate-600'><strong>Entrega:</strong> {order.direccionEntrega || 'No indicada'}</p>
    <ConformityQr order={order} />
  </>

  return <section className='mx-auto w-full max-w-6xl'>
    <div className='mb-5 flex flex-wrap items-center justify-between gap-3'>
      <div><p className='text-xs font-bold uppercase tracking-[.18em] text-violet-700'>Tu cuenta</p><h2 className='mt-1 text-2xl font-black text-slate-950 sm:text-3xl'>Mis pedidos</h2><p className='mt-1 text-sm text-slate-600'>Revisa el avance, el pago y los datos de entrega. Si el pedido está en ruta, ten listo tu código para el repartidor.</p></div>
      <Button type='button' variant='outline' onClick={() => void load()} disabled={loading} className='min-h-10'><RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Actualizar</Button>
    </div>
    {orders.length > 0 && <div className='mb-4 space-y-3'>
      <div className='flex flex-wrap gap-2'>{(['TODOS', 'ACTIVOS', 'ENTREGADOS', 'CANCELADOS'] as const).map((key) => <button type='button' key={key} onClick={() => setFilter(key)} className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${filter === key ? 'border-violet-700 bg-violet-700 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{({ TODOS: `Todos (${orders.length})`, ACTIVOS: `En proceso (${orders.filter((o) => !['ENTREGADO', 'CANCELADO'].includes(orderStatus(o))).length})`, ENTREGADOS: `Entregados (${orders.filter((o) => orderStatus(o) === 'ENTREGADO').length})`, CANCELADOS: `Cancelados (${orders.filter((o) => orderStatus(o) === 'CANCELADO').length})` } as const)[key]}</button>)}</div>
      <div className='relative w-full sm:max-w-sm'><Search className='absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' /><Input value={query} onChange={(event) => setQuery(event.target.value)} className='min-h-11 pl-9' placeholder='Buscar por código o producto' /></div>
    </div>}
    {loading ? <div className='rounded-2xl border bg-white p-10 text-center text-slate-500'><Loader2 className='mx-auto mb-2 h-5 w-5 animate-spin' />Cargando pedidos...</div>
      : orders.length === 0 ? <div className='rounded-2xl border border-dashed bg-white p-10 text-center'><Package className='mx-auto h-9 w-9 text-slate-300' /><p className='mt-3 font-semibold text-slate-700'>Aún no tienes pedidos registrados.</p></div>
        : <>
          <div className='space-y-3 sm:hidden'>{filteredOrders.map((order) => { const status = orderStatus(order); return <article key={order.pedidoId} className='rounded-2xl border border-slate-200 bg-white p-4 shadow-sm'>
            <div className='flex items-start justify-between gap-2'><div className='min-w-0'><h3 className='break-all text-sm font-black text-slate-950'>{order.codigo}</h3><p className='mt-1 flex items-center gap-1 text-xs text-slate-500'><CalendarDays className='h-3.5 w-3.5' />{orderDate(order.fechaCreacion)}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${statusClass(status)}`}>{statusLabel(status)}</span></div>
            <div className='mt-3 flex items-center justify-between border-y border-slate-100 py-3'><div><p className='text-[10px] font-semibold uppercase text-slate-500'>Pago</p><p className='mt-0.5 text-xs font-bold text-slate-800'>{order.estadoPago || 'Pendiente'}{order.metodoPago ? ` · ${order.metodoPago}` : ''}</p><p className='mt-1 text-[10px] font-semibold uppercase text-slate-500'>Entrega</p><p className='mt-0.5 text-xs font-bold text-violet-800'>{statusLabel(order.estadoEntrega)}</p></div><p className='text-lg font-black'>{money(order.total)}</p></div>
            <div className='pt-3'>{orderContent(order)}</div><div className='mt-3 border-t border-slate-100 pt-3'>{actions(order)}</div>
          </article> })}</div>
          <div className='hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm sm:block'><div className='overflow-x-auto'><table className='w-full min-w-[800px] text-left text-sm'><thead className='bg-slate-50 text-xs uppercase text-slate-500'><tr><th className='p-4'>Pedido</th><th className='p-4'>Fecha</th><th className='p-4'>Productos y entrega</th><th className='p-4'>Estado</th><th className='p-4 text-right'>Total</th><th className='p-4'>Acción</th></tr></thead><tbody className='divide-y divide-slate-100'>
            {filteredOrders.map((order) => { const status = orderStatus(order); return <tr key={order.pedidoId} className='align-top hover:bg-slate-50/70'><td className='max-w-44 break-all p-4 font-bold text-slate-900'>{order.codigo}<p className='mt-1 text-xs font-normal text-slate-500'>{order.estadoPago || 'Pago pendiente'}{order.metodoPago ? ` · ${order.metodoPago}` : ''}</p></td><td className='whitespace-nowrap p-4'>{orderDate(order.fechaCreacion)}</td><td className='max-w-md p-4'>{orderContent(order)}</td><td className='p-4'><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusClass(status)}`}>{statusLabel(status)}</span><p className='mt-2 text-xs font-semibold text-violet-700'>Entrega: {statusLabel(order.estadoEntrega)}</p></td><td className='whitespace-nowrap p-4 text-right font-bold'>{money(order.total)}</td><td className='min-w-48 p-4'>{actions(order)}</td></tr> })}
          </tbody></table></div></div>
          {filteredOrders.length === 0 && <div className='rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-slate-500'>No hay pedidos que coincidan con la búsqueda y el filtro seleccionados.</div>}
        </>}
  </section>
}
