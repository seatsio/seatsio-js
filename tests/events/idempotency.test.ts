import { TestUtils } from '../testUtils.js'
import { UUID_V4 } from '../support/uuid.js'
import { SeatsioClient } from '../../src/SeatsioClient.js'

function companyWithIdempotency (enabled: boolean) {
    return TestUtils.createTestUserClientAndChart(enabled ? { idempotencyEnabled: true } : {})
}

function createEvent (client: SeatsioClient, body: object, key: string) {
    return client.client.post('/events', body, { headers: { 'Idempotency-Key': key } })
}

test('the same key replays the response', async () => {
    const { client, chartKey } = await companyWithIdempotency(true)
    const key = crypto.randomUUID()

    const first = await createEvent(client, { chartKey }, key)
    const second = await createEvent(client, { chartKey }, key)

    expect(second.data.id).toBe(first.data.id)
    expect(second.data.key).toBe(first.data.key)
})

test('the same key with a different request is rejected', async () => {
    const { client, chartKey } = await companyWithIdempotency(true)
    const key = crypto.randomUUID()
    await createEvent(client, { chartKey }, key)

    const error = await createEvent(client, { chartKey, eventKey: 'anotherEvent' }, key).catch(e => e)

    expect(error.errors[0].code).toBe('IDEMPOTENCY_KEY_REUSED')
})

test('the key is ignored when idempotency is not enabled for the company', async () => {
    const { client, chartKey } = await companyWithIdempotency(false)
    const key = crypto.randomUUID()

    const first = await createEvent(client, { chartKey }, key)
    const second = await createEvent(client, { chartKey }, key)

    expect(second.data.id).not.toBe(first.data.id)
})

test('the key is available on a failed request', async () => {
    const { client } = await companyWithIdempotency(true)

    const error = await client.events.create('unknownChart').catch(e => e)

    expect(error.errors[0].code).toBe('CHART_NOT_FOUND')
    expect(error.idempotencyKey).toMatch(UUID_V4)
})
