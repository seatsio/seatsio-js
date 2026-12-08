import { TableBookingConfig } from '../../src/Events/TableBookingConfig.js'
import { Category } from '../../src/Charts/Category.js'
import { TestUtils } from '../testUtils.js'
import { LocalDate } from '../../src/LocalDate.js'
import { CreateEventParams } from '../../src/Events/CreateEventParams.js'
import { UpdateEventParams } from '../../src/Events/UpdateEventParams.js'
import { CreateSeasonParams } from '../../src/Seasons/CreateSeasonParams.js'
import { PriceModifier } from '../../src/Events/PriceModifier.js'
import { EventObjectInfo } from '../../src/Events/EventObjectInfo.js'

test('should update event key', async () => {
    const { client } = await TestUtils.createTestUserAndClient()
    const chart = await client.charts.create()
    const event = await client.events.create(chart.key)

    await client.events.update(event.key, new UpdateEventParams().withKey('newKey'))

    const retrievedEvent = await client.events.retrieve('newKey')
    expect(retrievedEvent.chartKey).toBe(chart.key)
    expect(retrievedEvent.key).toBe('newKey')
    expect(retrievedEvent.isInThePast).toBe(false)
})

test('should mark the event as in the past', async () => {
    const { client } = await TestUtils.createTestUserAndClient()
    const chart = await client.charts.create()
    await client.seasons.create(chart.key, new CreateSeasonParams().eventKeys(['event1', 'event2']))

    await client.events.update('event1', new UpdateEventParams().withIsInThePast(true))

    const retrievedEvent = await client.events.retrieve('event1')
    expect(retrievedEvent.chartKey).toBe(chart.key)
    expect(retrievedEvent.isInThePast).toBe(true)
})

test('should update tableBookingConfig parameter of an event', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChartWithTables(chartKey, user.secretKey)
    const event = await client.events.create(chartKey)

    await client.events.update(event.key, new UpdateEventParams().withTableBookingConfig(TableBookingConfig.custom({ T1: 'BY_TABLE', T2: 'BY_SEAT' })))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.chartKey).toBe(chartKey)
    expect(retrievedEvent.key).toBe(event.key)
    expect(retrievedEvent.tableBookingConfig).toEqual(TableBookingConfig.custom({ T1: 'BY_TABLE', T2: 'BY_SEAT' }))
})

test('it supports object categories', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)

    const event = await client.events.create(chartKey, new CreateEventParams().withObjectCategories({ 'A-1': 9 }))

    await client.events.update(event.key, new UpdateEventParams().withObjectCategories({ 'A-1': 10 }))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.objectCategories).toEqual({ 'A-1': 10 })
})

test('it supports removing the object categories', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)

    const event = await client.events.create(chartKey, new CreateEventParams().withObjectCategories({ 'A-2': 9 }))

    await client.events.update(event.key, new UpdateEventParams().withObjectCategories({ }))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.objectCategories).toBeUndefined()
})

test('it supports updating the categories', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const eventCategory = new Category('eventCat1', 'Event Level Category', '#AAABBB', false)
    const newEventCategory = new Category('eventCat2', 'Event Level Category 2', '#BBBCCC', false)
    const event = await client.events.create(chartKey, new CreateEventParams().withCategories([eventCategory]))

    await client.events.update(event.key, new UpdateEventParams().withCategories([newEventCategory]))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.categories!.length).toEqual(4) // 3 from sampleChart.json, 1 event level category
    expect(retrievedEvent.categories!.filter((cat: Category) => cat.key === 'eventCat1').length).toEqual(0)
    expect(retrievedEvent.categories!.filter((cat: Category) => cat.key === 'eventCat2').length).toEqual(1)
    expect(retrievedEvent.categories!.filter((cat: Category) => cat.key === 'eventCat2')[0].label).toEqual('Event Level Category 2')
    expect(retrievedEvent.categories!.filter((cat: Category) => cat.key === 'eventCat2')[0].color).toEqual('#BBBCCC')
})

test('it supports removing categories', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const eventCategory = new Category('eventCat1', 'Event Level Category', '#AAABBB', false)
    const event = await client.events.create(chartKey, new CreateEventParams().withCategories([eventCategory]))

    await client.events.update(event.key, new UpdateEventParams().withCategories([]))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.categories!.length).toEqual(3) // 3 from sampleChart.json, event level category was removed
})

test('should update name', async () => {
    const { client } = await TestUtils.createTestUserAndClient()
    const chart = await client.charts.create()
    const event = await client.events.create(chart.key)

    await client.events.update(event.key, new UpdateEventParams().withName('My event'))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.name).toBe('My event')
})

test('should update date', async () => {
    const { client } = await TestUtils.createTestUserAndClient()
    const chart = await client.charts.create()
    const event = await client.events.create(chart.key)

    await client.events.update(event.key, new UpdateEventParams().withDate(new LocalDate(2020, 10, 2)))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.date).toEqual(new LocalDate(2020, 10, 2))
})

test('it supports updating price modifiers', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey, new CreateEventParams()
        .withPriceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .withObjectPriceModifiers({ 'A-1': 'aisle' }))

    await client.events.update(event.key, new UpdateEventParams()
        .withPriceModifiers([new PriceModifier('gold', 'Gold', '#FFD700')])
        .withObjectPriceModifiers({ 'A-2': 'gold' }))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.priceModifiers).toEqual([new PriceModifier('gold', 'Gold', '#FFD700')])
    expect(retrievedEvent.objectPriceModifiers).toEqual({ 'A-2': 'gold' })
})

test('it keeps price modifiers when they are not passed in', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey, new CreateEventParams()
        .withPriceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .withObjectPriceModifiers({ 'A-1': 'aisle' }))

    await client.events.update(event.key, new UpdateEventParams().withName('a name'))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.priceModifiers).toEqual([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
    expect(retrievedEvent.objectPriceModifiers).toEqual({ 'A-1': 'aisle' })
})

test('it supports removing object price modifiers with null', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey, new CreateEventParams()
        .withPriceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .withObjectPriceModifiers({ 'A-1': 'aisle' }))

    await client.events.update(event.key, new UpdateEventParams().withObjectPriceModifiers(null))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.objectPriceModifiers ?? {}).toEqual({})
    expect(retrievedEvent.priceModifiers).toEqual([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
})

test('it supports removing object price modifiers with an empty object', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey, new CreateEventParams()
        .withPriceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .withObjectPriceModifiers({ 'A-1': 'aisle' }))

    await client.events.update(event.key, new UpdateEventParams().withObjectPriceModifiers({}))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.objectPriceModifiers ?? {}).toEqual({})
})

test('passing null object price modifiers sends an empty map', () => {
    const params = new UpdateEventParams().withObjectPriceModifiers(null)

    expect(params.objectPriceModifiers).toEqual({})
})

test('removePriceModifiers removes the price modifiers and their assignments', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey, new CreateEventParams()
        .withPriceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .withObjectPriceModifiers({ 'A-1': 'aisle' }))

    await client.events.removePriceModifiers(event.key)

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.priceModifiers).toEqual([])
    expect(retrievedEvent.objectPriceModifiers ?? {}).toEqual({})
})

test('removeObjectPriceModifiers removes only the assignments', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const event = await client.events.create(chartKey, new CreateEventParams()
        .withPriceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .withObjectPriceModifiers({ 'A-1': 'aisle' }))

    await client.events.removeObjectPriceModifiers(event.key)

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.objectPriceModifiers ?? {}).toEqual({})
    expect(retrievedEvent.priceModifiers).toEqual([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
})

test('removePriceModifiers of an event in a season keeps the price modifiers of the season', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const season = await client.seasons.create(chartKey, new CreateSeasonParams()
        .priceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .objectPriceModifiers({ 'A-1': 'aisle' }))
    const [event] = await client.seasons.createEvents(season.key, 1)
    await client.events.update(event.key, new UpdateEventParams().withObjectPriceModifiers({ 'A-1': EventObjectInfo.NO_PRICE_MODIFIER }))

    await client.events.removePriceModifiers(event.key)

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.priceModifiers).toEqual([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
    expect(retrievedEvent.objectPriceModifiers).toEqual({ 'A-1': 'aisle' })
    expect(retrievedEvent.ownObjectPriceModifiers ?? {}).toEqual({})
})
