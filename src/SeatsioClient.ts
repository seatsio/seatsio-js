import axios, { Axios, AxiosHeaders, type AxiosRequestConfig, type RawAxiosRequestHeaders } from 'axios'
import { Accounts } from './Accounts/Accounts.js'
import { Charts } from './Charts/Charts.js'
import { errorResponseHandler } from './errorInterceptor.js'
import { EventLog } from './EventLog/EventLog.js'
import { Events } from './Events/Events.js'
import { HoldTokens } from './HoldTokens/HoldTokens.js'
import { Region } from './Region.js'
import { ChartReports } from './Reports/ChartReports.js'
import { EventReports } from './Reports/EventReports.js'
import { UsageReports } from './Reports/UsageReports.js'
import { Seasons } from './Seasons/Seasons.js'
import { TicketBuyers } from './TicketBuyers/TicketBuyers.js'
import { Workspaces } from './Workspaces/Workspaces.js'
import { type RetryClock, systemRetryClock } from './utilities/RetryClock.js'

const TEN_SECONDS = 10000
const MAX_RETRY_AFTER_MS = 30000

export class SeatsioClient {
    accounts: Accounts
    chartReports: ChartReports
    charts: Charts
    client: Axios
    errInterceptor: number
    eventReports: EventReports
    events: Events
    holdTokens: HoldTokens
    requestListener: any
    seasons: Seasons
    usageReports: UsageReports
    workspaces: Workspaces
    eventLog: EventLog
    ticketBuyers: TicketBuyers
    /** @internal Lets tests replace the waits between retries. */
    _retryClock: RetryClock = systemRetryClock

    constructor (region: Region, secretKey: string, workspaceKey: string | undefined = undefined, extraHeaders: RawAxiosRequestHeaders = {}) {
        this.client = axios.create(this._axiosConfig(region.url, secretKey, workspaceKey, extraHeaders))

        this._setupRequestListenerInterceptors()
        this.setMaxRetries(5)
        this.client.interceptors.response.use((response: any) => response, exponentialBackoffInterceptor(this.client, () => this._retryClock))
        this.errInterceptor = this.client.interceptors.response.use((response: any) => response, errorResponseHandler)

        this.charts = new Charts(this.client)
        this.events = new Events(this.client)
        this.workspaces = new Workspaces(this.client)
        this.holdTokens = new HoldTokens(this.client)
        this.accounts = new Accounts(this.client)
        this.chartReports = new ChartReports(this.client)
        this.eventReports = new EventReports(this.client)
        this.usageReports = new UsageReports(this.client)
        this.seasons = new Seasons(this.client, this)
        this.eventLog = new EventLog(this.client, this)
        this.ticketBuyers = new TicketBuyers(this.client, this)
    }

    _axiosConfig (baseUrl: string, secretKey: string, workspaceKey: string | undefined, extraHeaders: RawAxiosRequestHeaders) {
        const headers: RawAxiosRequestHeaders = {
            ...extraHeaders,
            'X-Client-Lib': 'js',
            ...(workspaceKey ? { 'X-Workspace-Key': workspaceKey } : {})
        }

        const config: AxiosRequestConfig = {
            baseURL: baseUrl,
            auth: {
                username: secretKey,
                password: ''
            },
            headers,
            timeout: TEN_SECONDS,
            paramsSerializer: {
                indexes: null
            }
        }

        return config
    }

    _setupRequestListenerInterceptors () {
        this.client.interceptors.request.use((config: any) => {
            if (this.requestListener) {
                config.listener = this.requestListener()
                config.listener.onRequestStarted()
            }
            return config
        })

        this.client.interceptors.response.use(
            (response: any) => {
                if (response.config.listener) {
                    response.config.listener.onRequestEnded()
                }
                return response
            },
            (response: any) => {
                if (response.config.listener) {
                    response.config.listener.onRequestEnded()
                }
                return Promise.reject(response)
            }
        )
    }

    setRequestListener (requestListener: any) {
        this.requestListener = requestListener
        return this
    }

    setMaxRetries (maxRetries: number) {
        // @ts-ignore
        this.client.maxRetries = maxRetries
        return this
    }
}

function exponentialBackoffInterceptor (axios: any, clock: () => RetryClock) {
    return async (error: any) => {
        if (error.response?.status !== 429) {
            throw error
        }

        const config = error.config
        if (!config) {
            throw error
        }

        const retryCount = config.__retryCount || 0
        if (retryCount >= axios.maxRetries) {
            throw error
        }

        const backoff = Math.pow(2, retryCount + 2) * 100
        const jittered = backoff / 2 + Math.floor(Math.random() * (backoff / 2 + 1))
        try {
            await clock().sleep(Math.max(jittered, retryAfterMs(error.response)), config.signal)
        } catch {
            throw error
        }
        config.__retryCount = retryCount + 1
        return axios.request(config)
    }
}

function retryAfterMs (response: any) {
    const value = AxiosHeaders.from(response.headers ?? {}).get('Retry-After')
    if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) {
        return 0
    }
    return Math.min(Number(value.trim()) * 1000, MAX_RETRY_AFTER_MS)
}
