import { AxiosHeaders } from 'axios'

// Failures where the request can't have reached the server: no connection, no address, or no TLS session
const NEVER_SENT_CODES = new Set([
    'ECONNREFUSED',
    'ENOTFOUND',
    'EAI_AGAIN',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EADDRNOTAVAIL',
    'CERT_HAS_EXPIRED',
    'CERT_NOT_YET_VALID',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE'
])

// Failures that come from the request itself or from the caller, and that a retry can't fix
const NOT_RETRYABLE_CODES = new Set([
    'ERR_CANCELED',
    'ERR_BAD_OPTION',
    'ERR_BAD_OPTION_VALUE',
    'ERR_BAD_REQUEST',
    'ERR_INVALID_URL',
    'ERR_NOT_SUPPORT',
    'ERR_DEPRECATED',
    'ERR_FR_TOO_MANY_REDIRECTS',
    'ERR_FORM_DATA_DEPTH_EXCEEDED'
])

/**
 * The HTTP status of an error response, or undefined when the attempt got no complete response. A 2xx that axios
 * rejects (because the body was cut off) is a lost response, not a status.
 */
export function errorStatus (error: any): number | undefined {
    const status = error.response?.status
    return typeof status === 'number' && (status < 200 || status >= 300) ? status : undefined
}

/**
 * The request can't have reached the server. A failure without a request (an error thrown before it was sent) counts
 * too.
 */
export function neverSent (error: any): boolean {
    const code = String(error.code ?? '')
    return !error.request || NEVER_SENT_CODES.has(code) || code.startsWith('ERR_TLS_') || code.startsWith('ERR_SSL_')
}

/**
 * An attempt without a complete response that is worth retrying: it was never sent, or its response was lost.
 */
export function isRetryableFailure (error: any): boolean {
    return error.isAxiosError === true && !!error.request && !NOT_RETRYABLE_CODES.has(error.code)
}

export function isIdempotencyKeyInUse (response: any): boolean {
    if (response?.status !== 409) {
        return false
    }
    const data = typeof response.data === 'string' ? parseOrUndefined(response.data) : response.data
    return Array.isArray(data?.errors) && data.errors.some((e: any) => e?.code === 'IDEMPOTENCY_KEY_IN_USE')
}

/**
 * Whether a write may or may not have run after this attempt. A 429 or an attempt that was never sent says nothing
 * about earlier attempts. Any other answer to the same key is the outcome of the write: unknown for a 5xx, a redirect
 * or a key in use, known for the rest. An answer that ignored the key is not a replay, so it says nothing about earlier
 * attempts either, which may have run as well.
 */
export function outcomeIsUnknownAfter (error: any, outcomeWasUnknown: boolean): boolean {
    const status = errorStatus(error)
    if (status === undefined) {
        return outcomeWasUnknown || !neverSent(error)
    }
    if (status === 429) {
        return outcomeWasUnknown
    }
    const unknown = status >= 500 || status < 400 || isIdempotencyKeyInUse(error.response)
    return unknown || (outcomeWasUnknown && keyWasIgnored(error.response))
}

/**
 * A 5xx that ignored the key is not retried: the write may have run, and a retry would run it again.
 */
export function isRetryable (error: any): boolean {
    const status = errorStatus(error)
    if (status === undefined) {
        return isRetryableFailure(error)
    }
    return status === 429 || (status >= 500 && !keyWasIgnored(error.response)) || isIdempotencyKeyInUse(error.response)
}

function keyWasIgnored (response: any): boolean {
    const status = AxiosHeaders.from(response?.headers ?? {}).get('Idempotency-Key-Status')
    return typeof status === 'string' && status.trim().toLowerCase() === 'ignored'
}

export function retryAfterMs (response: any) {
    const value = AxiosHeaders.from(response?.headers ?? {}).get('Retry-After')
    if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) {
        return 0
    }
    return Number(value.trim()) * 1000
}

function parseOrUndefined (text: string) {
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}
