import type { LLMCompletionOptions } from "../../../../types/ai/Ai"
import { fetchRequest } from "../../../utils/requests"
import { getCustomBaseUrl } from "../customEndpoint"
import { APIModel, buildMessages, type ModelOption } from "./APIProvider"

const CUSTOM_TIMEOUT = 30000

// models that think out loud wrap it in <think>, and many servers wrap JSON in a code fence
export function extractJson(text: string): string {
    const cleaned = (text || "")
        .replace(/<think>[\s\S]*?<\/think>/gi, "")
        .replace(/```(?:json)?/gi, "")
        .trim()

    const tryParse = (value: string) => {
        try {
            JSON.parse(value)
            return true
        } catch {
            return false
        }
    }

    if (tryParse(cleaned)) return cleaned

    const start = cleaned.indexOf("{")
    const end = cleaned.lastIndexOf("}")
    const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : ""
    return slice && tryParse(slice) ? slice : cleaned
}

function schemaInstruction(schema: any) {
    return `Respond with only a JSON object that follows this JSON schema, with no other text:\n${JSON.stringify(schema)}`
}

class CustomProvider extends APIModel {
    readonly id = "custom"
    // a custom server has no known default, the user picks one
    readonly fallbackModel = ""
    override readonly REQUEST_TIMEOUT = CUSTOM_TIMEOUT

    // the key is optional: local servers usually have none
    private getHeaders(apiKey: string) {
        return { "content-type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) }
    }

    async fetchModels(apiKey: string): Promise<ModelOption[]> {
        const base = getCustomBaseUrl()
        if (!base) return []

        try {
            const { data } = await fetchRequest(`${base}/models`, { headers: this.getHeaders(apiKey), timeout: this.REQUEST_TIMEOUT })
            const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : Array.isArray(data) ? data : []
            return list
                .map((m: any) => (typeof m === "string" ? m : m?.id || m?.name))
                .filter((id: unknown): id is string => typeof id === "string" && !!id)
                .map((id: string) => ({ id, name: id }))
                .sort((a: ModelOption, b: ModelOption) => a.id.localeCompare(b.id))
        } catch {
            return []
        }
    }

    async testConnection(apiKey: string, _model: string) {
        const base = getCustomBaseUrl()
        if (!base) return { ok: false as const, error: "No endpoint URL set" }

        try {
            await fetchRequest(`${base}/models`, { headers: this.getHeaders(apiKey), timeout: this.REQUEST_TIMEOUT })
            return { ok: true as const }
        } catch (err: any) {
            const status = err?.response?.status
            // the server is there but does not list its models: the user types the model name
            if (status === 404 || status === 405 || status === 501) return { ok: true as const }
            return { ok: false as const, error: this.toLLMError(err).message }
        }
    }

    async complete(apiKey: string, model: string, options: LLMCompletionOptions): Promise<string> {
        const base = getCustomBaseUrl()
        if (!base) throw new Error("No endpoint URL set")
        // nothing saved yet: use the first listed model, which is the one the settings dropdown shows as selected
        if (!model) model = (await this.fetchModels(apiKey))[0]?.id || ""
        if (!model) throw new Error("No model selected. Pick one in Settings > Smart > LLM")

        const request = async (schemaMode: "strict" | "json_object" | "prompt" | "none") => {
            const body: any = { model, temperature: options.temperature ?? 0, max_tokens: options.maxTokens ?? 1024 }

            if (schemaMode === "strict") {
                body.messages = buildMessages(options)
                body.response_format = { type: "json_schema", json_schema: { name: "response_schema", strict: true, schema: options.jsonSchema } }
            } else if (schemaMode === "json_object" || schemaMode === "prompt") {
                // servers without json_schema support: describe the shape in the prompt instead
                body.messages = buildMessages({ ...options, systemPrompt: [options.systemPrompt, schemaInstruction(options.jsonSchema)].filter(Boolean).join("\n\n") })
                if (schemaMode === "json_object") body.response_format = { type: "json_object" }
            } else {
                body.messages = buildMessages(options)
            }

            const { data } = await fetchRequest(`${base}/chat/completions`, { method: "POST", body, headers: this.getHeaders(apiKey), timeout: this.REQUEST_TIMEOUT, signal: options.signal })
            const choice = data?.choices?.[0]
            if (choice?.finish_reason === "length") throw new Error("Response was cut off at the token limit")

            const content = choice?.message?.content
            const text = Array.isArray(content) ? content.map((part: any) => part?.text || "").join("") : content || ""
            return options.jsonSchema ? extractJson(text) : text
        }

        // from the most precise request to the most compatible one: a server that rejects a field answers 400/422
        const modes: ("strict" | "json_object" | "prompt" | "none")[] = options.jsonSchema ? ["strict", "json_object", "prompt"] : ["none"]
        let lastError: unknown
        for (const mode of modes) {
            try {
                return await request(mode)
            } catch (err: any) {
                lastError = err
                const status = err?.response?.status
                if (status !== 400 && status !== 422) break
            }
        }

        throw this.toLLMError(lastError)
    }
}

export const customProvider = new CustomProvider()
