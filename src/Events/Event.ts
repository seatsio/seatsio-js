import { ForSaleConfig } from './ForSaleConfig.js'
import { Channel, ChannelJson } from './Channel.js'
import { Category } from '../Charts/Category.js'
import { TableBookingConfig } from './TableBookingConfig.js'
import { Dict } from '../Dict.js'
import { LocalDate } from '../LocalDate.js'
import { PriceModifier, PriceModifierJson } from './PriceModifier.js'
import { SeasonData } from './SeasonData.js'

export type EventJson = Dict<any>

export class Event {
    categories: Category[] | null
    channels: Channel[] | null
    chartKey: string
    createdOn: Date | null
    forSaleConfig: null | ForSaleConfig
    forSalePropagated: boolean | null
    id: number
    isEventInSeason: boolean
    isPartialSeason: boolean
    isTopLevelSeason: boolean
    key: string
    objectCategories?: Map<string, any>
    priceModifiers: PriceModifier[]
    objectPriceModifiers?: Dict<string>
    ownObjectPriceModifiers?: Dict<string>
    supportsBestAvailable: boolean
    tableBookingConfig: TableBookingConfig
    topLevelSeasonKey?: string
    updatedOn: Date | null
    name: string | null
    date: LocalDate | null
    isInThePast: boolean
    partialSeasonKeysForEvent: string[]
    season?: SeasonData

    constructor (json: EventJson) {
        this.id = json.id
        this.key = json.key
        this.tableBookingConfig = json.tableBookingConfig
        this.supportsBestAvailable = json.supportsBestAvailable
        this.forSaleConfig = json.forSaleConfig ? new ForSaleConfig(json.forSaleConfig!.forSale, json.forSaleConfig!.objects, json.forSaleConfig!.areaPlaces, json.forSaleConfig!.categories) : null
        this.forSalePropagated = json.forSalePropagated === undefined ? null : json.forSalePropagated
        this.chartKey = json.chartKey
        this.createdOn = json.createdOn ? new Date(json.createdOn) : null
        this.updatedOn = json.updatedOn ? new Date(json.updatedOn) : null
        this.channels = json.channels ? json.channels.map((c: ChannelJson) => new Channel(c)) : null
        this.topLevelSeasonKey = json.topLevelSeasonKey
        this.isTopLevelSeason = json.isTopLevelSeason
        this.isPartialSeason = json.isPartialSeason
        this.isEventInSeason = json.isEventInSeason
        this.objectCategories = json.objectCategories
        this.categories = json.categories ? json.categories!.map((c: ChannelJson) => Category.fromJson(c)) : null
        this.priceModifiers = json.priceModifiers ? json.priceModifiers.map((p: PriceModifierJson) => PriceModifier.fromJson(p)) : []
        this.objectPriceModifiers = json.objectPriceModifiers
        this.ownObjectPriceModifiers = json.ownObjectPriceModifiers
        this.name = json.name || null
        this.date = json.date ? LocalDate.parse(json.date) : null
        this.isInThePast = json.isInThePast
        this.partialSeasonKeysForEvent = json.partialSeasonKeysForEvent
        this.season = json.season ? new SeasonData(json.season) : undefined
    }

    isSeason () {
        return false
    }
}
