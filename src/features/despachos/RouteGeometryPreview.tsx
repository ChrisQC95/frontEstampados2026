import { useState } from 'react'
import type { DespachoRuta } from './api'

export function RouteGeometryPreview({ route }: { route: DespachoRuta }) {
  const [zoom, setZoom] = useState(1)
  let coordinates: [number, number][] = []
  try {
    const parsed = JSON.parse(route.rutaGeojson) as { coordinates?: [number, number][] }
    coordinates = parsed.coordinates ?? []
  } catch { /* Route preview remains optional if the routing provider's data cannot be parsed. */ }
  const stops = [
    [route.origenLongitud, route.origenLatitud] as [number, number],
    ...route.paradas.map((stop) => [stop.longitud ?? 0, stop.latitud ?? 0] as [number, number]),
  ]
  if (!coordinates.length) coordinates = stops
  const all = [...coordinates, ...stops]
  const xs = all.map((point) => point[0])
  const ys = all.map((point) => point[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const dx = maxX - minX || 0.0001, dy = maxY - minY || 0.0001
  const project = ([x, y]: [number, number]) => [28 + ((x - minX) / dx) * 744, 372 - ((y - minY) / dy) * 344] as const
  const path = coordinates.map((point, index) => `${index === 0 ? 'M' : 'L'} ${project(point).join(' ')}`).join(' ')
  return <div className='overflow-hidden rounded-xl border bg-slate-50'>
    <div className='flex flex-wrap items-center justify-between gap-2 border-b bg-white px-3 py-2 text-xs text-slate-600'><span><strong className='text-slate-800'>Salida ·</strong> {route.origenDireccion || 'Base de despacho'} <span className='ml-1 inline-block h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-900 align-middle shadow' aria-label='Marcador de origen' /></span><div className='flex items-center gap-3'><span>{(route.distanciaMetros / 1000).toFixed(1)} km · {Math.round(route.duracionSegundos / 60)} min aprox.</span><div className='flex overflow-hidden rounded-md border bg-white' aria-label='Controles de zoom del recorrido'><button type='button' className='h-7 w-8 text-base font-bold hover:bg-slate-50 disabled:opacity-40' onClick={() => setZoom((value) => Math.min(3, Number((value + 0.25).toFixed(2))))} disabled={zoom >= 3} aria-label='Acercar recorrido'>+</button><button type='button' className='h-7 w-8 border-l text-base font-bold hover:bg-slate-50 disabled:opacity-40' onClick={() => setZoom((value) => Math.max(0.75, Number((value - 0.25).toFixed(2))))} disabled={zoom <= 0.75} aria-label='Alejar recorrido'>−</button></div></div></div>
    <svg viewBox='0 0 800 400' className='h-56 w-full' role='img' aria-label='Vista esquemática del orden de ruta'>
      <g transform={`translate(400 200) scale(${zoom}) translate(-400 -200)`}>
      <path d={path} fill='none' stroke='#6d28d9' strokeWidth='5' strokeLinecap='round' strokeLinejoin='round' />
      <circle cx={project(stops[0])[0]} cy={project(stops[0])[1]} r='11' fill='#0f172a' stroke='white' strokeWidth='3' />
      {route.paradas.map((stop, index) => {
        const point = project([stop.longitud ?? 0, stop.latitud ?? 0])
        return <g key={stop.pedidoId}><circle cx={point[0]} cy={point[1]} r='12' fill='#7c3aed' stroke='white' strokeWidth='3' /><text x={point[0]} y={point[1] + 4} textAnchor='middle' fontSize='11' fontWeight='700' fill='white'>{index + 1}</text></g>
      })}
      </g>
    </svg>
    <p className='border-t bg-white px-3 py-2 text-[11px] text-slate-500'>Esquema de recorrido vial; el orden y los tiempos son estimados por OSRM.</p>
  </div>
}
