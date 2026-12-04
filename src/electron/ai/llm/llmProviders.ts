import type { AIProviderId } from "../../../types/ai/Ai"
import { getAiKey } from "../setup/aiKeys"
import { anthropicProvider } from "./providers/anthropic"
import { customProvider } from "./providers/custom"
import { googleProvider } from "./providers/google"
import { ollamaProvider } from "./providers/ollama"
import { openaiProvider } from "./providers/openai"

export const llmProviders = {
    anthropic: anthropicProvider,
    openai: openaiProvider,
    google: googleProvider,
    ollama: ollamaProvider,
    custom: customProvider
}

export function getLLMProvider(id: AIProviderId) {
    return llmProviders[id]
}

function resolveApiKey(providerId: AIProviderId) {
    const key = getAiKey(providerId)
    // local servers (ollama, and most custom endpoints) have no key
    if (!key && providerId !== "ollama" && providerId !== "custom") throw new Error("Missing API key")
    return key
}

export async function completeLLM(data: { providerId: AIProviderId; model: string; options: { systemPrompt?: string; prompt: string; jsonSchema?: any; temperature?: number; maxTokens?: number } }): Promise<{ text: string; error?: string; code?: string; retryAfter?: number }> {
    try {
        const key = resolveApiKey(data.providerId)
        const text = await llmProviders[data.providerId].complete(key, data.model, data.options)
        return { text }
    } catch (err: any) {
        return { text: "", error: err?.message, retryAfter: err?.retryAfter }
    }
}

export function fetchProviderModels(providerId: AIProviderId) {
    try {
        const key = resolveApiKey(providerId)
        return llmProviders[providerId].fetchModels(key)
    } catch (err: any) {
        return { text: "", error: err?.message }
    }
}
