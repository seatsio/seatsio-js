import { TestUtils } from '../testUtils.js'
import { CreateEventParams } from '../../src/Events/CreateEventParams.js'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

async function companyWithIdempotency (enabled: boolean) {
    const { client, user } = await TestUtils.createTestUserAndClient(enabled ? { idempotencyEnabled: true } : {})
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    return { client, chartKey }
}

test('the same key replays the response', async () => {
    const { client, chartKey } = await companyWithIdempotency(true)
    const clientWithKey = client.withIdempotencyKey(crypto.randomUUID())

    const first = await clientWithKey.events.create(chartKey)
    const second = await clientWithKey.events.create(chartKey)

    expect(second.id).toBe(first.id)
    expect(second.key).toBe(first.key)
})

test('the same key with a different request is rejected', async () => {
    const { client, chartKey } = await companyWithIdempotency(true)
    const clientWithKey = client.withIdempotencyKey(crypto.randomUUID())
    await clientWithKey.events.create(chartKey)

    const error = await clientWithKey.events.create(chartKey, new CreateEventParams().withKey('anotherEvent')).catch(e => e)

    expect(error.errors[0].code).toBe('IDEMPOTENCY_KEY_REUSED')
})

test('the key is ignored when idempotency is not enabled for the company', async () => {
    const { client, chartKey } = await companyWithIdempotency(false)
    const key = crypto.randomUUID()

    const first = await client.withIdempotencyKey(key).events.create(chartKey)
    const second = await client.withIdempotencyKey(key).events.create(chartKey)

    expect(second.id).not.toBe(first.id)
})

test('a supplied key is available on a failed request', async () => {
    const { client } = await companyWithIdempotency(true)
    const key = crypto.randomUUID()

    const error = await client.withIdempotencyKey(key).events.create('unknownChart').catch(e => e)

    expect(error.errors[0].code).toBe('CHART_NOT_FOUND')
    expect(error.idempotencyKey).toBe(key)
})

test('a generated key is available on a failed request', async () => {
    const { client } = await companyWithIdempotency(true)

    const error = await client.events.create('unknownChart').catch(e => e)

    expect(error.idempotencyKey).toMatch(UUID_V4)
})
