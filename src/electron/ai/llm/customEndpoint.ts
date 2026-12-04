import { getStoreValue, setStoreValue } from "../../data/store"

// the user's own OpenAI-compatible server (LM Studio, OpenRouter, Groq, vLLM, a remote Ollama...)

// this computer, the local network, and Tailscale (its traffic is already encrypted by the VPN tunnel)
function isLocalHost(hostname: string) {
    if (hostname === "localhost" || hostname === "[::1]" || hostname.endsWith(".local") || hostname.endsWith(".ts.net")) return true
    // Tailscale IPv6 range fd7a:115c:a1e0::/48
    if (/^\[fd7a:115c:a1e0:/i.test(hostname)) return true

    const ip = hostname.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/)
    if (!ip) return false
    const [a, b] = [Number(ip[1]), Number(ip[2])]
    // 100.64.0.0/10 is the Tailscale (CGNAT) range
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127)
}

/**
 * Returns the cleaned base URL (e.g. "https://api.groq.com/openai/v1"), or null when it is not acceptable.
 * Plain http is only allowed for this computer and the local network, so keys and song titles never cross the internet unencrypted.
 */
export function normalizeBaseUrl(input: string): string | null {
    let url: URL
    try {
        url = new URL((input || "").trim())
    } catch {
        return null
    }

    if (url.username || url.password) return null
    if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalHost(url.hostname))) return null

    const path = url.pathname.replace(/\/+$/, "").replace(/\/(chat\/completions|models)$/, "")
    return url.origin + path
}

function getSecrets() {
    return getStoreValue({ file: "ACCESS", key: "secrets" }) || {}
}

export function getCustomBaseUrl(): string {
    return getSecrets().aiCustomBaseUrl || ""
}

export function saveCustomBaseUrl(url: string) {
    const { aiCustomBaseUrl, ...secrets } = getSecrets()
    setStoreValue({ file: "ACCESS", key: "secrets", value: url ? { ...secrets, aiCustomBaseUrl: url } : secrets })
}
