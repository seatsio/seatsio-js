import { TestUtils } from '../testUtils.js'
import { UUID_V4 } from '../support/uuid.js'
import axios from 'axios'
import { getConfig } from '../support/testEnvironment.js'

function companyWithIdempotency (enabled: boolean) {
    return TestUtils.createTestUserClientAndChart(enabled ? { idempotencyEnabled: true } : {})
}

function createEvent (secretKey: string, body: object, key: string) {
    return axios.post(getConfig().baseUrl + '/events', body, { auth: { username: secretKey, password: '' }, headers: { 'Idempotency-Key': key } })
}

test('the same key replays the response', async () => {
    const { user, chartKey } = await companyWithIdempotency(true)
    const key = crypto.randomUUID()

    const first = await createEvent(user.secretKey, { chartKey }, key)
    const second = await createEvent(user.secretKey, { chartKey }, key)

    expect(second.data.id).toBe(first.data.id)
    expect(second.data.key).toBe(first.data.key)
    expect(first.headers['idempotency-key-status']).toBe('executed')
    expect(second.headers['idempotency-key-status']).toBe('replayed')
})

test('the same key with a different request is rejected', async () => {
    const { user, chartKey } = await companyWithIdempotency(true)
    const key = crypto.randomUUID()
    await createEvent(user.secretKey, { chartKey }, key)

    const error = await createEvent(user.secretKey, { chartKey, eventKey: 'anotherEvent' }, key).catch(e => e)

    expect(error.response.data.errors[0].code).toBe('IDEMPOTENCY_KEY_REUSED')
})

test('the key is ignored when idempotency is not enabled for the company', async () => {
    const { user, chartKey } = await companyWithIdempotency(false)
    const key = crypto.randomUUID()

    const first = await createEvent(user.secretKey, { chartKey }, key)
    const second = await createEvent(user.secretKey, { chartKey }, key)

    expect(second.data.id).not.toBe(first.data.id)
    expect(first.headers['idempotency-key-status']).toBe('ignored')
})

test('the key is available on a failed request', async () => {
    const { client } = await companyWithIdempotency(true)

    const error = await client.events.create('unknownChart').catch(e => e)

    expect(error.errors[0].code).toBe('CHART_NOT_FOUND')
    expect(error.idempotencyKey).toMatch(UUID_V4)
})
