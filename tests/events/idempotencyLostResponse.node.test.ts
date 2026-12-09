import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'
import { TestUtils } from '../testUtils.js'
import { SeatsioClient } from '../../src/SeatsioClient.js'
import { Region } from '../../src/Region.js'
import { getConfig } from '../support/testEnvironment.js'

let proxy: Server

afterEach(() => {
    proxy?.close()
})

test('retrying a lost response by hand with the same key creates one event', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient({ idempotencyEnabled: true })
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    let requests = 0
    proxy = await startProxyDroppingTheResponseOf(2, () => ++requests)
    const clientViaProxy = new SeatsioClient(new Region(`http://localhost:${(proxy.address() as AddressInfo).port}`), user.secretKey)

    const first = await clientViaProxy.events.create(chartKey)
    const error = await clientViaProxy.events.create(chartKey).catch(e => e)
    const retried = await client.withIdempotencyKey(error.idempotencyKey).events.create(chartKey)

    expect(requests).toBe(2)
    const eventIds = []
    for await (const event of client.events.listAll()) {
        eventIds.push(event.id)
    }
    expect(eventIds.sort()).toEqual([first.id, retried.id].sort())
})

function startProxyDroppingTheResponseOf (requestToDrop: number, countRequest: () => number): Promise<Server> {
    const target = new URL(getConfig().baseUrl)
    const server = createServer((incoming, outgoing) => {
        const requestNumber = countRequest()
        const forwarded = httpRequest({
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
        incoming.pipe(forwarded)
    })
    return new Promise(resolve => server.listen(0, () => resolve(server)))
}
