import axios from 'axios'
import { systemRetryClock } from '../src/utilities/RetryClock.js'
import { FakeHttp, json, queue, rateLimited } from './support/fakeHttp.js'

const rateLimitedFiveTimesThenOk = () => queue(rateLimited(), rateLimited(), rateLimited(), rateLimited(), rateLimited(), json(200, '{}'))

test.each(Array.from({ length: 20 }, (_, i) => i))('each wait is between half and all of the exponential backoff (run %i)', async () => {
    const http = new FakeHttp(rateLimitedFiveTimesThenOk())

    await http.client().client.get('/')

    expect(http.clock.sleeps).toHaveLength(5)
    let backoff = 400
    for (const sleep of http.clock.sleeps) {
        expect(sleep).toBeGreaterThanOrEqual(backoff / 2)
        expect(sleep).toBeLessThanOrEqual(backoff)
        expect(Number.isInteger(sleep)).toBe(true)
        backoff *= 2
    }
})

test('a Retry-After header lengthens the wait', async () => {
    const http = new FakeHttp(queue(rateLimited({ 'Retry-After': '7' }), json(200, '{}')))

    await http.client().client.post('/')

    expect(http.clock.sleeps).toEqual([7000])
})

test('a Retry-After header shorter than the backoff does not shorten the wait', async () => {
    const http = new FakeHttp(queue(rateLimited(), rateLimited(), rateLimited(), rateLimited({ 'Retry-After': '1' }), json(200, '{}')))

    await http.client().client.post('/')

    expect(http.clock.sleeps).toHaveLength(4)
    expect(http.clock.sleeps[3]).toBeGreaterThanOrEqual(1600)
    expect(http.clock.sleeps[3]).toBeLessThanOrEqual(3200)
})

test('a Retry-After header of thirty seconds is waited for', async () => {
    const http = new FakeHttp(queue(rateLimited({ 'Retry-After': '30' }), json(200, '{}')))

    await http.client().client.post('/')

    expect(http.clock.sleeps).toEqual([30000])
})

test('gives up at once when Retry-After asks for more than thirty seconds', async () => {
    const http = new FakeHttp(() => rateLimited({ 'Retry-After': '3600' }))

    const error = await http.client().client.post('/').catch(e => e)

    expect(http.clock.sleeps).toEqual([])
    expect(http.requests).toHaveLength(1)
    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
})

test('the waits of one request add up to at most sixty seconds', async () => {
    const http = new FakeHttp(() => rateLimited({ 'Retry-After': '20' }))

    const error = await http.client().client.post('/').catch(e => e)

    expect(http.clock.sleeps).toEqual([20000, 20000, 20000])
    expect(http.requests).toHaveLength(4)
    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
})

test('the last wait is cut short so that the waits add up to sixty seconds', async () => {
    const http = new FakeHttp(queue(
        rateLimited({ 'Retry-After': '20' }),
        rateLimited({ 'Retry-After': '20' }),
        rateLimited({ 'Retry-After': '15' }),
        rateLimited({ 'Retry-After': '4' }),
        rateLimited(),
        rateLimited()
    ))

    const error = await http.client().client.post('/').catch(e => e)

    expect(http.clock.sleeps).toEqual([20000, 20000, 15000, 4000, 1000])
    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
})

test('gives up instead of retrying before Retry-After when the sixty seconds are nearly used up', async () => {
    const http = new FakeHttp(() => rateLimited({ 'Retry-After': '25' }))

    const error = await http.client().client.post('/').catch(e => e)

    expect(http.clock.sleeps).toEqual([25000, 25000])
    expect(http.requests).toHaveLength(3)
    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
})

test('an unparsable Retry-After header is ignored', async () => {
    const http = new FakeHttp(queue(rateLimited({ 'Retry-After': 'soon' }), json(200, '{}')))

    await http.client().client.post('/')

    expect(http.clock.sleeps).toHaveLength(1)
    expect(http.clock.sleeps[0]).toBeGreaterThanOrEqual(200)
    expect(http.clock.sleeps[0]).toBeLessThanOrEqual(400)
})

test('gives up after maxRetries and rejects with the last 429', async () => {
    const http = new FakeHttp(() => rateLimited())

    const error = await http.client().setMaxRetries(2).client.get('/').catch(e => e)

    expect(http.requests).toHaveLength(3)
    expect(http.clock.sleeps).toHaveLength(2)
    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
    expect(error.requestId).toBe('aRequestId')
})

test('stops retrying when the request is aborted during the wait, and rejects with the last 429', async () => {
    const controller = new AbortController()
    const http = new FakeHttp(() => rateLimited())
    http.clock.beforeSleep = () => controller.abort()

    const error = await http.client().client.get('/', { signal: controller.signal }).catch(e => e)

    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
    expect(http.requests).toHaveLength(1)
    expect(http.clock.sleeps).toEqual([])
})

test('a retry sends the client headers once', async () => {
    const http = new FakeHttp(queue(rateLimited(), json(200, '{}')))

    await http.client().client.get('/')

    expect(http.sentHeader(2, 'X-Client-Lib')).toBe('js')
})

test('aborting the request ends a real wait early', async () => {
    const controller = new AbortController()
    const http = new FakeHttp(() => rateLimited({ 'Retry-After': '30' }))
    const client = http.client()
    client._retryClock = systemRetryClock
    const start = Date.now()
    setTimeout(() => controller.abort(), 50)

    const error = await client.client.get('/', { signal: controller.signal }).catch(e => e)

    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
    expect(Date.now() - start).toBeLessThan(5000)
})

test('cancelling the request with a cancel token ends a real wait early', async () => {
    const source = axios.CancelToken.source()
    const http = new FakeHttp(() => rateLimited({ 'Retry-After': '30' }))
    const client = http.client()
    client._retryClock = systemRetryClock
    const start = Date.now()
    setTimeout(() => source.cancel(), 50)

    const error = await client.client.get('/', { cancelToken: source.token }).catch(e => e)

    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
    expect(http.requests).toHaveLength(1)
    expect(Date.now() - start).toBeLessThan(5000)
})

test('aborting the signal of a request that also has a cancel token ends a real wait early', async () => {
    const source = axios.CancelToken.source()
    const controller = new AbortController()
    const http = new FakeHttp(() => rateLimited({ 'Retry-After': '30' }))
    const client = http.client()
    client._retryClock = systemRetryClock
    const start = Date.now()
    setTimeout(() => controller.abort(), 50)

    const error = await client.client.get('/', { cancelToken: source.token, signal: controller.signal }).catch(e => e)

    expect(error.errors[0].code).toBe('RATE_LIMIT_EXCEEDED')
    expect(http.requests).toHaveLength(1)
    expect(Date.now() - start).toBeLessThan(5000)
})

test('a real wait on an already aborted request ends at once', async () => {
    const reason = new Error('aborted')
    const start = Date.now()

    await expect(systemRetryClock.sleep(30000, AbortSignal.abort(reason))).rejects.toBe(reason)

    expect(Date.now() - start).toBeLessThan(1000)
})
