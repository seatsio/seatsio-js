import { TestUtils } from '../testUtils.js'
import { CreateSeasonParams } from '../../src/Seasons/CreateSeasonParams.js'
import { Season } from '../../src/Seasons/Season.js'
import { Event } from '../../src/Events/Event.js'
import { TableBookingConfig } from '../../src/Events/TableBookingConfig.js'
import { UpdateEventParams } from '../../src/Events/UpdateEventParams.js'
import { PriceModifier } from '../../src/Events/PriceModifier.js'

test('retrieve season', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const season = await client.seasons.create(chartKey, new CreateSeasonParams().eventKeys(['event1', 'event2']))
    const partialSeason1 = await client.seasons.createPartialSeason(season.key)
    const partialSeason2 = await client.seasons.createPartialSeason(season.key)

    const retrievedSeason = <Season> await client.seasons.retrieve(season.key)

    expect(retrievedSeason.key).toBeTruthy()
    expect(retrievedSeason.id).toBeTruthy()
    expect(retrievedSeason.partialSeasonKeys).toEqual([partialSeason1.key, partialSeason2.key])
    expect(retrievedSeason.events!.map((e: Event) => e.key)).toEqual(['event1', 'event2'])
    expect(retrievedSeason.chartKey).toBe(chartKey)
    expect(retrievedSeason.tableBookingConfig).toEqual(TableBookingConfig.inherit())
    expect(retrievedSeason.supportsBestAvailable).toBe(true)
    expect(retrievedSeason.createdOn).toBeInstanceOf(Date)
    expect(retrievedSeason.forSaleConfig).toBeNull()
    expect(retrievedSeason.updatedOn).toBeNull()
})

test('events in a season combine the price modifiers of the season with their own', async () => {
    const { client, user } = await TestUtils.createTestUserAndClient()
    const chartKey = TestUtils.getChartKey()
    await TestUtils.createTestChart(chartKey, user.secretKey)
    const season = await client.seasons.create(chartKey, new CreateSeasonParams()
        .priceModifiers([new PriceModifier('aisle', 'Aisle', '#00AAFF')])
        .objectPriceModifiers({ 'A-1': 'aisle' })
        .eventKeys(['event1']))
    await client.events.update('event1', new UpdateEventParams()
        .withPriceModifiers([new PriceModifier('gold', 'Gold', '#FFD700')])
        .withObjectPriceModifiers({ 'A-2': 'gold' }))

    const event = await client.events.retrieve('event1')

    expect(event.priceModifiers).toEqual(expect.arrayContaining([new PriceModifier('aisle', 'Aisle', '#00AAFF'), new PriceModifier('gold', 'Gold', '#FFD700')]))
    expect(event.objectPriceModifiers).toEqual({ 'A-1': 'aisle', 'A-2': 'gold' })
    expect(event.ownObjectPriceModifiers).toEqual({ 'A-2': 'gold' })
    const retrievedSeason = await client.seasons.retrieve(season.key)
    expect(retrievedSeason.objectPriceModifiers).toEqual({ 'A-1': 'aisle' })
})
