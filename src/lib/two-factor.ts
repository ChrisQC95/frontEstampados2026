import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
  WebAuthnError,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'

const API_URL = import.meta.env.VITE_API_URL || ''
export const TWO_FACTOR_HEADER = 'X-2FA-Token'
const STORAGE_KEY = 'sabiduria_2fa_token'
export const TWO_FACTOR_REQUIRED_EVENT = 'sabiduria:two-factor-required'

export type TwoFactorStatusResponse = {
  method: string
  verified: boolean
  emailMasked: string
  smtpConfigured: boolean
  cooldownSecondsRemaining: number
  biometricEnrolled: boolean
  biometricCredentialsCount: number
}

export type SendOtpResponse = {
  sent: boolean
  emailMasked: string
  expiresInSeconds: number
  cooldownSeconds: number
  smtpConfigured: boolean
}

let interceptorInstalled = false

export function getStoredTwoFactorToken(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function setStoredTwoFactorToken(token: string) {
  try {
    sessionStorage.setItem(STORAGE_KEY, token)
  } catch {
    // Ignore storage quota / private mode failures gracefully.
  }
}

export function clearStoredTwoFactorToken() {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Ignore storage errors.
  }
}

function isApiRequestUrl(urlText: string): boolean {
  if (urlText.startsWith('/api/')) return true
  if (API_URL && urlText.startsWith(`${API_URL}/api/`)) return true
  try {
    const parsed = new URL(urlText, window.location.origin)
    return parsed.pathname.startsWith('/api/')
  } catch {
    return false
  }
}

export function installTwoFactorFetchInterceptor() {
  if (interceptorInstalled || typeof window === 'undefined') return
  interceptorInstalled = true

  const originalFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlText = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url

    let nextInit = init
    const token = getStoredTwoFactorToken()
    if (token && isApiRequestUrl(urlText)) {
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      )
      if (!headers.has(TWO_FACTOR_HEADER)) {
        headers.set(TWO_FACTOR_HEADER, token)
      }
      nextInit = { ...init, headers }
    }

    const response = await originalFetch(input, nextInit)

    if (response.status === 403 && isApiRequestUrl(urlText)) {
      try {
        const clone = response.clone()
        const body = await clone.json().catch(() => null) as { code?: string } | null
        if (body?.code === 'TWO_FACTOR_REQUIRED') {
          clearStoredTwoFactorToken()
          window.dispatchEvent(new CustomEvent(TWO_FACTOR_REQUIRED_EVENT))
        }
      } catch {
        // Ignore parse failures on non-JSON 403 responses.
      }
    }

    return response
  }
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
}

export function detectDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Dispositivo'
  const ua = navigator.userAgent
  if (/iPhone/i.test(ua)) return 'iPhone (Face ID)'
  if (/iPad/i.test(ua)) return 'iPad (Biometría)'
  if (/Android/i.test(ua)) return 'Android (Biometría)'
  if (/Macintosh|Mac OS/i.test(ua)) return 'Mac (Touch ID)'
  if (/Windows/i.test(ua)) return 'PC Windows (Windows Hello)'
  return 'Dispositivo biométrico'
}

export function isRawIpHostname(hostname: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':')
}

export async function checkWebAuthnSupport() {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : ''
  const secureContext = typeof window !== 'undefined' ? window.isSecureContext : false
  const supported = browserSupportsWebAuthn()
  const platformAvailable = supported ? await platformAuthenticatorIsAvailable().catch(() => false) : false

  return {
    supported,
    secureContext,
    isRawIp: isRawIpHostname(hostname),
    platformAvailable,
    hostname,
  }
}

export function formatWebAuthnError(error: unknown): string {
  if (error instanceof WebAuthnError) {
    if (error.code === 'ERROR_CEREMONY_ABORTED' || error.name === 'NotAllowedError') {
      return 'La verificación biométrica fue cancelada o expiró. Toca el botón para intentarlo nuevamente.'
    }
    if (error.name === 'InvalidStateError') {
      return 'Este dispositivo ya tenía una credencial registrada.'
    }
    if (error.name === 'SecurityError') {
      return 'El navegador bloqueó WebAuthn porque requiere HTTPS con un dominio válido (no dirección IP).'
    }
    if (error.name === 'NotSupportedError') {
      return 'Este dispositivo o navegador no soporta autenticación biométrica WebAuthn.'
    }
    return error.message
  }
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') {
      return 'La verificación biométrica fue cancelada o requiere que toques el botón.'
    }
    if (error.name === 'SecurityError') {
      return 'Se requiere conexión HTTPS con un dominio válido para usar Face ID o biometría.'
    }
  }
  if (error instanceof Error) return error.message
  return 'No se pudo completar la verificación biométrica.'
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json() as { message?: string; error?: string }
    return data.message || data.error || fallback
  } catch {
    return fallback
  }
}

export async function fetchTwoFactorStatus(firebaseToken: string): Promise<TwoFactorStatusResponse> {
  const rpId = typeof window !== 'undefined' ? window.location.hostname : ''
  const headers: Record<string, string> = {
    Authorization: `Bearer ${firebaseToken}`,
  }
  const storedToken = getStoredTwoFactorToken()
  if (storedToken) {
    headers[TWO_FACTOR_HEADER] = storedToken
  }

  const response = await fetch(`${API_URL}/api/auth/2fa/estado?rpId=${encodeURIComponent(rpId)}`, {
    headers,
  })
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'No se pudo consultar el estado de verificación 2FA.'))
  }
  return response.json()
}

export async function sendEmailOtp(firebaseToken: string): Promise<SendOtpResponse> {
  const response = await fetch(`${API_URL}/api/auth/2fa/otp/enviar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${firebaseToken}`,
    },
  })
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'No se pudo enviar el código de verificación.'))
  }
  return response.json()
}

export async function verifyEmailOtp(
  firebaseToken: string,
  code: string,
): Promise<{ verified: boolean; twoFactorToken: string }> {
  const response = await fetch(`${API_URL}/api/auth/2fa/otp/verificar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${firebaseToken}`,
    },
    body: JSON.stringify({ code: code.trim() }),
  })
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'No se pudo validar el código de verificación.'))
  }

  const result = await response.json() as { verified: boolean; twoFactorToken: string }
  if (result.twoFactorToken) {
    setStoredTwoFactorToken(result.twoFactorToken)
  }
  return result
}

export async function registerBiometricCredential(
  firebaseToken: string,
  options: { preferPlatform?: boolean; dispositivoNombre?: string } = {},
): Promise<{ verified: boolean; twoFactorToken: string; dispositivoNombre: string }> {
  const preferPlatform = options.preferPlatform ?? isMobileDevice()
  const optRes = await fetch(`${API_URL}/api/auth/2fa/webauthn/registro/opciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${firebaseToken}`,
    },
    body: JSON.stringify({ preferPlatform }),
  })
  if (!optRes.ok) {
    throw new Error(await parseErrorMessage(optRes, 'No se pudo iniciar el registro biométrico.'))
  }
  const optionsJSON = await optRes.json() as PublicKeyCredentialCreationOptionsJSON

  const credential = await startRegistration({ optionsJSON })

  const verifyRes = await fetch(`${API_URL}/api/auth/2fa/webauthn/registro/verificar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${firebaseToken}`,
    },
    body: JSON.stringify({
      credential,
      dispositivoNombre: options.dispositivoNombre?.trim() || detectDeviceName(),
    }),
  })
  if (!verifyRes.ok) {
    throw new Error(await parseErrorMessage(verifyRes, 'No se pudo confirmar el registro biométrico.'))
  }

  const result = await verifyRes.json() as { verified: boolean; twoFactorToken: string; dispositivoNombre: string }
  if (result.twoFactorToken) {
    setStoredTwoFactorToken(result.twoFactorToken)
  }
  return result
}

export async function verifyBiometricCredential(
  firebaseToken: string,
): Promise<{ verified: boolean; twoFactorToken: string }> {
  const optRes = await fetch(`${API_URL}/api/auth/2fa/webauthn/autenticacion/opciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${firebaseToken}`,
    },
  })
  if (!optRes.ok) {
    throw new Error(await parseErrorMessage(optRes, 'No se pudo iniciar la verificación biométrica.'))
  }
  const optionsJSON = await optRes.json() as PublicKeyCredentialRequestOptionsJSON

  const credential = await startAuthentication({ optionsJSON })

  const verifyRes = await fetch(`${API_URL}/api/auth/2fa/webauthn/autenticacion/verificar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${firebaseToken}`,
    },
    body: JSON.stringify({ credential }),
  })
  if (!verifyRes.ok) {
    throw new Error(await parseErrorMessage(verifyRes, 'La verificación biométrica fue rechazada.'))
  }

  const result = await verifyRes.json() as { verified: boolean; twoFactorToken: string }
  if (result.twoFactorToken) {
    setStoredTwoFactorToken(result.twoFactorToken)
  }
  return result
}
