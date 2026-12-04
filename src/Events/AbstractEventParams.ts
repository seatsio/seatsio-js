import { TableBookingConfig } from './TableBookingConfig.js'
import { Category } from '../Charts/Category.js'
import { PriceModifier } from './PriceModifier.js'
import { Dict } from '../Dict.js'

export abstract class AbstractEventParams {
    key?: string
    tableBookingConfig?: TableBookingConfig
    objectCategories?: object
    categories?: Category[]
    priceModifiers?: PriceModifier[]
    objectPriceModifiers?: Dict<string> | null
    name?: string

    withKey (key: string) {
        this.key = key
        return this
    }

    withTableBookingConfig (tableBookingConfig: TableBookingConfig) {
        this.tableBookingConfig = tableBookingConfig
        return this
    }

    withObjectCategories (objectCategories: object) {
        this.objectCategories = objectCategories
        return this
    }

    withCategories (categories: Category[]) {
        this.categories = categories
        return this
    }

    withPriceModifiers (priceModifiers: PriceModifier[]) {
        this.priceModifiers = priceModifiers
        return this
    }

    withObjectPriceModifiers (objectPriceModifiers: Dict<string> | null) {
        this.objectPriceModifiers = objectPriceModifiers
        return this
    }

    withName (name: string) {
        this.name = name
        return this
    }
}
