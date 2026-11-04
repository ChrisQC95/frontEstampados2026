import { useEffect, useMemo, useRef, useState } from 'react'

type Coordinates = { latitude: number; longitude: number }
type Point = { x: number; y: number }
type Drag = { pointerId: number; start: Point; center: Point; mode: 'map' | 'marker'; moved: boolean }

const TILE_SIZE = 256
const INITIAL_CENTER = { latitude: -12.0464, longitude: -77.0428 }

function project({ latitude, longitude }: Coordinates, zoom: number): Point {
  const world = TILE_SIZE * 2 ** zoom
  const lat = Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI / 180
  return { x: (longitude + 180) / 360 * world, y: (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * world }
}

function unproject({ x, y }: Point, zoom: number): Coordinates {
  const world = TILE_SIZE * 2 ** zoom
  const wrappedX = ((x % world) + world) % world
  const boundedY = Math.max(0, Math.min(world, y))
  return {
    longitude: wrappedX / world * 360 - 180,
    latitude: Math.atan(Math.sinh(Math.PI * (1 - 2 * boundedY / world))) * 180 / Math.PI,
  }
}

export default function DeliveryLocationMap({ value, onChange, interactive = true }: {
  value: Coordinates | null
  onChange: (coordinates: Coordinates) => void
  interactive?: boolean
}) {
  const [center, setCenter] = useState<Coordinates>(value ?? INITIAL_CENTER)
  const [zoom, setZoom] = useState(14)
  const [size, setSize] = useState({ width: 640, height: 256 })
  const drag = useRef<Drag | null>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  const centerPixel = useMemo(() => project(center, zoom), [center, zoom])
  const markerPoint = value ? project(value, zoom) : null
  const markerPosition = markerPoint ? {
    x: markerPoint.x - centerPixel.x + size.width / 2,
    y: markerPoint.y - centerPixel.y + size.height / 2,
  } : null

  const tileRangeX = Math.ceil(size.width / TILE_SIZE / 2) + 1
  const tileRangeY = Math.ceil(size.height / TILE_SIZE / 2) + 1
  const baseTileX = Math.floor(centerPixel.x / TILE_SIZE)
  const baseTileY = Math.floor(centerPixel.y / TILE_SIZE)
  const tileOffsetX = size.width / 2 - centerPixel.x + baseTileX * TILE_SIZE
  const tileOffsetY = size.height / 2 - centerPixel.y + baseTileY * TILE_SIZE
  const tileCount = 2 ** zoom
  const tiles: { key: string; url: string; left: number; top: number }[] = []
  for (let dx = -tileRangeX; dx <= tileRangeX; dx++) {
    for (let dy = -tileRangeY; dy <= tileRangeY; dy++) {
      const rawX = baseTileX + dx
      const y = baseTileY + dy
      if (y < 0 || y >= tileCount) continue
      const x = ((rawX % tileCount) + tileCount) % tileCount
      tiles.push({
        key: `${zoom}/${x}/${y}`,
        url: `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`,
        left: tileOffsetX + dx * TILE_SIZE,
        top: tileOffsetY + dy * TILE_SIZE,
      })
    }
  }

  useEffect(() => {
    const element = mapRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    setSize({ width: element.clientWidth, height: element.clientHeight })
    return () => observer.disconnect()
  }, [])

  const coordinatesAt = (clientX: number, clientY: number) => {
    const bounds = mapRef.current?.getBoundingClientRect()
    if (!bounds) return center
    return unproject({
      x: centerPixel.x + clientX - bounds.left - bounds.width / 2,
      y: centerPixel.y + clientY - bounds.top - bounds.height / 2,
    }, zoom)
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return
    if (event.button !== 0) return
    if ((event.target as HTMLElement).closest('[data-map-controls]')) return
    const marker = (event.target as HTMLElement).closest('[data-map-marker]')
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      center: centerPixel,
      mode: marker ? 'marker' : 'map',
      moved: false,
    }
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return
    const currentDrag = drag.current
    if (!currentDrag || currentDrag.pointerId !== event.pointerId) return
    const dx = event.clientX - currentDrag.start.x
    const dy = event.clientY - currentDrag.start.y
    if (Math.abs(dx) + Math.abs(dy) > 4) currentDrag.moved = true
    if (!currentDrag.moved) return
    if (currentDrag.mode === 'marker') onChange(coordinatesAt(event.clientX, event.clientY))
    else setCenter(unproject({ x: currentDrag.center.x - dx, y: currentDrag.center.y - dy }, zoom))
  }

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return
    const currentDrag = drag.current
    if (!currentDrag || currentDrag.pointerId !== event.pointerId) return
    if (currentDrag.mode === 'map' && !currentDrag.moved) onChange(coordinatesAt(event.clientX, event.clientY))
    drag.current = null
  }

  return (
    <div>
      <div
        ref={mapRef}
        className={`relative h-64 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 select-none ${interactive ? 'touch-none' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current = null }}
        role='application'
        aria-label={interactive
          ? 'Mapa interactivo para elegir el punto de entrega. Arrastra el mapa o el marcador.'
          : 'Mapa de la ubicación fija del almacén.'}
      >
        {tiles.map((tile) => (
          <img key={tile.key} src={tile.url} alt='' draggable={false} className='pointer-events-none absolute max-w-none' style={{ left: tile.left, top: tile.top, width: TILE_SIZE, height: TILE_SIZE }} />
        ))}
        {markerPosition && (
          <div data-map-marker className='absolute z-10 -translate-x-1/2 -translate-y-full cursor-grab active:cursor-grabbing' style={{ left: markerPosition.x, top: markerPosition.y }} aria-label='Marcador de entrega'>
            <svg width='34' height='42' viewBox='0 0 34 42' aria-hidden='true'>
              <path d='M17 1C8.2 1 1 8.1 1 16.8 1 28.3 17 41 17 41s16-12.7 16-24.2C33 8.1 25.8 1 17 1Z' fill='#581c87' stroke='white' strokeWidth='2' />
              <circle cx='17' cy='16' r='5' fill='white' />
            </svg>
          </div>
        )}
        <div data-map-controls className='absolute top-3 right-3 z-20 flex flex-col overflow-hidden rounded-lg border bg-white shadow'>
          <button type='button' className='h-9 w-9 text-lg font-bold hover:bg-slate-50' onClick={() => setZoom((value) => Math.min(19, value + 1))} aria-label='Acercar'>+</button>
          <button type='button' className='h-9 w-9 border-t text-lg font-bold hover:bg-slate-50' onClick={() => setZoom((value) => Math.max(3, value - 1))} aria-label='Alejar'>−</button>
        </div>
        {interactive && !value && <div className='pointer-events-none absolute right-3 bottom-3 left-3 z-10 rounded-md bg-white/90 px-3 py-2 text-center text-xs text-slate-700 shadow'>Haz clic en el punto de entrega o arrastra el mapa hasta el lugar y selecciona el punto.</div>}
        <a className='absolute bottom-1 left-1 z-10 bg-white/85 px-1 text-[10px] text-slate-700 underline' href='https://www.openstreetmap.org/copyright' target='_blank' rel='noreferrer'>© OpenStreetMap contributors</a>
      </div>
      {value && <p className='mt-2 text-xs text-slate-500'>Punto seleccionado: {value.latitude.toFixed(6)}, {value.longitude.toFixed(6)}</p>}
    </div>
  )
}
