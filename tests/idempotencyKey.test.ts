import { vi } from 'vitest'
import { Region } from '../src/Region.js'
import { SeatsioClient } from '../src/SeatsioClient.js'
import { FakeHttp, type FakeReply, json, queue, rateLimited } from './support/fakeHttp.js'
import { getConfig } from './support/testEnvironment.js'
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

test('every client made with a supplied key sends it', async () => {
    const key = crypto.randomUUID()
    const client = httpbinClient()
    expect(sentIdempotencyKey(await client.withIdempotencyKey(key).client.post('/anything', {}))).toEqual(key)
    expect(sentIdempotencyKey(await client.withIdempotencyKey(key).client.post('/anything', {}))).toEqual(key)
})

test('a client made with a supplied key keeps the settings of the client it was made from', async () => {
    const client = httpbinClient().setMaxRetries(2)
    const listener = () => ({ onRequestStarted: () => {}, onRequestEnded: () => {} })
    client.setRequestListener(listener)

    const withKey = client.withIdempotencyKey(crypto.randomUUID())

    expect((withKey.client as any).maxRetries).toBe(2)
    expect(withKey.requestListener).toBe(listener)
    expect(withKey._retryClock).toBe(client._retryClock)
})

test('a client made with a supplied key keeps the timeout and adapter of the client it was made from', async () => {
    const http = new FakeHttp(queue(json(200, '{}')))
    const client = http.client()
    client.client.defaults.timeout = 60000
    const key = crypto.randomUUID()

    const withKey = client.withIdempotencyKey(key)
    await withKey.client.post('/', {})

    expect(withKey.client.defaults.timeout).toBe(60000)
    expect(http.sentHeader(1, 'Idempotency-Key')).toBe(key)
})

test('a client made with a supplied key keeps the other axios defaults of the client it was made from', async () => {
    const http = new FakeHttp(queue(json(200, '{}')))
    const client = http.client()
    class FakeAgent {}
    const agent = new FakeAgent()
    client.client.defaults.httpsAgent = agent
    client.client.defaults.maxRedirects = 0
    client.client.defaults.headers.common['X-Custom'] = 'aCustomValue'

    await client.withIdempotencyKey(crypto.randomUUID()).client.post('/', {})

    expect(http.requests[0].httpsAgent).toBe(agent)
    expect(http.requests[0].maxRedirects).toBe(0)
    expect(http.sentHeader(1, 'X-Custom')).toBe('aCustomValue')
})

test('changing the headers of a client made with a supplied key leaves the client it was made from alone', async () => {
    const client = new FakeHttp(queue()).client()

    const withKey = client.withIdempotencyKey(crypto.randomUUID())
    withKey.client.defaults.headers.common['X-Custom'] = 'aCustomValue'

    expect(client.client.defaults.headers.common['X-Custom']).toBeUndefined()
})

test('a client made with a supplied key sends the workspace key and extra headers of the client it was made from', async () => {
    const client = new SeatsioClient(new Region(getConfig().httpbinUrl), 'someSecretKey', 'aWorkspaceKey', { 'X-Extra-Header': 'anExtraValue' })

    const response = await client.withIdempotencyKey(crypto.randomUUID()).client.post('/anything', {})

    expect(sentHeader(response, 'X-Workspace-Key')).toBe('aWorkspaceKey')
    expect(sentHeader(response, 'X-Extra-Header')).toBe('anExtraValue')
})

test.each([
    ['Idempotency-Key'],
    ['idempotency-key']
])('an extra header %s is rejected', (name: string) => {
    expect(() => new SeatsioClient(new Region(getConfig().httpbinUrl), 'someSecretKey', undefined, { [name]: crypto.randomUUID() }))
        .toThrow('withIdempotencyKey')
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

test('a supplied key may be upper case', async () => {
    const http = new FakeHttp(queue(json(200, '{}')))
    const key = crypto.randomUUID().toUpperCase()

    await http.client().withIdempotencyKey(key).client.post('/', {})

    expect(http.sentHeader(1, 'Idempotency-Key')).toBe(key)
})

test('null extra headers are allowed', () => {
    expect(() => new SeatsioClient(new Region(getConfig().httpbinUrl), 'someSecretKey', undefined, null as any)).not.toThrow()
})

test.each([
    [undefined],
    [null],
    ['not a uuid'],
    ['f81d4fae-7dec-11d0-a765-00a0c91e6bf6'],
    ['00000000-0000-0000-0000-000000000000'],
    ['550e8400-e29b-41d4-c716-446655440000']
])('supplied key %s must be a v4 UUID', (key: any) => {
    expect(() => httpbinClient().withIdempotencyKey(key)).toThrow('is not a v4 UUID')
})

test('failed requests expose their idempotency key', async () => {
    const error = await httpbinClient().client.post('/status/500', {}).catch(e => e)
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
    const http = new FakeHttp(queue(reply))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(error.idempotencyKey).toMatch(UUID_V4)
    expect(error.idempotencyKey).toBe(http.sentHeader(1, 'Idempotency-Key'))
})

test.each(errorResponses)('an error response with %s to a get has no key and keeps its shape', async (_, reply) => {
    const http = new FakeHttp(queue(reply))

    const error = await http.client().client.get('/').catch(e => e)

    expect(error.idempotencyKey).toBeUndefined()
    expect(error instanceof Error).toBe(false)
    expect(error.status).toBeUndefined()
})

test.each(errorResponses)('an error response with %s to a write has the HTTP status', async (_, reply) => {
    const http = new FakeHttp(queue(reply))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(error.status).toBe(reply.status)
})

test('a gateway error page to a write is an Error with the HTTP status', async () => {
    const http = new FakeHttp(queue({ status: 502, statusText: 'Bad Gateway', body: '<html>Bad Gateway</html>', headers: { 'Content-Type': 'text/html' } }))

    const error = await http.client().client.post('/events', {}).catch(e => e)

    expect(error).toBeInstanceOf(Error)
    expect(error.status).toBe(502)
})

const outcomeIsUnknown = (e: any) => (e.isAxiosError && !e.response) || e.status >= 500 || e.errors?.[0]?.code === 'IDEMPOTENCY_KEY_IN_USE'

test.each([
    ['a gateway error page', { status: 502, body: '<html>Bad Gateway</html>', headers: { 'Content-Type': 'text/html' } }],
    ['a server error with a body', json(500, '{"errors": [], "status": 500}')],
    ['a server error without a body', { status: 504 }],
    ['a key still in use', json(409, '{"errors": [{"code": "IDEMPOTENCY_KEY_IN_USE", "message": "A request with this Idempotency-Key is still being processed"}], "status": 409}')]
] as [string, FakeReply][])('the README check counts %s to a write as an unknown outcome', async (_, reply) => {
    const http = new FakeHttp(queue(reply))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(outcomeIsUnknown(error)).toBe(true)
})

test('the README check counts a connection failure of a write as an unknown outcome', async () => {
    const error = await unreachableClient().client.post('/anything', {}).catch(e => e)

    expect(outcomeIsUnknown(error)).toBe(true)
})

test.each([
    ['a validation error', json(400, '{"errors": [{"code": "EVENT_NOT_FOUND", "message": "EVENT_NOT_FOUND"}], "status": 400}')],
    ['a client error without a body', { status: 404 }],
    ['another conflict', json(409, '{"errors": [{"code": "IDEMPOTENCY_KEY_REUSED", "message": "IDEMPOTENCY_KEY_REUSED"}], "status": 409}')]
] as [string, FakeReply][])('the README check counts %s to a write as a known outcome', async (_, reply) => {
    const http = new FakeHttp(queue(reply))

    const error = await http.client().client.post('/', {}).catch(e => e)

    expect(outcomeIsUnknown(error)).toBe(false)
})

test('an error response without a body to a write keeps its message', async () => {
    const http = new FakeHttp(queue({ status: 500 }))

    const error = await http.client().client.post('/events', {}).catch(e => e)

    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('post /events resulted in 500 error')
})

test('an error response without a body but with a status text to a write keeps its message', async () => {
    const http = new FakeHttp(queue({ status: 500, statusText: 'Internal Server Error' }))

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
