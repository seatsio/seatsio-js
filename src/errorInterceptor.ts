import { AxiosHeaders } from 'axios'
import { IDEMPOTENCY_KEY_HEADER } from './utilities/idempotencyKeyHeader.js'
import { errorStatus } from './utilities/attempts.js'

export function errorResponseHandler (e: any) {
    const idempotencyKey = idempotencyKeyOf(e)
    if (!idempotencyKey) {
        return Promise.reject(rejectionOf(e))
    }
    const rejection = asObject(rejectionOf(e))
    rejection.idempotencyKey = idempotencyKey
    rejection.outcomeIsUnknown = e.config.__outcomeIsUnknown === true
    const status = errorStatus(e)
    if (status !== undefined) {
        rejection.status = status
    }
    return Promise.reject(rejection)
}

function rejectionOf (e: any) {
    if (typeof e.response === 'undefined' || errorStatus(e) === undefined) {
        // No response, or one whose body was lost
        return e
    }
    if (typeof e.response.data !== 'undefined' && e.response.data) {
        return e.response.data
    }
    if (typeof e.response.statusText !== 'undefined' && e.response.statusText) {
        return `${e.config.method} ${e.config.url} resulted in ${e.response.status} ${e.response.statusText} error`
    }
    return `${e.config.method} ${e.config.url} resulted in ${e.response.status} error`
}

function idempotencyKeyOf (e: any): string | undefined {
    const headers = e?.config?.headers
    return headers ? AxiosHeaders.from(headers).get(IDEMPOTENCY_KEY_HEADER) as string | undefined : undefined
}

function asObject (rejection: any) {
    return typeof rejection === 'object' && rejection !== null ? rejection : new Error(String(rejection))
}
