import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { SeatsioClient } from '../../src/SeatsioClient.js'
import { Region } from '../../src/Region.js'
import type { RetryClock } from '../../src/utilities/RetryClock.js'

export interface FakeReply {
    status: number
    failure?: string
    failureMessage?: string
    statusText?: string
    body?: string
    headers?: Record<string, string>
}

export type FakeServer = (config: InternalAxiosRequestConfig, requestNumber: number) => FakeReply

export function json (status: number, body: string, headers: Record<string, string> = {}): FakeReply {
    return { status, body, headers: { 'Content-Type': 'application/json', ...headers } }
}

export function rateLimited (headers: Record<string, string> = {}): FakeReply {
    return json(429, '{"errors": [{"code": "RATE_LIMIT_EXCEEDED", "message": "RATE_LIMIT_EXCEEDED"}], "requestId": "aRequestId"}', headers)
}

export function serverError (headers: Record<string, string> = {}): FakeReply {
    return json(500, '{"errors": [], "requestId": "aRequestId"}', headers)
}

export function keyStatus (reply: FakeReply, status: string): FakeReply {
    return { ...reply, headers: { ...reply.headers, 'Idempotency-Key-Status': status } }
}

export function executedServerError (): FakeReply {
    return keyStatus(serverError(), 'executed')
}

export function keyInUse (headers: Record<string, string> = {}): FakeReply {
    return json(409, '{"errors": [{"code": "IDEMPOTENCY_KEY_IN_USE", "message": "A request with this Idempotency-Key is still being processed"}], "requestId": "aRequestId"}', headers)
}

export function clientError (): FakeReply {
    return json(400, '{"errors": [{"code": "EVENT_NOT_FOUND", "message": "EVENT_NOT_FOUND"}], "requestId": "aRequestId"}')
}

export function connectionFailure (code: string): FakeReply {
    return { status: 0, failure: code }
}

export function clientTimeout (code: string): FakeReply {
    return { status: 0, failure: code, failureMessage: 'timeout of 10000ms exceeded' }
}

export const refused = () => connectionFailure('ECONNREFUSED')
export const reset = () => connectionFailure('ECONNRESET')

export function queue (...replies: FakeReply[]): FakeServer {
    return (config, requestNumber) => {
        const reply = replies[requestNumber - 1]
        if (!reply) {
            throw new Error(`Unexpected request ${requestNumber}: ${config.method} ${config.url}`)
        }
        return reply
    }
}

export class FakeClock implements RetryClock {
    sleeps: number[] = []
    time = 0
    beforeSleep = () => {}

    now () {
        return this.time
    }

    sleep (ms: number, signal?: AbortSignal): Promise<void> {
        this.beforeSleep()
        if (signal?.aborted) {
            return Promise.reject(signal.reason)
        }
        this.sleeps.push(ms)
        this.time += ms
        return Promise.resolve()
    }
}

export class FakeHttp {
    requests: InternalAxiosRequestConfig[] = []
    readonly clock = new FakeClock()
    private readonly server: FakeServer

    constructor (server: FakeServer) {
        this.server = server
    }

    client (): SeatsioClient {
        const client = new SeatsioClient(new Region('http://fake.seats.io'), 'secretKey')
        client.client.defaults.adapter = config => this.handle(config)
        client._retryClock = this.clock
        return client
    }

    sentHeader (requestNumber: number, name: string) {
        return AxiosHeaders.from(this.requests[requestNumber - 1].headers).get(name)
    }

    private handle (config: InternalAxiosRequestConfig) {
        this.requests.push(config)
        const reply = this.server(config, this.requests.length)
        if (reply.failure) {
            return Promise.reject(new AxiosError(reply.failureMessage ?? 'Connection failure ' + reply.failure, reply.failure, config, {}))
        }
        const response = {
            data: reply.body ?? '',
            status: reply.status,
            statusText: reply.statusText ?? '',
            headers: new AxiosHeaders(reply.headers ?? {}),
            config,
            request: {}
        }
        if (reply.status >= 200 && reply.status < 300) {
            return Promise.resolve(response)
        }
        return Promise.reject(new AxiosError(
            'Request failed with status code ' + reply.status,
            reply.status < 400 ? undefined : reply.status < 500 ? AxiosError.ERR_BAD_REQUEST : AxiosError.ERR_BAD_RESPONSE,
            config,
            response.request,
            response
        ))
    }
}
