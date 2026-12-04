import type { AIProviderId } from "../../../types/ai/Ai"
import { getStoreValue, setStoreValue } from "../../data/store"
import { getCustomBaseUrl, normalizeBaseUrl, saveCustomBaseUrl } from "../llm/customEndpoint"
import { getLLMProvider } from "../llm/llmProviders"

export function getAiKey(providerId: AIProviderId): string {
    const secrets = getStoreValue({ file: "ACCESS", key: "secrets" }) || {}
    return secrets.aiProviders?.[providerId] || ""
}

function saveKey(providerId: AIProviderId, key: string) {
    const secrets = getStoreValue({ file: "ACCESS", key: "secrets" }) || {}
    const aiProviders = { ...(secrets.aiProviders || {}) }

    if (key) aiProviders[providerId] = key
    else delete aiProviders[providerId]

    setStoreValue({ file: "ACCESS", key: "secrets", value: { ...secrets, aiProviders } })
}

/**
 * Connects the user's own OpenAI-compatible server. An empty key keeps the saved one (the field is cleared after connecting),
 * and the old address is put back if the new one does not work.
 */
export async function connectCustomEndpoint(data: { url: string; key: string }): Promise<{ ok: true } | { ok: false; error: string }> {
    const baseUrl = normalizeBaseUrl(data.url)
    if (!baseUrl) return { ok: false, error: "Invalid address. Use https, or http for this computer, the local network or Tailscale." }

    const key = data.key.trim() || getAiKey("custom")
    const previousUrl = getCustomBaseUrl()
    saveCustomBaseUrl(baseUrl)

    const result = await getLLMProvider("custom").testConnection(key, "")
    if ("error" in result) {
        saveCustomBaseUrl(previousUrl)
        return { ok: false, error: result.error }
    }

    saveKey("custom", key)
    return { ok: true }
}

export async function setAiKey(data: { providerId: AIProviderId; key: string }) {
    // test key before saving it
    const result = await getLLMProvider(data.providerId).testConnection(data.key, "")
    if ("error" in result) return false

    saveKey(data.providerId, data.key)
    return true
}
