import { TestUtils } from '../../testUtils.js'
import { ObjectProperties } from '../../../src/Events/ObjectProperties.js'
import { CreateEventParams } from '../../../src/Events/CreateEventParams.js'
import { PriceModifier } from '../../../src/Events/PriceModifier.js'

test('deepSummaryByStatus', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)
    await client.events.book(event.key, (new ObjectProperties('A-1')))

    const report = await client.eventReports.deepSummaryByStatus(event.key)

    expect(report.booked.count).toEqual(1)
    expect(report.booked.bySection.NO_SECTION.count).toEqual(1)
    expect(report.booked.bySection.NO_SECTION.bySelectability.not_selectable).toEqual(1)
})

test('deepSummaryByObjectType', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)

    const report = await client.eventReports.deepSummaryByObjectType(event.key)

    expect(report.seat.count).toEqual(32)
    expect(report.seat.bySection.NO_SECTION.count).toEqual(32)
    expect(report.seat.bySection.NO_SECTION.bySelectability.selectable).toEqual(32)
})

test('deepSummaryByCategoryKey', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)
    await client.events.book(event.key, (new ObjectProperties('A-1')))

    const report = await client.eventReports.deepSummaryByCategoryKey(event.key)

    expect(report['9'].count).toEqual(116)
    expect(report['9'].bySection.NO_SECTION.count).toEqual(116)
    expect(report['9'].bySection.NO_SECTION.bySelectability.not_selectable).toEqual(1)
})

test('deepSummaryByCategoryLabel', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)
    await client.events.book(event.key, (new ObjectProperties('A-1')))

    const report = await client.eventReports.deepSummaryByCategoryLabel(event.key)

    expect(report.Cat1.count).toEqual(116)
    expect(report.Cat1.bySection.NO_SECTION.count).toEqual(116)
    expect(report.Cat1.bySection.NO_SECTION.bySelectability.not_selectable).toEqual(1)
})

test('deepSummaryBySection', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)
    await client.events.book(event.key, (new ObjectProperties('A-1')))

    const report = await client.eventReports.deepSummaryBySection(event.key)

    expect(report.NO_SECTION.count).toEqual(232)
    expect(report.NO_SECTION.byCategoryLabel.Cat1.count).toEqual(116)
    expect(report.NO_SECTION.byCategoryLabel.Cat1.bySelectability.not_selectable).toEqual(1)
})

test('deepSummaryByZone', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChartWithZones(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)

    const report = await client.eventReports.deepSummaryByZone(event.key)

    expect(report.midtrack.count).toEqual(6032)
    expect(report.midtrack.byCategoryLabel['Mid Track Stand'].count).toEqual(6032)
})

test('deepSummaryByAvailability', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)
    await client.events.book(event.key, (new ObjectProperties('A-1')))

    const report = await client.eventReports.deepSummaryByAvailability(event.key)

    expect(report.not_available.count).toEqual(1)
    expect(report.not_available.byCategoryLabel.Cat1.count).toEqual(1)
    expect(report.not_available.byCategoryLabel.Cat1.bySection.NO_SECTION).toEqual(1)
})

test('deepSummaryByAvailabilityReason', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)
    await client.events.book(event.key, (new ObjectProperties('A-1')))

    const report = await client.eventReports.deepSummaryByAvailabilityReason(event.key)

    expect(report.booked.count).toEqual(1)
    expect(report.booked.byCategoryLabel.Cat1.count).toEqual(1)
    expect(report.booked.byCategoryLabel.Cat1.bySection.NO_SECTION).toEqual(1)
})

test('deepSummaryByChannel', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)
    await client.events.book(event.key, (new ObjectProperties('A-1')))

    const report = await client.eventReports.deepSummaryByChannel(event.key)

    expect(report.NO_CHANNEL.count).toEqual(232)
    expect(report.NO_CHANNEL.byCategoryLabel.Cat1.count).toEqual(116)
    expect(report.NO_CHANNEL.byCategoryLabel.Cat1.bySection.NO_SECTION).toEqual(116)
})

test('deepSummaryByPriceModifier', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey, new CreateEventParams()
        .withPriceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .withObjectPriceModifiers({ 'A-1': 'aisle', 'A-2': 'aisle' }))
    await client.events.book(event.key, (new ObjectProperties('A-1')))

    const report = await client.eventReports.deepSummaryByPriceModifier(event.key)

    expect(report.aisle.count).toBe(2)
    expect(report.aisle.bySection.NO_SECTION.count).toBe(2)
    expect(report.aisle.bySection.NO_SECTION.byStatus).toEqual({ booked: 1, free: 1 })
    expect(report.NO_PRICE_MODIFIER.count).toBe(230)
})

test('deep summary reports contain a breakdown by price modifier when price modifiers are enabled', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    await client.accounts.updateSetting('PRICE_MODIFIERS_ENABLED', 'true')
    await TestUtils.sleep(2000) // core-v2 caches workspace settings for 1 second
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey, new CreateEventParams()
        .withPriceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .withObjectPriceModifiers({ 'A-1': 'aisle', 'A-2': 'aisle' }))
    await client.events.book(event.key, (new ObjectProperties('A-1')))

    const report = await client.eventReports.deepSummaryByStatus(event.key)

    expect(report.booked.bySection.NO_SECTION.byPriceModifier).toEqual({ aisle: 1 })
})
