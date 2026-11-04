import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ShoppingBag } from 'lucide-react'
import { Navbar } from '@/components/landing/Navbar'
import { CustomerOrdersTable } from '@/components/landing/CustomerOrdersTable'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { useEffect } from 'react'

export const Route = createFileRoute('/mis-pedidos')({ component: MisPedidosPage })

function MisPedidosPage() {
  const navigate = useNavigate()
  const { dbUser, loading, sessionReady } = useAuth()

  useEffect(() => {
    if (!loading && sessionReady && dbUser?.rol?.codigo !== 'CLIENTE_TIENDA') {
      void navigate({ to: '/tienda', replace: true })
    }
  }, [dbUser?.rol?.codigo, loading, navigate, sessionReady])

  return <div className='min-h-screen bg-[#f7f0ff] text-slate-900'>
    <Navbar />
    <main className='mx-auto max-w-7xl px-3 py-6 sm:px-6 sm:py-10 lg:px-8'>
      <div className='mx-auto mb-6 flex max-w-6xl flex-col gap-4 rounded-2xl bg-gradient-to-r from-violet-950 to-violet-800 p-5 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-7'>
        <div><p className='text-xs font-bold uppercase tracking-[.18em] text-violet-200'>Área de cliente</p><h1 className='mt-1 text-2xl font-black sm:text-3xl'>Tus compras, siempre a la mano</h1><p className='mt-2 max-w-2xl text-sm leading-6 text-violet-100'>Consulta el estado de tus pedidos y ten listo tu código de conformidad para cuando llegue el repartidor.</p></div>
        <Button type='button' onClick={() => void navigate({ to: '/tienda' })} className='min-h-11 shrink-0 bg-white text-violet-900 hover:bg-violet-50'><ShoppingBag className='mr-2 h-4 w-4' />Ir a la tienda</Button>
      </div>
      {loading || !sessionReady ? <div className='rounded-2xl border bg-white p-10 text-center text-sm text-slate-500'>Validando tu sesión...</div> : dbUser?.rol?.codigo === 'CLIENTE_TIENDA' ? <CustomerOrdersTable /> : <div className='rounded-2xl border bg-white p-8 text-center'><p className='font-semibold'>Redirigiendo a la tienda...</p><Button variant='ghost' className='mt-3' onClick={() => void navigate({ to: '/tienda' })}><ArrowLeft className='mr-2 h-4 w-4' />Volver</Button></div>}
    </main>
  </div>
}
