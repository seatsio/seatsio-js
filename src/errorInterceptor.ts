import { AxiosHeaders } from 'axios'

export function errorResponseHandler (e: any) {
    return new Promise(function (resolve, reject) {
        const idempotencyKey = idempotencyKeyOf(e)
        if (typeof e.response !== 'undefined') {
            if (typeof e.response.data !== 'undefined' && e.response.data) {
                reject(withIdempotencyKey(e.response.data, idempotencyKey))
            } else if (typeof e.response.statusText !== 'undefined' && e.response.statusText) {
                reject(withIdempotencyKey(`${e.config.method} ${e.config.url} resulted in ${e.response.status} ${e.response.statusText} error`, idempotencyKey)) // eslint-disable-line
            } else {
                reject(withIdempotencyKey(`${e.config.method} ${e.config.url} resulted in ${e.response.status} error`, idempotencyKey)) // eslint-disable-line
            }
        } else {
            reject(withIdempotencyKey(e, idempotencyKey))
        }
    })
}

function idempotencyKeyOf (e: any): string | undefined {
    const headers = e?.config?.headers
    return headers ? AxiosHeaders.from(headers).get('Idempotency-Key') as string | undefined : undefined
}

function withIdempotencyKey (error: any, idempotencyKey: string | undefined) {
    if (!idempotencyKey) {
        return error
    }
    if (typeof error !== 'object' || error === null) {
        error = new Error(String(error))
    }
    error.idempotencyKey = idempotencyKey
    return error
}
