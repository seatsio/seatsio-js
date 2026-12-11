import axios, { Axios, type AxiosRequestConfig, type RawAxiosRequestHeaders } from 'axios'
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
import { isUuidV4, uuidV4 } from './utilities/uuidV4.js'
import { IDEMPOTENCY_KEY_HEADER } from './utilities/idempotencyKeyHeader.js'
import { errorStatus, isRetryable, outcomeIsUnknownAfter, retryAfterMs } from './utilities/attempts.js'

const TEN_SECONDS = 10000
const MAX_RETRY_AFTER_MS = 30000
const MAX_TOTAL_RETRY_WAIT_MS = 60000
// Well inside the 10 minutes for which the server remembers an idempotency key
const RETRY_DEADLINE_MS = 5 * 60 * 1000
const SAFE_METHODS = ['get', 'head', 'options', 'trace']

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
    _retryClock: RetryClock = systemRetryClock

    private readonly region: Region
    private readonly secretKey: string
    private readonly workspaceKey: string | undefined
    private readonly extraHeaders: RawAxiosRequestHeaders
    private idempotencyKey: string | undefined

    constructor (region: Region, secretKey: string, workspaceKey: string | undefined = undefined, extraHeadersOrNull: RawAxiosRequestHeaders | null = {}) {
        const extraHeaders = extraHeadersOrNull ?? {}
        if (Object.keys(extraHeaders).some(name => name.toLowerCase() === IDEMPOTENCY_KEY_HEADER.toLowerCase())) {
            throw new Error(`Don't pass ${IDEMPOTENCY_KEY_HEADER} in extraHeaders; use withIdempotencyKey() to supply a key`)
        }
        this.region = region
        this.secretKey = secretKey
        this.workspaceKey = workspaceKey
        this.extraHeaders = extraHeaders
        this.client = axios.create(this._axiosConfig(region.url, secretKey, workspaceKey, extraHeaders))

        this._setupIdempotencyKeyInterceptor()
        this._setupRequestListenerInterceptors()
        this.setMaxRetries(5)
        this.client.interceptors.response.use((response: any) => response, retryInterceptor(this.client, () => this._retryClock))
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

    _setupIdempotencyKeyInterceptor () {
        this.client.interceptors.request.use((config: any) => {
            config.__callStartedAt ??= this._retryClock.now()
            if (!config.__retryCount) {
                config.__requestData = config.data
            }
            if (!SAFE_METHODS.includes(config.method?.toLowerCase())) {
                // Only the retry interceptor may resend a write, so a redirect is an error rather than something to follow
                config.maxRedirects = 0
                if (!config.headers.has(IDEMPOTENCY_KEY_HEADER)) {
                    config.headers.set(IDEMPOTENCY_KEY_HEADER, this.idempotencyKey ?? uuidV4())
                }
            }
            return config
        })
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

    withIdempotencyKey (idempotencyKey: string): SeatsioClient {
        if (!isUuidV4(idempotencyKey)) {
            throw new Error(`Idempotency key ${idempotencyKey} is not a v4 UUID`)
        }
        const client = new SeatsioClient(this.region, this.secretKey, this.workspaceKey, this.extraHeaders)
        client.idempotencyKey = idempotencyKey
        client.setMaxRetries((this.client as any).maxRetries)
        client.requestListener = this.requestListener
        client._retryClock = this._retryClock
        Object.assign(client.client.defaults, this.client.defaults, { headers: copyOfHeaders(this.client.defaults.headers) })
        return client
    }

    setMaxRetries (maxRetries: number) {
        // @ts-ignore
        this.client.maxRetries = maxRetries
        return this
    }
}

// Errors this interceptor gave up on. A retry's rejection passes through the interceptor of every earlier attempt too.
const finalErrors = new WeakSet<object>()

/**
 * Retries a request that was never sent, whose response was lost, or that got a 429, a 5xx or a 409
 * IDEMPOTENCY_KEY_IN_USE. A retry resends the same config, so a write keeps its idempotency key. Rejects with the
 * last attempt's error, whose config says in __outcomeIsUnknown whether a write may or may not have run.
 */
function retryInterceptor (axios: any, clock: () => RetryClock) {
    return async (error: any) => {
        if (!error?.isAxiosError || !error.config || finalErrors.has(error)) {
            throw error
        }
        const config = error.config
        config.__outcomeIsUnknown = outcomeIsUnknownAfter(error, config.__outcomeIsUnknown === true)
        if (!isRetryable(error) || !await waitBeforeRetry(error, axios.maxRetries, clock())) {
            finalErrors.add(error)
            throw error
        }
        return axios.request({ ...config, data: config.__requestData })
    }
}

async function waitBeforeRetry (error: any, maxRetries: number, clock: RetryClock): Promise<boolean> {
    const config = error.config
    const retryCount = config.__retryCount || 0
    const waited = config.__retryWaitMs || 0
    const remaining = MAX_TOTAL_RETRY_WAIT_MS - waited
    if (retryCount >= maxRetries || remaining <= 0) {
        return false
    }

    const backoff = Math.pow(2, retryCount + 2) * 100
    const jittered = backoff / 2 + Math.floor(Math.random() * (backoff / 2 + 1))
    const retryAfter = errorStatus(error) === undefined ? 0 : retryAfterMs(error.response)
    if (retryAfter > MAX_RETRY_AFTER_MS || retryAfter > remaining) {
        return false
    }
    const wait = Math.min(Math.max(jittered, retryAfter), remaining)
    const callStartedAt = config.__callStartedAt ?? clock.now()
    if (clock.now() + wait > callStartedAt + RETRY_DEADLINE_MS) {
        return false
    }

    const cancellation = cancellationOf(config)
    try {
        await clock.sleep(wait, cancellation.signal)
    } catch {
        return false
    } finally {
        cancellation.release()
    }
    config.__retryCount = retryCount + 1
    config.__retryWaitMs = waited + wait
    return true
}

function cancellationOf (config: any): { signal?: AbortSignal, release: () => void } {
    const token = config.cancelToken
    if (!token) {
        return { signal: config.signal, release: () => {} }
    }
    const controller = new AbortController()
    const abort = (reason: any) => controller.abort(reason)
    const abortWithSignalReason = () => abort(config.signal.reason)
    token.subscribe(abort)
    if (config.signal?.aborted) {
        abortWithSignalReason()
    } else {
        config.signal?.addEventListener('abort', abortWithSignalReason, { once: true })
    }
    return {
        signal: controller.signal,
        release: () => {
            token.unsubscribe(abort)
            config.signal?.removeEventListener('abort', abortWithSignalReason)
        }
    }
}

function copyOfHeaders (headers: any) {
    const copy: any = {}
    for (const [name, value] of Object.entries(headers)) {
        copy[name] = value !== null && typeof value === 'object' ? { ...value } : value
    }
    return copy
}
