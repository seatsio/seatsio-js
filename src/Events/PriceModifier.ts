import { Dict } from '../Dict.js'

export type PriceModifierJson = Dict<any>

export class PriceModifier {
    key: string
    name: string
    color?: string

    constructor (key: string, name: string, color?: string) {
        this.key = key
        this.name = name
        if (color !== undefined) {
            this.color = color
        }
    }

    static fromJson (json: PriceModifierJson) {
        return new PriceModifier(json.key, json.name, json.color)
    }
}
