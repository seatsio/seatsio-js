import { Dict } from '../Dict.js'

export class BestAvailableParams {
    number?: number
    categories?: string[]
    priceModifiers?: string[]
    zone?: string
    sections?: string[]
    extraData?: Dict<any>
    ticketTypes?: string[]
    tryToPreventOrphanSeats?: boolean
    accessibleSeats?: number

    withNumber (number: number) {
        this.number = number
        return this
    }

    withCategories (categories: string[]) {
        this.categories = categories
        return this
    }

    withPriceModifiers (priceModifiers: string[]) {
        this.priceModifiers = priceModifiers
        return this
    }

    withZone (zone: string) {
        this.zone = zone
        return this
    }

    withSections (sections: string[]) {
        this.sections = sections
        return this
    }

    withExtraData (extraData: Dict<any>) {
        this.extraData = extraData
        return this
    }

    withTicketTypes (ticketTypes: string[]) {
        this.ticketTypes = ticketTypes
        return this
    }

    withTryToPreventOrphanSeats (tryToPreventOrphanSeats: boolean) {
        this.tryToPreventOrphanSeats = tryToPreventOrphanSeats
        return this
    }

    withAccessibleSeats (accessibleSeats: number) {
        this.accessibleSeats = accessibleSeats
        return this
    }
}
