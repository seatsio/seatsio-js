import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { type AddressInfo } from 'node:net'
import { TestUtils } from '../testUtils.js'
import { SeatsioClient } from '../../src/SeatsioClient.js'
import { Region } from '../../src/Region.js'
import { getConfig } from '../support/testEnvironment.js'

let proxy: Server

afterEach(() => {
    proxy?.close()
})

test('a lost response is retried automatically and creates one event', async () => {
    const { client, user, chartKey } = await TestUtils.createTestUserClientAndChart({ idempotencyEnabled: true })
    let requests = 0
    proxy = await startProxyDroppingTheResponseOf(2, () => ++requests)
    const clientViaProxy = new SeatsioClient(new Region(proxyUrl()), user.secretKey)

    const first = await clientViaProxy.events.create(chartKey)
    const second = await clientViaProxy.events.create(chartKey)

    expect(requests).toBe(3)
    expect(await allEventIds(client)).toEqual([first.id, second.id].sort())
})

test('retrying a lost response by hand with the same key creates one event', async () => {
    const { client, user, chartKey } = await TestUtils.createTestUserClientAndChart({ idempotencyEnabled: true })
    let requests = 0
    proxy = await startProxyDroppingTheResponseOf(2, () => ++requests)
    const clientViaProxy = new SeatsioClient(new Region(proxyUrl()), user.secretKey).setMaxRetries(0)

    const first = await clientViaProxy.events.create(chartKey)
    const error = await clientViaProxy.events.create(chartKey).catch(e => e)
    expect(error.outcomeIsUnknown).toBe(true)
    const retried = await client.withIdempotencyKey(error.idempotencyKey).events.create(chartKey)

    expect(requests).toBe(2)
    expect(await allEventIds(client)).toEqual([first.id, retried.id].sort())
})

function proxyUrl () {
    return `http://localhost:${(proxy.address() as AddressInfo).port}`
}

async function allEventIds (client: SeatsioClient) {
    const eventIds = []
    for await (const event of client.events.listAll()) {
        eventIds.push(event.id)
    }
    return eventIds.sort()
}

function startProxyDroppingTheResponseOf (requestToDrop: number, countRequest: () => number): Promise<Server> {
    const target = new URL(getConfig().baseUrl)
    const request = target.protocol === 'https:' ? httpsRequest : httpRequest
    const server = createServer((incoming, outgoing) => {
        const requestNumber = countRequest()
        const forwarded = request({
            hostname: target.hostname,
            port: target.port,
            path: incoming.url,
            method: incoming.method,
            headers: { ...incoming.headers, host: target.host }
        }, (response: IncomingMessage) => {
            if (requestNumber === requestToDrop) {
                response.resume()
                response.on('end', () => outgoing.socket?.destroy())
                return
            }
            outgoing.writeHead(response.statusCode!, response.headers)
            response.pipe(outgoing)
        })
        forwarded.on('error', () => outgoing.socket?.destroy())
        incoming.pipe(forwarded)
    })
    return new Promise(resolve => server.listen(0, () => resolve(server)))
}
