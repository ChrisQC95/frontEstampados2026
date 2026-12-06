import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { FirebaseError } from 'firebase/app'
import { signInWithEmailAndPassword, signOut as firebaseSignOut } from 'firebase/auth'
import { Loader2, LockKeyhole, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/context/AuthContext'
import { auth } from '@/lib/firebase'
import { responseErrorMessage } from '@/lib/response-error'
import { clearStoredTwoFactorToken } from '@/lib/two-factor'

const API_URL = import.meta.env.VITE_API_URL

type LoginUser = {
  id: number
  firebaseUid: string
  email: string
  nombre?: string | null
  rol?: { codigo: string; nombre: string; id: number; activo: boolean } | null
  activo?: boolean
}

function errorText(error: unknown) {
  if (error instanceof FirebaseError) {
    if (error.code === 'auth/invalid-credential') return 'Correo o contraseña incorrectos.'
    if (error.code === 'auth/too-many-requests') return 'Demasiados intentos. Espera unos minutos y vuelve a intentar.'
    if (error.code === 'auth/network-request-failed') return 'No se pudo conectar con el servicio de acceso.'
  }
  return error instanceof Error ? error.message : 'No se pudo iniciar sesión.'
}

export default function TransportistaLogin() {
  const navigate = useNavigate()
  const { loading, sessionReady, dbUser, setDbUser } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (loading || !sessionReady || !dbUser) return
    if (dbUser.rol?.codigo === 'TRANSPORTISTA') void navigate({ to: '/transportista' })
    else void firebaseSignOut(auth).then(() => setDbUser(null))
  }, [loading, sessionReady, dbUser, navigate, setDbUser])

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!email.trim() || !password) { toast.error('Ingresa tu correo y contraseña.'); return }
    setSubmitting(true)
    try {
      clearStoredTwoFactorToken()
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password)
      const token = await credential.user.getIdToken()
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ nombre: credential.user.displayName || '' }),
      })
      if (!response.ok) throw new Error(await responseErrorMessage(
        response,
        'Esta cuenta no está habilitada para el portal de transporte',
        'El backend rechazó el acceso transportista (403), pero no devolvió el motivo. Revisa la respuesta o el log del backend.',
      ))
      const account = await response.json() as LoginUser
      if (account.rol?.codigo !== 'TRANSPORTISTA' || !account.activo) {
        await firebaseSignOut(auth)
        setDbUser(null)
        throw new Error('Acceso restringido: se requiere una cuenta activa con rol TRANSPORTISTA.')
      }
      setDbUser(account)
      toast.info('Credenciales validadas. Completa la verificación de dos pasos para entrar.')
    } catch (error) {
      toast.error(errorText(error))
    } finally { setSubmitting(false) }
  }

  return <main className='grid min-h-screen bg-slate-950 text-white lg:grid-cols-[1.05fr_.95fr]'>
    <section className='relative hidden overflow-hidden p-10 lg:flex lg:flex-col lg:justify-between'>
      <div className='absolute inset-0 bg-[radial-gradient(circle_at_25%_15%,rgba(124,58,237,.5),transparent_35%),linear-gradient(145deg,#0f172a,#111827_50%,#312e81)]' />
      <div className='relative flex items-center gap-3'><span className='flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500'><Truck className='h-7 w-7' /></span><span className='font-black tracking-wide'>SABIDURÍA · LOGÍSTICA</span></div>
      <div className='relative max-w-xl'><p className='text-sm font-bold uppercase tracking-[.2em] text-violet-300'>Portal de entregas</p><h1 className='mt-4 text-5xl font-black leading-tight'>Tu ruta, tus entregas, en un solo lugar.</h1><p className='mt-5 max-w-lg text-lg leading-8 text-slate-300'>Acceso rápido diseñado para acompañarte desde la salida del almacén hasta la conformidad de cada cliente.</p></div>
      <p className='relative text-xs text-slate-400'>Acceso exclusivo para transportistas asignados.</p>
    </section>
    <section className='flex min-h-screen items-center justify-center bg-slate-100 px-4 py-8 text-slate-950 sm:px-8'>
      <div className='w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-9'>
        <div className='mb-8 flex items-center gap-3 lg:hidden'><span className='flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-700 text-white'><Truck className='h-7 w-7' /></span><div><p className='text-xs font-bold uppercase tracking-[.16em] text-violet-700'>Portal de transporte</p><h1 className='text-xl font-black'>Iniciar sesión</h1></div></div>
        <div className='mb-7 hidden lg:block'><p className='text-xs font-bold uppercase tracking-[.18em] text-violet-700'>Bienvenido</p><h2 className='mt-2 text-3xl font-black'>Acceso transportista</h2><p className='mt-2 text-sm text-slate-500'>Usa la cuenta que te asignó el administrador.</p></div>
        <form onSubmit={(event) => void submit(event)} className='space-y-5'>
          <div className='space-y-2'><Label htmlFor='transportista-email'>Correo electrónico</Label><Input id='transportista-email' type='email' autoComplete='username' required value={email} onChange={(event) => setEmail(event.target.value)} placeholder='nombre@empresa.com' className='h-12' /></div>
          <div className='space-y-2'><Label htmlFor='transportista-password'>Contraseña</Label><Input id='transportista-password' type='password' autoComplete='current-password' required value={password} onChange={(event) => setPassword(event.target.value)} placeholder='Tu contraseña' className='h-12' /></div>
          <Button type='submit' disabled={submitting || loading} className='h-12 w-full bg-violet-700 text-base font-bold hover:bg-violet-800'>{submitting ? <Loader2 className='mr-2 h-5 w-5 animate-spin' /> : <LockKeyhole className='mr-2 h-5 w-5' />}Entrar al portal</Button>
        </form>
        <p className='mt-6 text-center text-xs leading-5 text-slate-500'>¿No puedes ingresar? Solicita al administrador que active tu cuenta y la vincule a tu registro de conductor.</p>
      </div>
    </section>
  </main>
}
