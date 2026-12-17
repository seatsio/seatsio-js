import axios, { AxiosError, AxiosHeaders } from 'axios'
import { clientError, clientTimeout, connectionFailure, executedServerError, FakeHttp, type FakeReply, json, keyInUse, keyStatus, queue, rateLimited, refused, reset, serverError } from './support/fakeHttp.js'
import { UUID_V4 } from './support/uuid.js'

const FIVE_MINUTES = 5 * 60 * 1000

function sentKeys (http: FakeHttp) {
    return http.requests.map((_, i) => http.sentHeader(i + 1, 'Idempotency-Key'))
}

function expectOneKeyForEveryAttempt (http: FakeHttp) {
    const keys = sentKeys(http)
    expect(keys[0]).toMatch(UUID_V4)
    expect(new Set(keys).size).toBe(1)
}

const timeouts: [string, FakeReply][] = [
    ['a timeout', clientTimeout('ECONNABORTED')],
    ['a clarified timeout', clientTimeout('ETIMEDOUT')]
]

const lostResponsesOtherThanTimeouts: [string, FakeReply][] = [
    ['a connection reset', reset()],
    ['a socket timeout', connectionFailure('ETIMEDOUT')],
    ['a broken pipe', connectionFailure('EPIPE')],
    ['a browser network error', connectionFailure('ERR_NETWORK')],
    ['a TLS error after the handshake', connectionFailure('ERR_SSL_DECRYPTION_FAILED_OR_BAD_RECORD_MAC')]
]

const lostResponses = [...timeouts, ...lostResponsesOtherThanTimeouts]

const neverSent: [string, FakeReply][] = [
    ['a refused connection', refused()],
    ['an unknown host', connectionFailure('ENOTFOUND')],
    ['a failed DNS lookup', connectionFailure('EAI_AGAIN')],
    ['an unreachable host', connectionFailure('EHOSTUNREACH')],
    ['an unreachable network', connectionFailure('ENETUNREACH')],
    ['an invalid certificate', connectionFailure('ERR_TLS_CERT_ALTNAME_INVALID')],
    ['a TLS handshake timeout', connectionFailure('ERR_TLS_HANDSHAKE_TIMEOUT')],
    ['an expired certificate', connectionFailure('CERT_HAS_EXPIRED')],
    ['a certificate that is not valid yet', connectionFailure('CERT_NOT_YET_VALID')],
    ['a self-signed certificate', connectionFailure('DEPTH_ZERO_SELF_SIGNED_CERT')],
    ['a self-signed certificate in the chain', connectionFailure('SELF_SIGNED_CERT_IN_CHAIN')],
    ['a certificate whose issuer is unknown', connectionFailure('UNABLE_TO_GET_ISSUER_CERT_LOCALLY')],
    ['a certificate that cannot be verified', connectionFailure('UNABLE_TO_VERIFY_LEAF_SIGNATURE')],
    ['a local address that is not available', connectionFailure('EADDRNOTAVAIL')]
]

test('a server error that executed a write under its key is retried with the same key', async () => {
    const http = new FakeHttp(queue(executedServerError(), executedServerError(), json(200, '{}')))

    await http.client().client.post('/', {})

    expect(http.requests).toHaveLength(3)
    expectOneKeyForEveryAttempt(http)
})

test('a retried write is still sent as JSON', async () => {
    const http = new FakeHttp(queue(executedServerError(), json(200, '{}')))

    await http.client().client.post('/', { a: 1 })

    expect(http.requests.map(r => r.data)).toEqual(['{"a":1}', '{"a":1}'])
    expect(http.sentHeader(1, 'Content-Type')).toMatch(/^application\/json/)
    expect(http.sentHeader(2, 'Content-Type')).toBe(http.sentHeader(1, 'Content-Type'))
})

test('a retry sends the same body when the caller transforms the request', async () => {
    const http = new FakeHttp(queue(executedServerError(), json(200, '{}')))
    const transformRequest = (data: any) => JSON.stringify(data)

    await http.client().client.post('/', { a: 1 }, { transformRequest })

    expect(http.requests.map(r => r.data)).toEqual(['{"a":1}', '{"a":1}'])
})

test('a retry sends the body of the first attempt when the transform changes it each time', async () => {
    const http = new FakeHttp(queue(executedServerError(), json(200, '{}')))
    let calls = 0
    const transformRequest = (data: any) => JSON.stringify({ ...data, nonce: calls++ })

    await http.client().client.post('/', { a: 1 }, { transformRequest })

    expect(http.requests.map(r => r.data)).toEqual(['{"a":1,"nonce":0}', '{"a":1,"nonce":0}'])
})

test('a retry sends the body of the first attempt when the caller changes the data during the wait', async () => {
    const http = new FakeHttp(queue(executedServerError(), json(200, '{}')))
    const data = { a: 1 }
    http.clock.beforeSleep = () => { data.a = 2 }

    await http.client().client.post('/', data)

    expect(http.requests.map(r => r.data)).toEqual(['{"a":1}', '{"a":1}'])
})

test('a write that keeps getting server errors that executed it under its key has an unknown outcome', async () => {
    const http = new FakeHttp(() => executedServerError())

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(3)
    expect(error.status).toBe(500)
    expect(error.outcomeIsUnknown).toBe(true)
    expect(error.idempotencyKey).toBe(http.sentHeader(1, 'Idempotency-Key'))
})

test.each([
    ['a server error without Idempotency-Key-Status', serverError()],
    ['a bad gateway', json(502, '<html>Bad Gateway</html>', { 'Content-Type': 'text/html' })],
    ['a service unavailable from a load balancer', json(503, '<html>Service Unavailable</html>', { 'Content-Type': 'text/html' })],
    ['a gateway timeout', json(504, '<html>Gateway Timeout</html>', { 'Content-Type': 'text/html' })],
    ['a server error marked replayed', keyStatus(serverError(), 'replayed')]
] as [string, FakeReply][])('%s on a write is not retried and has an unknown outcome', async (_, reply) => {
    const http = new FakeHttp(() => reply)

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(http.clock.sleeps).toEqual([])
    expect(error.status).toBe(reply.status)
    expect(error.outcomeIsUnknown).toBe(true)
    expect(error.idempotencyKey).toBe(http.sentHeader(1, 'Idempotency-Key'))
})

test('a server error on a read is retried', async () => {
    const http = new FakeHttp(queue(serverError(), json(200, '{}')))

    await http.client().client.get('/')

    expect(http.requests).toHaveLength(2)
})

test('a write whose successful response fails strict JSON parsing is not retried and has an unknown outcome', async () => {
    const http = new FakeHttp(() => json(200, 'not json'))
    const client = http.client()
    client.client.defaults.transitional = { ...client.client.defaults.transitional, silentJSONParsing: false }

    const error = await client.client.post('/', {}, { responseType: 'json' }).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(error.code).toBe('ERR_BAD_RESPONSE')
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a read never has an unknown outcome', async () => {
    const http = new FakeHttp(() => serverError())

    const error = await http.client().client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(3)
    expect(error.outcomeIsUnknown).toBeUndefined()
    expect(error.idempotencyKey).toBeUndefined()
})

test('waits before retrying a server error with the same backoff as a 429', async () => {
    const http = new FakeHttp(() => executedServerError())

    await http.client().client.post('/', {}).catch(e => e)

    expect(http.clock.sleeps).toHaveLength(2)
    let backoff = 400
    for (const sleep of http.clock.sleeps) {
        expect(sleep).toBeGreaterThanOrEqual(backoff / 2)
        expect(sleep).toBeLessThanOrEqual(backoff)
        backoff *= 2
    }
})

test('a server error with Retry-After waits at least that long', async () => {
    const http = new FakeHttp(queue(json(503, '{}', { 'Retry-After': '7', 'Idempotency-Key-Status': 'executed' }), json(200, '{}')))

    await http.client().client.post('/', {})

    expect(http.clock.sleeps).toEqual([7000])
})

test.each([
    ['a server error', json(503, '{}', { 'Retry-After': '3600', 'Idempotency-Key-Status': 'executed' })],
    ['a key in use', keyInUse({ 'Retry-After': '3600' })]
] as [string, FakeReply][])('%s with a Retry-After over thirty seconds is not retried and has an unknown outcome', async (_, reply) => {
    const http = new FakeHttp(() => reply)

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(http.clock.sleeps).toEqual([])
    expect(error.status).toBe(reply.status)
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a key in use with Retry-After waits at least that long', async () => {
    const http = new FakeHttp(queue(keyInUse({ 'Retry-After': '7' }), json(200, '{}')))

    await http.client().client.post('/', {})

    expect(http.clock.sleeps).toEqual([7000])
})

test('a key in use is retried with the same key', async () => {
    const http = new FakeHttp(queue(keyInUse(), json(200, '{}')))

    await http.client().client.post('/', {})

    expect(http.requests).toHaveLength(2)
    expectOneKeyForEveryAttempt(http)
})

test('a write whose key stays in use has an unknown outcome', async () => {
    const http = new FakeHttp(() => keyInUse())

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(6)
    expect(error.errors[0].code).toBe('IDEMPOTENCY_KEY_IN_USE')
    expect(error.outcomeIsUnknown).toBe(true)
})

test('another conflict is not retried and its outcome is known', async () => {
    const http = new FakeHttp(() => json(409, '{"errors": [{"code": "IDEMPOTENCY_KEY_REUSED", "message": "IDEMPOTENCY_KEY_REUSED"}]}'))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(error.outcomeIsUnknown).toBe(false)
})

test('a client error is not retried and its outcome is known', async () => {
    const http = new FakeHttp(() => clientError())

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(error.errors[0].code).toBe('EVENT_NOT_FOUND')
    expect(error.outcomeIsUnknown).toBe(false)
})

test('a rate-limited write has a known outcome', async () => {
    const http = new FakeHttp(() => rateLimited())

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(6)
    expect(error.outcomeIsUnknown).toBe(false)
})

test('a write is sent without following redirects', async () => {
    const http = new FakeHttp(queue(json(200, '{}')))

    await http.client().client.post('/', {})

    expect(http.requests[0].maxRedirects).toBe(0)
})

test('a read follows redirects', async () => {
    const http = new FakeHttp(queue(json(200, '{}')))

    await http.client().client.get('/')

    expect(http.requests[0].maxRedirects).not.toBe(0)
})

test('a redirect on a write is not retried and has an unknown outcome', async () => {
    const http = new FakeHttp(() => ({ status: 307, headers: { Location: '/elsewhere' } }))

    const error = await http.client().client.post('/events', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(error.status).toBe(307)
    expect(error.outcomeIsUnknown).toBe(true)
})

test.each(neverSent)('a write that fails with %s is retried and has a known outcome', async (_, failure) => {
    const http = new FakeHttp(() => failure)

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(3)
    expectOneKeyForEveryAttempt(http)
    expect(error.code).toBe(failure.failure)
    expect(error.outcomeIsUnknown).toBe(false)
    expect(error.idempotencyKey).toBe(http.sentHeader(1, 'Idempotency-Key'))
})

test('a read that is never sent is retried', async () => {
    const http = new FakeHttp(queue(refused(), json(200, '{}')))

    await http.client().client.get('/')

    expect(http.requests).toHaveLength(2)
})

test.each(lostResponsesOtherThanTimeouts)('a read that fails with %s is retried', async (_, failure) => {
    const http = new FakeHttp(queue(failure, json(200, '{}')))

    await http.client().client.get('/')

    expect(http.requests).toHaveLength(2)
    expect(http.clock.sleeps).toHaveLength(1)
})

test.each(lostResponsesOtherThanTimeouts)('a read that keeps failing with %s is retried twice', async (_, failure) => {
    const http = new FakeHttp(() => failure)

    const error = await http.client().client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(3)
    expect(error.code).toBe(failure.failure)
})

test('a read that is never sent is retried twice', async () => {
    const http = new FakeHttp(() => refused())

    await http.client().client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(3)
})

test('rate limiting between server errors does not use up the retries for server errors', async () => {
    const http = new FakeHttp(queue(serverError(), rateLimited(), keyInUse(), serverError(), serverError()))

    await http.client().client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(5)
})

test('server errors between rate limiting count towards maxRetries', async () => {
    const http = new FakeHttp(queue(serverError(), serverError(), rateLimited(), rateLimited(), rateLimited(), rateLimited()))

    const error = await http.client().client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(6)
    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
})

test('a maxRetries below two also limits the retries for server errors', async () => {
    const http = new FakeHttp(() => serverError())

    await http.client().setMaxRetries(1).client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(2)
})

test('a maxRetries above five does not raise the retries for server errors', async () => {
    const http = new FakeHttp(() => serverError())

    await http.client().setMaxRetries(10).client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(3)
})

test.each(timeouts)('a read that fails with %s is not retried', async (_, failure) => {
    const http = new FakeHttp(queue(failure, json(200, '{}')))

    const error = await http.client().client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(http.clock.sleeps).toEqual([])
    expect(error.code).toBe(failure.failure)
})

test.each(lostResponses)('a write that fails with %s is not retried and has an unknown outcome', async (_, failure) => {
    const http = new FakeHttp(() => failure)

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(http.clock.sleeps).toEqual([])
    expect(error.isAxiosError).toBe(true)
    expect(error.code).toBe(failure.failure)
    expect(error.outcomeIsUnknown).toBe(true)
    expect(error.idempotencyKey).toBe(http.sentHeader(1, 'Idempotency-Key'))
})

function cutOffResponses (http: FakeHttp) {
    const client = http.client()
    client.client.defaults.adapter = config => {
        http.requests.push(config)
        const response = { data: undefined, status: 200, statusText: 'OK', headers: new AxiosHeaders(), config, request: {} }
        return Promise.reject(new AxiosError('stream has been aborted', AxiosError.ERR_BAD_RESPONSE, config, {}, response))
    }
    return client
}

test('a successful response to a write whose body was cut off is not retried and has an unknown outcome', async () => {
    const http = new FakeHttp(() => json(200, '{}'))

    const error = await cutOffResponses(http).client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(error.isAxiosError).toBe(true)
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a successful response to a read whose body was cut off is retried', async () => {
    const http = new FakeHttp(() => json(200, '{}'))

    await cutOffResponses(http).client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(3)
})

test('a server error followed by a refused connection keeps the outcome unknown', async () => {
    const http = new FakeHttp(queue(executedServerError(), refused()))

    const error = await http.client().setMaxRetries(1).client.post('/', {}).catch(e => e)

    expect(error.code).toBe('ECONNREFUSED')
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a server error followed by rate limiting keeps the outcome unknown', async () => {
    const http = new FakeHttp(queue(executedServerError(), rateLimited()))

    const error = await http.client().setMaxRetries(1).client.post('/', {}).catch(e => e)

    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a server error followed by a Retry-After over thirty seconds keeps the outcome unknown', async () => {
    const http = new FakeHttp(queue(executedServerError(), rateLimited({ 'Retry-After': '3600' })))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(2)
    expect(error.outcomeIsUnknown).toBe(true)
})

test.each([
    ['executed', keyStatus(clientError(), 'executed')],
    ['reused', keyStatus(json(422, '{"errors": [{"code": "IDEMPOTENCY_KEY_REUSED", "message": "IDEMPOTENCY_KEY_REUSED"}]}'), 'reused')]
] as [string, FakeReply][])('a server error followed by a client error marked %s has a known outcome', async (_, reply) => {
    const http = new FakeHttp(queue(executedServerError(), reply))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(2)
    expect(error.outcomeIsUnknown).toBe(false)
})

test.each([[400], [404]])('a server error followed by a %i without Idempotency-Key-Status keeps the outcome unknown', async (status) => {
    const http = new FakeHttp(queue(executedServerError(), { status }))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(2)
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a server error followed by a success resolves', async () => {
    const http = new FakeHttp(queue(executedServerError(), json(200, '{"id": 1}')))

    const response = await http.client().client.post('/', {})

    expect(response.data).toEqual({ id: 1 })
})

test('no retry starts more than five minutes after the call started', async () => {
    const http = new FakeHttp((_, requestNumber) => {
        http.clock.time += requestNumber === 1 ? FIVE_MINUTES - 1000 : 0
        return executedServerError()
    })

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.clock.time).toBeLessThanOrEqual(FIVE_MINUTES)
    expect(error.status).toBe(500)
    expect(error.outcomeIsUnknown).toBe(true)
    expect(http.requests.length).toBeLessThan(6)
    expect(http.requests.length).toBeGreaterThan(1)
})

test('a retry whose wait overran the five-minute deadline is not sent', async () => {
    const http = new FakeHttp(() => executedServerError())
    http.clock.beforeSleep = () => { http.clock.time += FIVE_MINUTES }

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(error.status).toBe(500)
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a call that took more than five minutes is not retried', async () => {
    const http = new FakeHttp(() => {
        http.clock.time += FIVE_MINUTES
        return executedServerError()
    })

    await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(http.clock.sleeps).toEqual([])
})

test.each([
    ['a server error', executedServerError()],
    ['a key in use', keyInUse()],
    ['a refused connection', refused()],
    ['a 429', rateLimited()]
] as [string, FakeReply][])('maxRetries 0 turns off retrying %s', async (_, reply) => {
    const http = new FakeHttp(() => reply)

    await http.client().setMaxRetries(0).client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(http.clock.sleeps).toEqual([])
})

test('maxRetries 0 turns off retrying a lost response on a read', async () => {
    const http = new FakeHttp(() => reset())

    await http.client().setMaxRetries(0).client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(http.clock.sleeps).toEqual([])
})

test.each([['get'], ['post']])('a %s that the caller cancels is not retried', async (method) => {
    const controller = new AbortController()
    const http = new FakeHttp(() => json(200, '{}'))
    const client = http.client()
    client.client.defaults.adapter = config => {
        http.requests.push(config)
        controller.abort()
        return Promise.reject(new axios.CanceledError(undefined, config, {}))
    }

    const error = await client.client.request({ method, url: '/', data: {}, signal: controller.signal }).catch(e => e)

    expect(axios.isCancel(error)).toBe(true)
    expect(http.requests).toHaveLength(1)
})

test.each(['get', 'post'].flatMap(method => [
    'ERR_BAD_OPTION', 'ERR_BAD_OPTION_VALUE', 'ERR_BAD_REQUEST', 'ERR_INVALID_URL', 'ERR_NOT_SUPPORT',
    'ERR_DEPRECATED', 'ERR_FR_TOO_MANY_REDIRECTS', 'ERR_FORM_DATA_DEPTH_EXCEEDED'
].map(code => [method, code])))('a %s that fails with %s is not retried', async (method, code) => {
    const http = new FakeHttp(() => connectionFailure(code))

    await http.client().client.request({ method, url: '/', data: {} }).catch(e => e)

    expect(http.requests).toHaveLength(1)
})

test('a request that fails before it is sent is not retried and has a known outcome', async () => {
    const http = new FakeHttp(() => json(200, '{}'))
    const client = http.client()
    client.client.defaults.adapter = config => {
        http.requests.push(config)
        return Promise.reject(new AxiosError('Unsupported protocol ftp:', AxiosError.ERR_BAD_REQUEST, config))
    }

    const error = await client.client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(error.outcomeIsUnknown).toBe(false)
})

test.each([['ignored'], [' Ignored ']])('a server error that answered Idempotency-Key-Status %j is not retried and has an unknown outcome', async (status) => {
    const http = new FakeHttp(() => keyStatus(serverError(), status))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(http.clock.sleeps).toEqual([])
    expect(error.status).toBe(500)
    expect(error.outcomeIsUnknown).toBe(true)
})

test.each([['executed'], [' Executed ']])('a server error that answered Idempotency-Key-Status %j is retried', async (status) => {
    const http = new FakeHttp(queue(keyStatus(serverError(), status), json(200, '{}')))

    await http.client().client.post('/', {})

    expect(http.requests).toHaveLength(2)
})

test('a rate-limited write that ignored the key is retried', async () => {
    const http = new FakeHttp(queue(keyStatus(rateLimited(), 'ignored'), json(200, '{}')))

    await http.client().client.post('/', {})

    expect(http.requests).toHaveLength(2)
})

test.each([
    ['a 429', keyStatus(rateLimited(), 'ignored')],
    ['a key in use', keyStatus(keyInUse(), ' Ignored ')]
])('a write with an unknown outcome is not retried once %s says the key was ignored', async (_, reply) => {
    const http = new FakeHttp(queue(executedServerError(), reply, json(200, '{}')))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(2)
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a server error followed by a client error that ignored the key keeps the outcome unknown', async () => {
    const http = new FakeHttp(queue(executedServerError(), keyStatus(clientError(), 'ignored')))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(2)
    expect(error.errors[0].code).toBe('EVENT_NOT_FOUND')
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a client error that ignored the key on the first attempt has a known outcome', async () => {
    const http = new FakeHttp(() => keyStatus(clientError(), 'ignored'))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(1)
    expect(error.outcomeIsUnknown).toBe(false)
})

test.each([[401], [403], [407]])('a server error followed by a %i keeps the outcome unknown', async (status) => {
    const http = new FakeHttp(queue(executedServerError(), { status }))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(http.requests).toHaveLength(2)
    expect(error.status).toBe(status)
    expect(error.outcomeIsUnknown).toBe(true)
})

test.each([[401], [403], [407]])('a %i on the first attempt has a known outcome', async (status) => {
    const http = new FakeHttp(() => ({ status }))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(error.outcomeIsUnknown).toBe(false)
})
