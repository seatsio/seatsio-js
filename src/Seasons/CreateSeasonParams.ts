import { TableBookingConfig } from '../Events/TableBookingConfig.js'
import { ChannelCreationParams } from '../Events/Channel.js'
import { ForSaleConfig } from '../Events/ForSaleConfig.js'
import { Category } from '../Charts/Category.js'
import { PriceModifier } from '../Events/PriceModifier.js'
import { Dict } from '../Dict.js'

export class CreateSeasonParams {
    _eventKeys?: string[]
    _key?: string
    _name?: string
    _numberOfEvents?: number
    _tableBookingConfig?: TableBookingConfig
    _objectCategories?: object
    _categories?: Category[]
    _priceModifiers?: PriceModifier[]
    _objectPriceModifiers?: Dict<string>
    _channels?: ChannelCreationParams[]
    _forSaleConfig?: ForSaleConfig
    _forSalePropagated?: boolean

    key (key: string) {
        this._key = key
        return this
    }

    name (name: string) {
        this._name = name
        return this
    }

    numberOfEvents (numberOfEvents: number) {
        this._numberOfEvents = numberOfEvents
        return this
    }

    eventKeys (eventKeys: string[]) {
        this._eventKeys = eventKeys
        return this
    }

    tableBookingConfig (tableBookingConfig: TableBookingConfig) {
        this._tableBookingConfig = tableBookingConfig
        return this
    }

    channels (channels: ChannelCreationParams[]) {
        this._channels = channels
        return this
    }

    forSaleConfig (forSaleConfig: ForSaleConfig) {
        this._forSaleConfig = forSaleConfig
        return this
    }

    forSalePropagated (forSalePropagated: boolean) {
        this._forSalePropagated = forSalePropagated
        return this
    }

    objectCategories (objectCategories: object) {
        this._objectCategories = objectCategories
        return this
    }

    categories (categories: Category[]) {
        this._categories = categories
        return this
    }

    priceModifiers (priceModifiers: PriceModifier[]) {
        this._priceModifiers = priceModifiers
        return this
    }

    objectPriceModifiers (objectPriceModifiers: Dict<string>) {
        this._objectPriceModifiers = objectPriceModifiers
        return this
    }
}
