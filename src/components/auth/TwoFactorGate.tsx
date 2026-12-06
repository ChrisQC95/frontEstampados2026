import { useCallback, useEffect, useRef, useState } from 'react'
import { REGEXP_ONLY_DIGITS } from 'input-otp'
import {
  AlertTriangle,
  Fingerprint,
  Info,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { toast } from 'sonner'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/context/AuthContext'
import {
  checkWebAuthnSupport,
  detectDeviceName,
  formatWebAuthnError,
  isMobileDevice,
  registerBiometricCredential,
  sendEmailOtp,
  verifyBiometricCredential,
  verifyEmailOtp,
} from '@/lib/two-factor'

type SupportStatus = {
  supported: boolean
  secureContext: boolean
  isRawIp: boolean
  platformAvailable: boolean
  hostname: string
}

export function TwoFactorGate() {
  const { user, dbUser, twoFactorState, twoFactorInfo, completeTwoFactor, signOut } = useAuth()
  const isOpen = Boolean(user && dbUser && twoFactorState === 'needs_otp')

  const [activeTab, setActiveTab] = useState<'email' | 'biometric'>('email')
  const [code, setCode] = useState('')
  const [sendingOtp, setSendingOtp] = useState(false)
  const [verifyingOtp, setVerifyingOtp] = useState(false)
  const [biometricBusy, setBiometricBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [emailMasked, setEmailMasked] = useState('')
  const [smtpConfigured, setSmtpConfigured] = useState(true)
  const [biometricEnrolled, setBiometricEnrolled] = useState(false)
  const [showNewDeviceEnroll, setShowNewDeviceEnroll] = useState(false)
  const [deviceName, setDeviceName] = useState(() => detectDeviceName())
  const [support, setSupport] = useState<SupportStatus | null>(null)
  const otpSentForUidRef = useRef<string | null>(null)

  const handleSendOtp = useCallback(async (silent = false) => {
    if (!user) return
    setSendingOtp(true)
    setErrorMessage(null)
    try {
      const token = await user.getIdToken()
      const res = await sendEmailOtp(token)
      setEmailMasked(res.emailMasked)
      setSmtpConfigured(res.smtpConfigured)
      setCooldown(res.cooldownSeconds || 30)
      if (!silent) {
        toast.success(
          res.smtpConfigured
            ? `Código enviado a ${res.emailMasked}`
            : 'Código generado en modo desarrollo (revisa la consola del backend).',
        )
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudo enviar el código.'
      setErrorMessage(msg)
      if (!silent) toast.error(msg)
    } finally {
      setSendingOtp(false)
    }
  }, [user])

  useEffect(() => {
    if (!isOpen || !user) {
      setCode('')
      setErrorMessage(null)
      setShowNewDeviceEnroll(false)
      if (!user) {
        otpSentForUidRef.current = null
      }
      return
    }

    let cancelled = false
    setDeviceName(detectDeviceName())
    if (twoFactorInfo) {
      setEmailMasked(twoFactorInfo.emailMasked)
      setSmtpConfigured(twoFactorInfo.smtpConfigured)
      setCooldown(twoFactorInfo.cooldownSecondsRemaining || 0)
      setBiometricEnrolled(twoFactorInfo.biometricEnrolled)
    }

    void checkWebAuthnSupport().then((sup) => {
      if (cancelled) return
      setSupport(sup)
      const canUseBiometricHere = sup.supported && sup.secureContext && !sup.isRawIp
      if (twoFactorInfo?.biometricEnrolled && canUseBiometricHere) {
        setActiveTab('biometric')
      } else {
        setActiveTab('email')
        if (otpSentForUidRef.current !== user.uid) {
          otpSentForUidRef.current = user.uid
          if (!twoFactorInfo || twoFactorInfo.cooldownSecondsRemaining === 0) {
            void handleSendOtp(true)
          }
        }
      }
    })

    return () => {
      cancelled = true
    }
  }, [isOpen, user, twoFactorInfo, handleSendOtp])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  if (!isOpen || !user || !dbUser) {
    return null
  }

  const handleTabChange = (nextTab: string) => {
    const tab = nextTab === 'biometric' ? 'biometric' : 'email'
    setActiveTab(tab)
    setErrorMessage(null)
    if (tab === 'email' && otpSentForUidRef.current !== user.uid) {
      otpSentForUidRef.current = user.uid
      if (cooldown === 0) {
        void handleSendOtp(true)
      }
    }
  }

  const handleVerifyOtp = async (event?: React.FormEvent) => {
    event?.preventDefault()
    if (code.trim().length !== 6) {
      toast.error('Ingresa el código de 6 dígitos.')
      return
    }
    setVerifyingOtp(true)
    setErrorMessage(null)
    try {
      const token = await user.getIdToken()
      const result = await verifyEmailOtp(token, code)
      otpSentForUidRef.current = null
      completeTwoFactor(result.twoFactorToken)
      toast.success('Verificación completada correctamente.')
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Código incorrecto.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setVerifyingOtp(false)
    }
  }

  const handleBiometricEnroll = async (preferPlatform: boolean) => {
    setBiometricBusy(true)
    setErrorMessage(null)
    try {
      const token = await user.getIdToken()
      const result = await registerBiometricCredential(token, {
        preferPlatform,
        dispositivoNombre: deviceName,
      })
      otpSentForUidRef.current = null
      completeTwoFactor(result.twoFactorToken)
      toast.success('Verificación biométrica activada correctamente.')
    } catch (error) {
      const msg = formatWebAuthnError(error)
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setBiometricBusy(false)
    }
  }

  const handleBiometricVerify = async () => {
    setBiometricBusy(true)
    setErrorMessage(null)
    try {
      const token = await user.getIdToken()
      const result = await verifyBiometricCredential(token)
      otpSentForUidRef.current = null
      completeTwoFactor(result.twoFactorToken)
      toast.success('Identidad verificada correctamente.')
    } catch (error) {
      const msg = formatWebAuthnError(error)
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setBiometricBusy(false)
    }
  }

  const handleSignOut = async () => {
    otpSentForUidRef.current = null
    await signOut()
  }

  const busy = sendingOtp || verifyingOtp || biometricBusy
  const blockedByEnvironment = support
    ? (!support.secureContext || support.isRawIp || !support.supported)
    : false

  return (
    <Dialog open={isOpen} onOpenChange={() => {}}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className='overflow-hidden border-purple-950/15 bg-white p-0 text-slate-950 shadow-2xl sm:max-w-[470px]'
      >
        <div className='border-b border-purple-950/10 bg-gradient-to-br from-purple-50 via-white to-amber-50 px-6 py-5 text-center'>
          <div className='mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-sabiduria-purple text-white shadow-md'>
            <ShieldCheck className='h-7 w-7' />
          </div>
          <DialogHeader className='sm:text-center'>
            <DialogTitle className='text-center text-xl font-black text-sabiduria-purple sm:text-2xl'>
              Verificación en dos pasos
            </DialogTitle>
            <DialogDescription className='text-center text-sm text-slate-600'>
              Elige cómo confirmar tu identidad: código al correo o reconocimiento facial / biometría.
            </DialogDescription>
          </DialogHeader>
          <div className='mt-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-purple-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs'>
            <span className='max-w-[200px] truncate font-semibold'>
              {dbUser.nombre || emailMasked || 'Usuario'}
            </span>
            {dbUser.rol?.nombre && (
              <Badge variant='outline' className='border-purple-200 bg-purple-50 text-[11px] text-sabiduria-purple'>
                {dbUser.rol.nombre}
              </Badge>
            )}
          </div>
        </div>

        <div className='px-6 py-5'>
          <Tabs value={activeTab} onValueChange={handleTabChange}>
            <TabsList className='grid w-full grid-cols-2 bg-slate-100'>
              <TabsTrigger value='email' className='gap-1.5 text-xs sm:text-sm'>
                <Mail className='h-4 w-4' />
                Código por correo
              </TabsTrigger>
              <TabsTrigger value='biometric' className='gap-1.5 text-xs sm:text-sm'>
                <ScanFace className='h-4 w-4' />
                Face ID / Biometría
              </TabsTrigger>
            </TabsList>

            {errorMessage && (
              <Alert variant='destructive' className='mt-4 border-red-200 bg-red-50 text-red-900 [&>svg]:text-red-700'>
                <AlertTriangle className='h-4 w-4' />
                <AlertTitle>No se pudo verificar</AlertTitle>
                <AlertDescription className='text-xs leading-5 text-red-800'>{errorMessage}</AlertDescription>
              </Alert>
            )}

            <TabsContent value='email' className='mt-4 space-y-4'>
              <p className='text-center text-xs text-slate-600'>
                Código de 6 dígitos enviado a{' '}
                <span className='font-semibold text-slate-900'>{emailMasked || dbUser.email}</span>
              </p>

              {!smtpConfigured && (
                <Alert className='border-amber-200 bg-amber-50 text-amber-900'>
                  <Info className='h-4 w-4 text-amber-700' />
                  <AlertTitle className='text-xs font-bold'>Modo desarrollo sin SMTP</AlertTitle>
                  <AlertDescription className='text-xs leading-5 text-amber-800'>
                    No hay credenciales SMTP configuradas aún. Revisa la consola del backend para ver el código de 6 dígitos generado.
                  </AlertDescription>
                </Alert>
              )}

              <form onSubmit={(event) => void handleVerifyOtp(event)} className='space-y-4'>
                <div className='flex flex-col items-center gap-2'>
                  <InputOTP
                    maxLength={6}
                    pattern={REGEXP_ONLY_DIGITS}
                    inputMode='numeric'
                    autoComplete='one-time-code'
                    value={code}
                    onChange={(value) => setCode(value)}
                    disabled={verifyingOtp}
                    autoFocus
                  >
                    <InputOTPGroup className='gap-1.5 sm:gap-2'>
                      {[0, 1, 2, 3, 4, 5].map((index) => (
                        <InputOTPSlot
                          key={index}
                          index={index}
                          className='h-12 w-10 rounded-xl border border-slate-300 bg-white text-lg font-bold text-slate-950 data-[active=true]:border-sabiduria-purple data-[active=true]:ring-sabiduria-purple/25 dark:bg-white sm:h-13 sm:w-12'
                        />
                      ))}
                    </InputOTPGroup>
                  </InputOTP>
                  <p className='text-xs text-slate-500'>El código expira en 5 minutos.</p>
                </div>

                <Button
                  type='submit'
                  disabled={busy || code.length !== 6}
                  className='h-12 w-full bg-sabiduria-purple text-base font-bold text-white hover:bg-sabiduria-purple-soft'
                >
                  {verifyingOtp ? (
                    <Loader2 className='mr-2 h-5 w-5 animate-spin' />
                  ) : (
                    <ShieldCheck className='mr-2 h-5 w-5' />
                  )}
                  {verifyingOtp ? 'Verificando código...' : 'Verificar e ingresar'}
                </Button>

                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  disabled={busy || cooldown > 0}
                  onClick={() => void handleSendOtp(false)}
                  className='w-full'
                >
                  {sendingOtp ? (
                    <Loader2 className='mr-2 h-4 w-4 animate-spin' />
                  ) : (
                    <RefreshCw className='mr-2 h-4 w-4' />
                  )}
                  {cooldown > 0 ? `Reenviar código en ${cooldown}s` : 'Reenviar código'}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value='biometric' className='mt-4 space-y-4'>
              {support && blockedByEnvironment ? (
                <Alert variant='destructive' className='border-red-200 bg-red-50 text-red-900 [&>svg]:text-red-700'>
                  <AlertTriangle className='h-4 w-4' />
                  <AlertTitle>Biometría no disponible en esta dirección</AlertTitle>
                  <AlertDescription className='text-xs leading-5 text-red-800'>
                    {support.isRawIp
                      ? `Estás entrando por la IP (${support.hostname}). Face ID y biometría WebAuthn requieren acceder por localhost o un dominio HTTPS. Usa la pestaña "Código por correo".`
                      : !support.secureContext
                        ? 'El navegador requiere HTTPS (o localhost) para usar Face ID o biometría. Usa la pestaña "Código por correo".'
                        : 'Este navegador no soporta autenticación biométrica WebAuthn. Usa "Código por correo".'}
                  </AlertDescription>
                </Alert>
              ) : biometricEnrolled && !showNewDeviceEnroll ? (
                <div className='space-y-4'>
                  <div className='rounded-xl border border-purple-100 bg-purple-50/60 p-3.5 text-xs leading-5 text-slate-600'>
                    Usa el <strong>Face ID</strong> (iPhone), reconocimiento facial/huella (Android) o Windows Hello vinculado en este dominio.
                  </div>

                  <Button
                    type='button'
                    disabled={busy}
                    onClick={() => void handleBiometricVerify()}
                    className='h-12 w-full bg-sabiduria-purple text-base font-bold text-white hover:bg-sabiduria-purple-soft'
                  >
                    {biometricBusy ? (
                      <Loader2 className='mr-2 h-5 w-5 animate-spin' />
                    ) : (
                      <Fingerprint className='mr-2 h-5 w-5' />
                    )}
                    {biometricBusy ? 'Verificando...' : 'Verificar con Face ID / Biometría'}
                  </Button>

                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    disabled={busy}
                    onClick={() => setShowNewDeviceEnroll(true)}
                    className='w-full text-xs'
                  >
                    <Smartphone className='mr-2 h-4 w-4' />
                    ¿Nuevo teléfono? Vincular este dispositivo
                  </Button>
                </div>
              ) : (
                <div className='space-y-4'>
                  <div className='space-y-2'>
                    <Label htmlFor='biometric-device-name'>Nombre de este dispositivo</Label>
                    <Input
                      id='biometric-device-name'
                      value={deviceName}
                      onChange={(event) => setDeviceName(event.target.value)}
                      maxLength={100}
                      placeholder='Ej: iPhone de Juan / Android'
                      disabled={busy}
                    />
                  </div>

                  <div className='rounded-xl border border-purple-100 bg-purple-50/60 p-3.5 text-xs leading-5 text-slate-600'>
                    Vincula el <strong>Face ID</strong> (iPhone) o biometría de tu equipo para entrar con un solo toque en tus próximos ingresos.
                  </div>

                  <Button
                    type='button'
                    disabled={busy}
                    onClick={() => void handleBiometricEnroll(isMobileDevice() || Boolean(support?.platformAvailable))}
                    className='h-12 w-full bg-sabiduria-purple text-base font-bold text-white hover:bg-sabiduria-purple-soft'
                  >
                    {biometricBusy ? (
                      <Loader2 className='mr-2 h-5 w-5 animate-spin' />
                    ) : (
                      <ScanFace className='mr-2 h-5 w-5' />
                    )}
                    {biometricBusy ? 'Esperando confirmación...' : 'Activar y verificar con Biometría'}
                  </Button>

                  {!isMobileDevice() && (
                    <Button
                      type='button'
                      variant='outline'
                      disabled={busy}
                      onClick={() => void handleBiometricEnroll(false)}
                      className='h-11 w-full text-xs'
                    >
                      <Smartphone className='mr-2 h-4 w-4' />
                      Usar celular (QR) u otro dispositivo
                    </Button>
                  )}

                  {biometricEnrolled && showNewDeviceEnroll && (
                    <Button
                      type='button'
                      variant='ghost'
                      size='sm'
                      disabled={busy}
                      onClick={() => setShowNewDeviceEnroll(false)}
                      className='w-full text-xs text-slate-600'
                    >
                      Volver a verificar con dispositivo ya registrado
                    </Button>
                  )}
                </div>
              )}
            </TabsContent>
          </Tabs>

          <div className='mt-4 border-t border-slate-100 pt-3'>
            <Button
              type='button'
              variant='ghost'
              disabled={busy}
              onClick={() => void handleSignOut()}
              className='w-full text-slate-600 hover:text-slate-900'
            >
              <LogOut className='mr-2 h-4 w-4' />
              Cerrar sesión / usar otra cuenta
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
