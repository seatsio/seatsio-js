import { TestUtils } from '../testUtils.js'
import { CreateSeasonParams } from '../../src/Seasons/CreateSeasonParams.js'
import { Event } from '../../src/Events/Event.js'
import { TableBookingConfig } from '../../src/Events/TableBookingConfig.js'
import { ForSaleConfig } from '../../src/Events/ForSaleConfig.js'
import { Channel } from '../../src/Events/Channel.js'
import { Category } from '../../src/Charts/Category.js'
import { PriceModifier } from '../../src/Events/PriceModifier.js'
import { UpdateEventParams } from '../../src/Events/UpdateEventParams.js'
import { EventObjectInfo } from '../../src/Events/EventObjectInfo.js'

test('chart key is required', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)

    const season = await client.seasons.create(chartKey)

    expect(season.partialSeasonKeys.length).toBe(0)
    expect(season.events!.length).toBe(0)
    expect(season.id).toBeTruthy()
    expect(season.key).toBe(season.key)
    expect(season.chartKey).toBe(chartKey)
    expect(season.tableBookingConfig).toEqual(TableBookingConfig.inherit())
    expect(season.supportsBestAvailable).toBe(true)
    expect(season.createdOn).toBeInstanceOf(Date)
    expect(season.forSaleConfig).toBeNull()
    expect(season.updatedOn).toBeNull()
})

test('key can be passed in', async () => {
    const { client } = await TestUtils.createTestUserAndClient()
    const chart = await client.charts.create()

    const season = await client.seasons.create(chart.key, new CreateSeasonParams().key('aSeason'))

    expect(season.key).toBe('aSeason')
})

test('name can be passed in', async () => {
    const { client } = await TestUtils.createTestUserAndClient()
    const chart = await client.charts.create()

    const season = await client.seasons.create(chart.key, new CreateSeasonParams().name('aSeason'))

    expect(season.name).toBe('aSeason')
})

test('number of events can be passed in', async () => {
    const { client } = await TestUtils.createTestUserAndClient()
    const chart = await client.charts.create()

    const season = await client.seasons.create(chart.key, new CreateSeasonParams().numberOfEvents(2))

    expect(season.events!.length).toBe(2)
})

test('event keys can be passed in', async () => {
    const { client } = await TestUtils.createTestUserAndClient()
    const chart = await client.charts.create()

    const season = await client.seasons.create(chart.key, new CreateSeasonParams().eventKeys(['event1', 'event2']))

    expect(season.events!.map((event: Event) => event.key)).toEqual(['event1', 'event2'])
})

test('table booking config can be passed in', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChartWithTables(chartKey, user.secretKey)
    const tableBookingConfig = TableBookingConfig.custom({ T1: 'BY_TABLE', T2: 'BY_SEAT' })

    const season = await client.seasons.create(chartKey, new CreateSeasonParams().tableBookingConfig(tableBookingConfig))

    expect(season.tableBookingConfig).toEqual(tableBookingConfig)
})

test('channels can be passed in', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const channels = [
        { key: 'channelKey1', name: 'channel 1', color: 'blue', index: 1, objects: ['A-1', 'A-2'] },
        { key: 'channelKey2', name: 'channel 2', color: 'red', index: 2, objects: ['A-3'] }
    ]

    const season = await client.seasons.create(chartKey, new CreateSeasonParams().channels(channels))

    expect(season.channels).toEqual([
        new Channel({ id: season.channels![0].id, key: 'channelKey1', name: 'channel 1', color: 'blue', index: 1, objects: ['A-1', 'A-2'], areaPlaces: {} }),
        new Channel({ id: season.channels![1].id, key: 'channelKey2', name: 'channel 2', color: 'red', index: 2, objects: ['A-3'], areaPlaces: {} })
    ])
})

test('for sale config can be passed in', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const forSaleConfig = new ForSaleConfig(false, ['A-1'], { GA1: 5 }, ['Cat1'])

    const season = await client.seasons.create(chartKey, new CreateSeasonParams().forSaleConfig(forSaleConfig))

    expect(season.forSaleConfig).toEqual(forSaleConfig)
})

test('for sale propagated flag can be passed in', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)

    const season = await client.seasons.create(chartKey, new CreateSeasonParams().forSalePropagated(false))

    expect(season.forSalePropagated).toBe(false)
})

test('object categories can be passed in', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)

    const season = await client.seasons.create(chartKey, new CreateSeasonParams().objectCategories({ 'A-1': 10 }))

    expect(season.objectCategories).toEqual({ 'A-1': 10 })
})

test('categories can be passed in', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)

    const eventCategory = new Category('eventCat1', 'Event Level Category', '#AAABBB', false)

    const season = await client.seasons.create(chartKey, new CreateSeasonParams().categories([eventCategory]))

    expect(season.categories!.length).toEqual(4) // 3 from sampleChart.json, 1 event level category
    expect(season.categories!.filter((cat: Category) => cat.key === 'eventCat1').length).toEqual(1)
    expect(season.categories!.filter((cat: Category) => cat.key === 'eventCat1')[0].label).toEqual('Event Level Category')
    expect(season.categories!.filter((cat: Category) => cat.key === 'eventCat1')[0].color).toEqual('#AAABBB')
})

test('price modifiers can be passed in', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)

    const season = await client.seasons.create(chartKey, new CreateSeasonParams()
        .priceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .objectPriceModifiers({ 'A-1': 'aisle' }))

    expect(season.priceModifiers).toEqual([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
    expect(season.objectPriceModifiers).toEqual({ 'A-1': 'aisle' })
})

test('an event in a season inherits the price modifiers of the season and can override them', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const season = await client.seasons.create(chartKey, new CreateSeasonParams()
        .priceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .objectPriceModifiers({ 'A-1': 'aisle', 'A-2': 'aisle' }))
    const [event] = await client.seasons.createEvents(season.key, 1)

    await client.events.update(event.key, new UpdateEventParams().withObjectPriceModifiers({ 'A-2': EventObjectInfo.NO_PRICE_MODIFIER }))

    const retrievedEvent = await client.events.retrieve(event.key)
    expect(retrievedEvent.priceModifiers).toEqual([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
    expect(retrievedEvent.objectPriceModifiers).toEqual({ 'A-1': 'aisle', 'A-2': 'NO_PRICE_MODIFIER' })
    expect(retrievedEvent.ownObjectPriceModifiers).toEqual({ 'A-2': 'NO_PRICE_MODIFIER' })
    expect(retrievedEvent.season!.objectPriceModifiers).toEqual({ 'A-1': 'aisle', 'A-2': 'aisle' })
    expect(retrievedEvent.season!.forSaleConfig).toBeNull()
})

test('an event in a season has the for sale config of the season', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const forSaleConfig = new ForSaleConfig(false, ['A-1'], { GA1: 5 }, ['Cat1'])

    await client.seasons.create(chartKey, new CreateSeasonParams().forSaleConfig(forSaleConfig).eventKeys(['event1']))

    const event = await client.events.retrieve('event1')
    expect(event.season!.forSaleConfig).toEqual(forSaleConfig)
})

test('an event outside a season has no season data', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)

    const event = await client.events.create(chartKey)

    expect(event.season).toBeUndefined()
})
