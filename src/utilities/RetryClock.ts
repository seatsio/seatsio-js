export interface RetryClock {
    sleep (ms: number, signal?: AbortSignal): Promise<void>
}

export const systemRetryClock: RetryClock = {
    sleep: (ms, signal) => new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
            reject(signal.reason)
            return
        }
        const onAbort = () => {
            clearTimeout(timer)
            reject(signal?.reason)
        }
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', onAbort)
            resolve()
        }, ms)
        signal?.addEventListener('abort', onAbort, { once: true })
    })
}
