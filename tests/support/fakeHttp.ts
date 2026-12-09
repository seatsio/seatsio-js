import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { SeatsioClient } from '../../src/SeatsioClient.js'
import { Region } from '../../src/Region.js'
import type { RetryClock } from '../../src/utilities/RetryClock.js'

export interface FakeReply {
    status: number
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
    beforeSleep = () => {}

    sleep (ms: number, signal?: AbortSignal): Promise<void> {
        this.beforeSleep()
        if (signal?.aborted) {
            return Promise.reject(signal.reason)
        }
        this.sleeps.push(ms)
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
            reply.status < 500 ? AxiosError.ERR_BAD_REQUEST : AxiosError.ERR_BAD_RESPONSE,
            config,
            response.request,
            response
        ))
    }
}
