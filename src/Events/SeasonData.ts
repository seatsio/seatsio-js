import { ForSaleConfig } from './ForSaleConfig.js'
import { Dict } from '../Dict.js'

export class SeasonData {
    forSaleConfig: ForSaleConfig | null
    objectPriceModifiers?: Dict<string>

    constructor (json: Dict<any>) {
        this.forSaleConfig = json.forSaleConfig ? ForSaleConfig.fromJson(json.forSaleConfig) : null
        this.objectPriceModifiers = json.objectPriceModifiers
    }
}
