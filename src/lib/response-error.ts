type ApiErrorBody = {
  message?: unknown
  detail?: unknown
  title?: unknown
  error?: unknown
}

/** Reads Spring's error detail while retaining a useful fallback for plain responses. */
export async function responseErrorMessage(
  response: Response,
  fallback: string,
  forbiddenFallback?: string,
): Promise<string> {
  try {
    const body = await response.clone().json() as ApiErrorBody
    for (const value of [body.message, body.detail, body.title, body.error]) {
      if (typeof value === 'string' && value.trim() && !['Forbidden', 'Internal Server Error'].includes(value.trim())) {
        return value.trim()
      }
    }
  } catch {
    // Some endpoints or proxies may return an empty/non-JSON error response.
  }

  if (response.status === 403 && forbiddenFallback) return forbiddenFallback
  return `${fallback} (HTTP ${response.status}).`
}
