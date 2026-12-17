import { AxiosHeaders } from 'axios'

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
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'ERR_TLS_CERT_ALTNAME_INVALID',
    'ERR_TLS_HANDSHAKE_TIMEOUT'
])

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

const NOT_THE_OUTCOME_STATUSES = new Set([401, 403, 407])

const CLIENT_TIMEOUT_MESSAGE = /^timeout of \d+ms exceeded/

export function errorStatus (error: any): number | undefined {
    const status = error.response?.status
    return typeof status === 'number' && (status < 200 || status >= 300) ? status : undefined
}

export function neverSent (error: any): boolean {
    const code = String(error.code ?? '')
    return (!error.request && !error.response) || NEVER_SENT_CODES.has(code)
}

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

export function outcomeIsUnknownAfter (error: any, outcomeWasUnknown: boolean): boolean {
    const status = errorStatus(error)
    if (status === undefined) {
        return outcomeWasUnknown || !neverSent(error)
    }
    if (status === 429 || NOT_THE_OUTCOME_STATUSES.has(status)) {
        return outcomeWasUnknown
    }
    const unknown = status >= 500 || status < 400 || isIdempotencyKeyInUse(error.response)
    return unknown || (outcomeWasUnknown && !keyWasHandled(error.response))
}

const SAFE_METHODS = new Set(['get', 'head', 'options', 'trace'])

export function isWrite (method: string | undefined): boolean {
    return !SAFE_METHODS.has(String(method ?? '').toLowerCase())
}

export function isRetryable (error: any): boolean {
    const status = errorStatus(error)
    const write = isWrite(error.config?.method)
    if (status === undefined) {
        return isRetryableFailure(error) && (write ? neverSent(error) : !clientTimerFired(error))
    }
    if (serverAskedToRetryLater(error)) {
        return true
    }
    if (status < 500) {
        return false
    }
    return !write || keyWasHonoured(error.response)
}

export function serverAskedToRetryLater (error: any): boolean {
    return errorStatus(error) === 429 || isIdempotencyKeyInUse(error.response)
}

function clientTimerFired (error: any): boolean {
    return error.code === 'ECONNABORTED' || (error.code === 'ETIMEDOUT' && CLIENT_TIMEOUT_MESSAGE.test(String(error.message)))
}

export function couldRunAWriteThatMayHaveRunAgain (error: any): boolean {
    return isWrite(error.config?.method) && error.config.__outcomeIsUnknown === true && keyWasIgnored(error.response)
}

function keyWasIgnored (response: any): boolean {
    return keyStatusOf(response) === 'ignored'
}

function keyWasHonoured (response: any): boolean {
    return keyStatusOf(response) === 'executed'
}

function keyWasHandled (response: any): boolean {
    const status = keyStatusOf(response)
    return status !== undefined && status !== '' && !keyWasIgnored(response)
}

function keyStatusOf (response: any): string | undefined {
    const status = AxiosHeaders.from(response?.headers ?? {}).get('Idempotency-Key-Status')
    return typeof status === 'string' ? status.trim().toLowerCase() : undefined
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
