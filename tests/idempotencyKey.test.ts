import { vi } from 'vitest'
import { Region } from '../src/Region.js'
import { SeatsioClient } from '../src/SeatsioClient.js'
import { FakeHttp, type FakeReply, json, queue, rateLimited } from './support/fakeHttp.js'
import { getConfig, isBrowser } from './support/testEnvironment.js'
import { UUID_V4 } from './support/uuid.js'

function httpbinClient () {
    return new SeatsioClient(new Region(getConfig().httpbinUrl), 'someSecretKey')
}

function unreachableClient () {
    return new SeatsioClient(new Region('http://localhost:1'), 'someSecretKey').setMaxRetries(0)
}

function sentHeader (response: any, name: string) {
    const stringFromHttpbinOrArrayFromHttpbingo = response.data.headers[name]
    return Array.isArray(stringFromHttpbinOrArrayFromHttpbingo) ? stringFromHttpbinOrArrayFromHttpbingo[0] : stringFromHttpbinOrArrayFromHttpbingo
}

function sentIdempotencyKey (response: any) {
    return sentHeader(response, 'Idempotency-Key')
}

test('posts get an idempotency key', async () => {
    const response = await httpbinClient().client.post('/anything', {})
    expect(sentIdempotencyKey(response)).toMatch(UUID_V4)
})

test('deletes get an idempotency key', async () => {
    const response = await httpbinClient().client.delete('/anything')
    expect(sentIdempotencyKey(response)).toMatch(UUID_V4)
})

test('puts get an idempotency key', async () => {
    const response = await httpbinClient().client.put('/anything', {})
    expect(sentIdempotencyKey(response)).toMatch(UUID_V4)
})

test('patches get an idempotency key', async () => {
    const response = await httpbinClient().client.patch('/anything', {})
    expect(sentIdempotencyKey(response)).toMatch(UUID_V4)
})

test('gets do not get an idempotency key', async () => {
    const response = await httpbinClient().client.get('/anything')
    expect(response.data.headers['Idempotency-Key']).toBeUndefined()
})

test('each request gets its own key', async () => {
    const client = httpbinClient()
    const first = await client.client.post('/anything', {})
    const second = await client.client.post('/anything', {})
    expect(sentIdempotencyKey(first)).not.toEqual(sentIdempotencyKey(second))
})

test('a key set on a request is replaced by a key of the client', async () => {
    const http = new FakeHttp(queue(json(200, '{}')))

    await http.client().client.post('/', {}, { headers: { 'Idempotency-Key': 'order-42' } })

    expect(http.sentHeader(1, 'Idempotency-Key')).toMatch(UUID_V4)
})

test('a key turned off on a request is still sent', async () => {
    const http = new FakeHttp(queue(json(200, '{}')))

    await http.client().client.post('/', {}, { headers: { 'Idempotency-Key': false } })

    expect(http.sentHeader(1, 'Idempotency-Key')).toMatch(UUID_V4)
})

test.each([
    ['Idempotency-Key'],
    ['idempotency-key']
])('an extra header %s is rejected', (name: string) => {
    expect(() => new SeatsioClient(new Region(getConfig().httpbinUrl), 'someSecretKey', undefined, { [name]: crypto.randomUUID() }))
        .toThrow('extraHeaders')
})

test('writes get a v4 key when crypto.randomUUID is not available', async () => {
    const getRandomValues = crypto.getRandomValues.bind(crypto)
    vi.stubGlobal('crypto', { getRandomValues })
    try {
        const http = new FakeHttp(queue(json(200, '{}')))

        await http.client().client.post('/', {})

        expect(http.sentHeader(1, 'Idempotency-Key')).toMatch(UUID_V4)
    } finally {
        vi.unstubAllGlobals()
    }
})

test('writes get a v4 key when there is no crypto at all', async () => {
    vi.stubGlobal('crypto', undefined)
    try {
        const http = new FakeHttp(queue(json(200, '{}')))

        await http.client().client.post('/', {})

        expect(http.sentHeader(1, 'Idempotency-Key')).toMatch(UUID_V4)
    } finally {
        vi.unstubAllGlobals()
    }
})

test('null extra headers are allowed', () => {
    expect(() => new SeatsioClient(new Region(getConfig().httpbinUrl), 'someSecretKey', undefined, null as any)).not.toThrow()
})

test('failed requests expose their idempotency key', async () => {
    const error = await httpbinClient().setMaxRetries(0).client.post('/status/500', {}).catch(e => e)
    expect(error.idempotencyKey).toMatch(UUID_V4)
})

test('connection failures expose their idempotency key', async () => {
    const error = await unreachableClient().client.post('/anything', {}).catch(e => e)
    expect(error.idempotencyKey).toMatch(UUID_V4)
    expect(error.isAxiosError).toBe(true)
    expect(error.response).toBeUndefined()
})

test('connection failures of gets have no key', async () => {
    const error = await unreachableClient().client.get('/anything').catch(e => e)
    expect(error.idempotencyKey).toBeUndefined()
})

const errorResponses: [string, FakeReply][] = [
    ['an error code', json(400, '{"errors": [{"code": "EVENT_NOT_FOUND", "message": "EVENT_NOT_FOUND"}]}')],
    ['an empty JSON object', json(500, '{}')],
    ['no errors', json(500, '{"errors": []}')],
    ['a malformed JSON body', json(500, 'malformed')],
    ['an empty text body', { status: 500, headers: { 'Content-Type': 'text/plain' } }],
    ['no content type', { status: 500, body: '{}' }]
]

test.each(errorResponses)('an error response with %s exposes the key of a write', async (_, reply) => {
    const http = new FakeHttp(() => reply)

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(error.idempotencyKey).toMatch(UUID_V4)
    expect(error.idempotencyKey).toBe(http.sentHeader(1, 'Idempotency-Key'))
})

test.each(errorResponses)('an error response with %s to a get has no key and keeps its shape', async (_, reply) => {
    const http = new FakeHttp(() => reply)

    const error = await http.client().client.get('/').catch(e => e)

    expect(error.idempotencyKey).toBeUndefined()
    expect(error instanceof Error).toBe(false)
    expect(error.status).toBeUndefined()
})

test.each(errorResponses)('an error response with %s to a write has the HTTP status', async (_, reply) => {
    const http = new FakeHttp(() => reply)

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(error.status).toBe(reply.status)
})

test('a gateway error page to a write is an Error with the HTTP status', async () => {
    const http = new FakeHttp(() => ({ status: 502, statusText: 'Bad Gateway', body: '<html>Bad Gateway</html>', headers: { 'Content-Type': 'text/html' } }))

    const error = await http.client().client.post('/events', {}).catch(e => e)

    expect(error).toBeInstanceOf(Error)
    expect(error.status).toBe(502)
})

test.each([
    ['a gateway error page', { status: 502, body: '<html>Bad Gateway</html>', headers: { 'Content-Type': 'text/html' } }],
    ['a server error with a body', json(500, '{"errors": [], "status": 500}')],
    ['a server error without a body', { status: 504 }],
    ['a key still in use', json(409, '{"errors": [{"code": "IDEMPOTENCY_KEY_IN_USE", "message": "A request with this Idempotency-Key is still being processed"}], "status": 409}')]
] as [string, FakeReply][])('%s to a write has an unknown outcome', async (_, reply) => {
    const http = new FakeHttp(() => reply)

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(error.outcomeIsUnknown).toBe(true)
})

test('a refused connection of a write has a known outcome, except in a browser, which does not say why a request failed', async () => {
    const error = await unreachableClient().client.post('/anything', {}).catch(e => e)

    expect(error.outcomeIsUnknown).toBe(isBrowser)
})

test.each([
    ['a validation error', json(400, '{"errors": [{"code": "EVENT_NOT_FOUND", "message": "EVENT_NOT_FOUND"}], "status": 400}')],
    ['a client error without a body', { status: 404 }],
    ['another conflict', json(409, '{"errors": [{"code": "IDEMPOTENCY_KEY_REUSED", "message": "IDEMPOTENCY_KEY_REUSED"}], "status": 409}')]
] as [string, FakeReply][])('%s to a write has a known outcome', async (_, reply) => {
    const http = new FakeHttp(() => reply)

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(error.outcomeIsUnknown).toBe(false)
})

test('an error response without a body to a write keeps its message', async () => {
    const http = new FakeHttp(() => ({ status: 500 }))

    const error = await http.client().client.post('/events', {}).catch(e => e)

    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('post /events resulted in 500 error')
})

test('an error response without a body but with a status text to a write keeps its message', async () => {
    const http = new FakeHttp(() => ({ status: 500, statusText: 'Internal Server Error' }))

    const error = await http.client().client.post('/events', {}).catch(e => e)

    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('post /events resulted in 500 Internal Server Error error')
    expect(error.idempotencyKey).toBe(http.sentHeader(1, 'Idempotency-Key'))
})

test('retries after a 429 send the same key', async () => {
    const http = new FakeHttp(queue(rateLimited(), rateLimited(), json(200, '{}')))

    await http.client().client.post('/', {})

    const keys = [1, 2, 3].map(i => http.sentHeader(i, 'Idempotency-Key'))
    expect(keys[0]).toMatch(UUID_V4)
    expect(new Set(keys).size).toBe(1)
})

test('a 429 that runs out of retries exposes the key', async () => {
    const http = new FakeHttp(() => rateLimited())

    const error = await http.client().setMaxRetries(1).client.post('/', {}).catch(e => e)

    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
    expect(error.idempotencyKey).toBe(http.sentHeader(1, 'Idempotency-Key'))
})
