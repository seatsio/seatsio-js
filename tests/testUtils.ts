import axios from 'axios'
import { Labels } from '../src/Common/Labels.js'
import { Category } from '../src/Charts/Category.js'
import { SeatsioClient } from '../src/SeatsioClient.js'
import { Region } from '../src/Region.js'
import { LabelAndType } from '../src/Common/LabelAndType.js'
import { getConfig, readFixture } from './support/testEnvironment.js'

export class TestUtils {
    static async createTestUserAndClient (companySettings: object = {}) {
        const company = await TestUtils.createTestCompany(companySettings)
        const user = company.admin
        const workspace = company.workspace
        const client = this.createClient(user.secretKey)
        return { user, workspace, client }
    }

    static async createTestUserClientAndChart (companySettings: object = {}) {
        const { client, user } = await TestUtils.createTestUserAndClient(companySettings)
        const chartKey = TestUtils.getChartKey()
        await TestUtils.createTestChart(chartKey, user.secretKey)
        return { client, user, chartKey }
    }

    static createTestCompany (companySettings: object = {}) {
        return axios({
            method: 'POST',
            url: getConfig().baseUrl + '/system/private/create-test-company',
            data: companySettings,
            auth: {
                username: this.systemApiSecret(),
                password: ''
            }
        }).then(response => {
            return response.data
        })
    }

    static getChartKey () {
        return crypto.randomUUID()
    }

    static createClient (secretKey: string, workspaceKey?: string) {
        return new SeatsioClient(new Region(getConfig().baseUrl), secretKey, workspaceKey)
    }

    static createTestChart (chartKey: string, secretKey: string) {
        return this.createTestChartFromFile('/sampleChart.json', chartKey, secretKey)
    }

    static createErroneousTestChart (chartKey: string, secretKey: string) {
        return this.createTestChartFromFile('/sampleChartWithErrors.json', chartKey, secretKey)
    }

    static createTestChartWithTables (chartKey: string, secretKey: string) {
        return this.createTestChartFromFile('/sampleChartWithTables.json', chartKey, secretKey)
    }

    static createTestChartWithSections (chartKey: string, secretKey: string) {
        return this.createTestChartFromFile('/sampleChartWithSections.json', chartKey, secretKey)
    }

    static createTestChartWithFloors (chartKey: string, secretKey: string) {
        return this.createTestChartFromFile('/sampleChartWithFloors.json', chartKey, secretKey)
    }

    static createTestChartWithZones (chartKey: string, secretKey: string) {
        return this.createTestChartFromFile('/sampleChartWithZones.json', chartKey, secretKey)
    }

    static async createTestChartFromFile (filePath: string, chartKey: string, secretKey: string) {
        const requestBody = await readFixture(filePath)
        const client = axios.create({
            auth: {
                username: secretKey,
                password: '' // TODO bver check this! Was null in js, is not nullable in ts
            }
        })
        const url = `${getConfig().baseUrl}/system/public/charts/${chartKey}`
        return client.post(url, requestBody)
    }

    static someLabels (ownLabel: string, ownType: string, parentLabel: string | null = null, parentType: string, section: string | null = null): Labels {
        let labels
        if (parentLabel) {
            labels = new Labels(new LabelAndType(ownLabel, ownType), new LabelAndType(parentLabel, parentType))
        } else {
            labels = new Labels(new LabelAndType(ownLabel, ownType))
        }
        if (section) {
            labels.setSection(section)
        }
        return labels
    }

    static getRandomEmail () {
        return crypto.randomUUID() + '@mailinator.com'
    }

    static async createArray (length: number, fn: Function) {
        const array = []

        for (let i = 0; i < length; ++i) {
            array.push(await fn())
        }

        return array
    }

    static deferred () {
        let res: Function
        let rej: Function

        const promise = new Promise((resolve: Function, reject: Function) => {
            res = resolve
            rej = reject
        })

        return {
            promise,
            reject: rej!,
            resolve: res!
        }
    }

    static async sleep (ms: number) {
        await new Promise(resolve => setTimeout(resolve, ms))
    }

    static async statusChangesPresent (client: SeatsioClient, eventKey: string, numStatusChanges: number) {
        const deferred = this.deferred()
        const start = new Date()

        const fetchStatusChanges = async () => {
            try {
                const statusChanges = await client.events.statusChanges(eventKey).firstPage()
                if (statusChanges.items.length === numStatusChanges) {
                    deferred.resolve(statusChanges.items)
                } else {
                    if (new Date().getTime() - start.getTime() > 10000) {
                        deferred.reject('No status changes for event ' + eventKey)
                    } else {
                        setTimeout(fetchStatusChanges, 1000)
                    }
                }
            } catch (e) {
                deferred.reject(e)
            }
        }
        fetchStatusChanges()

        return deferred.promise
    }

    static async makeDraftChart (client: SeatsioClient, chartKey: string) {
        await client.events.create(chartKey)
        await client.charts.update(chartKey, 'foo')
    }

    static testChartCategories = [
        new Category(9, 'Cat1', '#87A9CD', false),
        new Category(10, 'Cat2', '#5E42ED', false),
        new Category('string11', 'Cat3', '#5E42BB', false)
    ]

    static createUsageReportingClient () {
        const { usageReportingTestsApiUrl, usageReportingTestsSecretKey } = getConfig()
        return new SeatsioClient(new Region(usageReportingTestsApiUrl!), usageReportingTestsSecretKey!)
    }

    static isUsageReportingConfigured () {
        const { usageReportingTestsApiUrl, usageReportingTestsSecretKey } = getConfig()
        return isSet(usageReportingTestsApiUrl) && isSet(usageReportingTestsSecretKey)
    }

    static systemApiSecret () {
        return getConfig().systemApiSecret
    }
}

function isSet (value?: string) {
    return value !== undefined && value.trim() !== ''
}
