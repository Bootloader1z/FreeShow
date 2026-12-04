import { net } from "electron"

const BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
}

const DEFAULT_TIMEOUT = 12000

// thrown on any non-2xx response, so callers can tell "blocked" (403/429) from other failures
export class HttpError extends Error {
    status: number
    constructor(status: number, url: string) {
        super(`HTTP ${status} ${url}`)
        this.name = "HttpError"
        this.status = status
    }
}

export interface FetchOptions {
    headers?: Record<string, string>
    timeout?: number
    method?: "GET" | "POST"
    body?: string
}

export async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
    const res = await net.fetch(url, { method: options.method, body: options.body, headers: { ...BROWSER_HEADERS, ...options.headers }, signal: AbortSignal.timeout(options.timeout || DEFAULT_TIMEOUT) })
    if (!res.ok) throw new HttpError(res.status, url)
    return res.text()
}

export async function fetchJson<T = any>(url: string, options: FetchOptions = {}): Promise<T> {
    const text = await fetchText(url, { ...options, headers: { Accept: "application/json", ...options.headers } })
    return JSON.parse(text) as T
}
