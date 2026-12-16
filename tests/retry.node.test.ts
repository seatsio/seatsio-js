import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { type AddressInfo } from 'node:net'
import { Region } from '../src/Region.js'
import { SeatsioClient } from '../src/SeatsioClient.js'
import { FakeClock } from './support/fakeHttp.js'
import { UUID_V4 } from './support/uuid.js'

let server: Server | undefined

afterEach(() => {
    server?.closeAllConnections()
    server?.close()
    server = undefined
})

interface Received {
    url: string
    idempotencyKey: string | undefined
}

async function serve (handle: (request: IncomingMessage, response: ServerResponse, requestNumber: number) => void) {
    const received: Received[] = []
    server = createServer((request, response) => {
        received.push({ url: request.url!, idempotencyKey: request.headers['idempotency-key'] as string | undefined })
        request.resume()
        request.on('end', () => handle(request, response, received.length))
    })
    await new Promise<void>(resolve => server!.listen(0, resolve))
    return received
}

function clientFor (port: number) {
    const client = new SeatsioClient(new Region(`http://localhost:${port}`), 'aSecretKey')
    client._retryClock = new FakeClock()
    return client
}

function port () {
    return (server!.address() as AddressInfo).port
}

function ok (response: ServerResponse) {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end('{"ok": true}')
}

test('a write whose connection is reset is sent once, not resent by the HTTP library or retried', async () => {
    const received = await serve(request => request.socket.destroy())
    const client = clientFor(port()).setMaxRetries(2)

    const error = await client.client.post('/events', {}).catch(e => e)

    expect(received).toHaveLength(1)
    expect(error.code).toBe('ECONNRESET')
    expect(error.outcomeIsUnknown).toBe(true)
})

function cutOffOnce () {
    return serve((request, response, requestNumber) => {
        if (requestNumber === 1) {
            response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': '100' })
            response.write('{"ok"')
            setTimeout(() => request.socket.destroy(), 10)
            return
        }
        ok(response)
    })
}

test('a write whose response body is cut off is not retried and has an unknown outcome', async () => {
    const received = await cutOffOnce()

    const error = await clientFor(port()).client.post('/events', {}).catch(e => e)

    expect(received).toHaveLength(1)
    expect(received[0].idempotencyKey).toMatch(UUID_V4)
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a read whose response body is cut off is retried', async () => {
    const received = await cutOffOnce()

    const response = await clientFor(port()).client.get('/events')

    expect(response.data).toEqual({ ok: true })
    expect(received).toHaveLength(2)
})

function conflictingContentLengthOnce () {
    return serve((request, response, requestNumber) => {
        if (requestNumber === 1) {
            request.socket.end('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\nContent-Length: 3\r\nConnection: close\r\n\r\n{}')
            return
        }
        ok(response)
    })
}

test('a write whose response has conflicting Content-Length headers is not retried and has an unknown outcome', async () => {
    const received = await conflictingContentLengthOnce()

    const error = await clientFor(port()).client.post('/events', {}).catch(e => e)

    expect(received).toHaveLength(1)
    expect(error.code).toBe('HPE_UNEXPECTED_CONTENT_LENGTH')
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a read whose response has conflicting Content-Length headers is retried', async () => {
    const received = await conflictingContentLengthOnce()

    const response = await clientFor(port()).client.get('/events')

    expect(response.data).toEqual({ ok: true })
    expect(received).toHaveLength(2)
})

function answersAfterTheFirstRequest () {
    return serve((_, response, requestNumber) => {
        if (requestNumber > 1) {
            ok(response)
        }
    })
}

test('a write whose response times out is not retried and has an unknown outcome', async () => {
    const received = await answersAfterTheFirstRequest()
    const client = clientFor(port())
    client.client.defaults.timeout = 200

    const error = await client.client.post('/events', {}).catch(e => e)

    expect(received).toHaveLength(1)
    expect(error.code).toBe('ECONNABORTED')
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a read whose response times out is not retried', async () => {
    const received = await answersAfterTheFirstRequest()
    const client = clientFor(port())
    client.client.defaults.timeout = 200

    const error = await client.client.get('/events').catch(e => e)

    expect(received).toHaveLength(1)
    expect(error.code).toBe('ECONNABORTED')
})

test('a write to a closed port is retried and has a known outcome', async () => {
    await serve(() => {})
    const closedPort = port()
    server!.close()
    server = undefined
    const client = clientFor(closedPort)

    const error = await client.client.post('/events', {}).catch(e => e)

    expect(error.code).toBe('ECONNREFUSED')
    expect((client._retryClock as FakeClock).sleeps).toHaveLength(2)
    expect(error.outcomeIsUnknown).toBe(false)
    expect(error.idempotencyKey).toMatch(UUID_V4)
})

function redirectingServer () {
    return serve((request, response) => {
        if (request.url === '/elsewhere') {
            ok(response)
            return
        }
        response.writeHead(307, { Location: '/elsewhere' })
        response.end()
    })
}

test('a redirect on a write is not followed and has an unknown outcome', async () => {
    const received = await redirectingServer()

    const error = await clientFor(port()).client.post('/events', {}).catch(e => e)

    expect(received.map(r => r.url)).toEqual(['/events'])
    expect(error.status).toBe(307)
    expect(error.outcomeIsUnknown).toBe(true)
})

test('a redirect on a read is followed', async () => {
    const received = await redirectingServer()

    const response = await clientFor(port()).client.get('/events')

    expect(response.data).toEqual({ ok: true })
    expect(received.map(r => r.url)).toEqual(['/events', '/elsewhere'])
})
