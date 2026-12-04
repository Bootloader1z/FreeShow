import { beforeEach, describe, expect, it, vi } from "vitest"

const fetchRequest = vi.fn()
vi.mock("../../../utils/requests", () => ({ fetchRequest: (...args: any[]) => fetchRequest(...args) }))

const LOCAL_URL = "http://localhost:1234/v1"
let stored: Record<string, string> = {}
vi.mock("../../../data/store", () => ({
    getStoreValue: () => stored,
    setStoreValue: (data: { value: Record<string, string> }) => {
        stored = data.value
    }
}))

const SCHEMA = { type: "object", properties: { christian: { type: "array", items: { type: "integer" } } } }
const reply = (content: string, finish_reason = "stop") => ({ data: { choices: [{ message: { content }, finish_reason }] } })
const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { response: { status, data: {} } })

beforeEach(() => {
    fetchRequest.mockReset()
    stored = { aiCustomBaseUrl: LOCAL_URL }
})

describe("normalizeBaseUrl", () => {
    it("accepts https anywhere and http only on this computer or the local network", async () => {
        const { normalizeBaseUrl } = await import("../customEndpoint")
        expect(normalizeBaseUrl("https://api.groq.com/openai/v1/")).toBe("https://api.groq.com/openai/v1")
        expect(normalizeBaseUrl("http://localhost:11434/v1")).toBe("http://localhost:11434/v1")
        expect(normalizeBaseUrl("http://192.168.1.20:8000/v1")).toBe("http://192.168.1.20:8000/v1")
        expect(normalizeBaseUrl("http://172.20.0.5/v1")).toBe("http://172.20.0.5/v1")
        // Tailscale: 100.64.0.0/10, MagicDNS names and the IPv6 range
        expect(normalizeBaseUrl("http://100.101.102.103:8000/v1")).toBe("http://100.101.102.103:8000/v1")
        expect(normalizeBaseUrl("http://100.64.0.1/v1")).toBe("http://100.64.0.1/v1")
        expect(normalizeBaseUrl("http://my-server.tail1234.ts.net:1234/v1")).toBe("http://my-server.tail1234.ts.net:1234/v1")
        expect(normalizeBaseUrl("http://[fd7a:115c:a1e0::1]:8000/v1")).toBe("http://[fd7a:115c:a1e0::1]:8000/v1")
        expect(normalizeBaseUrl("http://100.128.0.1/v1")).toBeNull()
        expect(normalizeBaseUrl("http://100.63.255.1/v1")).toBeNull()
        expect(normalizeBaseUrl("http://api.example.com/v1")).toBeNull()
        expect(normalizeBaseUrl("http://172.40.0.5/v1")).toBeNull()
    })

    it("rejects other schemes, credentials in the URL and garbage", async () => {
        const { normalizeBaseUrl } = await import("../customEndpoint")
        expect(normalizeBaseUrl("ftp://localhost/v1")).toBeNull()
        expect(normalizeBaseUrl("https://user:pass@api.example.com/v1")).toBeNull()
        expect(normalizeBaseUrl("not a url")).toBeNull()
        expect(normalizeBaseUrl("")).toBeNull()
    })

    it("drops a pasted endpoint path", async () => {
        const { normalizeBaseUrl } = await import("../customEndpoint")
        expect(normalizeBaseUrl("https://openrouter.ai/api/v1/chat/completions")).toBe("https://openrouter.ai/api/v1")
        expect(normalizeBaseUrl("https://openrouter.ai/api/v1/models")).toBe("https://openrouter.ai/api/v1")
    })
})

describe("extractJson", () => {
    it("handles code fences, thinking blocks and surrounding text", async () => {
        const { extractJson } = await import("./custom")
        expect(extractJson('```json\n{"a":1}\n```')).toBe('{"a":1}')
        expect(extractJson('<think>hmm {x}</think>{"a":1}')).toBe('{"a":1}')
        expect(extractJson('Sure! Here it is: {"a":1} Hope that helps')).toBe('{"a":1}')
        expect(extractJson("not json")).toBe("not json")
    })
})

describe("custom provider", () => {
    it("sends the key as a Bearer header only when there is one", async () => {
        const { customProvider } = await import("./custom")
        fetchRequest.mockResolvedValue(reply("hi"))

        await customProvider.complete("", "m", { prompt: "p" })
        expect(fetchRequest.mock.calls[0][1].headers.Authorization).toBeUndefined()

        await customProvider.complete("sk-1", "m", { prompt: "p" })
        expect(fetchRequest.mock.calls[1][1].headers.Authorization).toBe("Bearer sk-1")
        expect(fetchRequest.mock.calls[1][0]).toBe("http://localhost:1234/v1/chat/completions")
    })

    it("uses json_schema first and falls back for servers that reject it", async () => {
        const { customProvider } = await import("./custom")
        fetchRequest.mockRejectedValueOnce(httpError(400)).mockRejectedValueOnce(httpError(400)).mockResolvedValueOnce(reply('```json\n{"christian":[1,2]}\n```'))

        const text = await customProvider.complete("", "m", { prompt: "1. A", jsonSchema: SCHEMA })
        expect(JSON.parse(text)).toEqual({ christian: [1, 2] })

        const bodies = fetchRequest.mock.calls.map((call) => call[1].body)
        expect(bodies[0].response_format.type).toBe("json_schema")
        expect(bodies[1].response_format.type).toBe("json_object")
        expect(bodies[2].response_format).toBeUndefined()
        // the last attempt describes the schema in the prompt
        expect(bodies[2].messages[0].content).toContain("JSON schema")
    })

    it("does not retry other errors", async () => {
        const { customProvider } = await import("./custom")
        fetchRequest.mockRejectedValue(httpError(401))

        await expect(customProvider.complete("bad", "m", { prompt: "p", jsonSchema: SCHEMA })).rejects.toThrow("Invalid API key")
        expect(fetchRequest).toHaveBeenCalledTimes(1)
    })

    it("uses the first listed model when none is saved, and fails clearly when the server lists none", async () => {
        const { customProvider } = await import("./custom")
        fetchRequest.mockResolvedValueOnce({ data: { data: [{ id: "zeta" }, { id: "alpha" }] } }).mockResolvedValueOnce(reply("ok"))

        expect(await customProvider.complete("", "", { prompt: "p" })).toBe("ok")
        expect(fetchRequest.mock.calls[1][1].body.model).toBe("alpha")

        fetchRequest.mockRejectedValueOnce(httpError(500))
        await expect(customProvider.complete("", "", { prompt: "p" })).rejects.toThrow("No model selected")
    })

    it("needs an endpoint", async () => {
        const { customProvider } = await import("./custom")
        stored = {}
        await expect(customProvider.complete("", "m", { prompt: "p" })).rejects.toThrow("No endpoint URL set")
    })

    it("lists models from /models in the common shapes", async () => {
        const { customProvider } = await import("./custom")
        fetchRequest.mockResolvedValueOnce({ data: { data: [{ id: "b" }, { id: "a" }] } })
        expect((await customProvider.fetchModels("")).map((m) => m.id)).toEqual(["a", "b"])

        fetchRequest.mockResolvedValueOnce({ data: ["x", "y"] })
        expect((await customProvider.fetchModels("")).map((m) => m.id)).toEqual(["x", "y"])

        fetchRequest.mockRejectedValueOnce(httpError(500))
        expect(await customProvider.fetchModels("")).toEqual([])
    })

    it("accepts a server that has no /models endpoint, but not a wrong key", async () => {
        const { customProvider } = await import("./custom")
        fetchRequest.mockRejectedValueOnce(httpError(404))
        expect(await customProvider.testConnection("", "")).toEqual({ ok: true })

        fetchRequest.mockRejectedValueOnce(httpError(401))
        expect(await customProvider.testConnection("bad", "")).toEqual({ ok: false, error: "Invalid API key" })
    })
})

describe("connectCustomEndpoint", () => {
    it("saves the address and key when the server answers, and says why when it does not", async () => {
        stored = { aiCustomBaseUrl: "https://old.example.com/v1" }
        const { connectCustomEndpoint } = await import("../../setup/aiKeys")

        fetchRequest.mockRejectedValueOnce(httpError(401))
        expect(await connectCustomEndpoint({ url: "https://new.example.com/v1", key: "bad" })).toEqual({ ok: false, error: "Invalid API key" })
        expect(stored.aiCustomBaseUrl).toBe("https://old.example.com/v1")
        expect(stored.aiProviders).toBeUndefined()

        fetchRequest.mockResolvedValueOnce({ data: { data: [] } })
        expect(await connectCustomEndpoint({ url: "https://new.example.com/v1", key: "good" })).toEqual({ ok: true })
        expect(stored.aiCustomBaseUrl).toBe("https://new.example.com/v1")
        expect((stored as any).aiProviders.custom).toBe("good")
    })

    it("keeps using the saved key when the key field is left empty", async () => {
        stored = { aiCustomBaseUrl: "http://100.71.51.1:8000/v1", aiProviders: { custom: "saved-key" } } as any
        const { connectCustomEndpoint } = await import("../../setup/aiKeys")
        fetchRequest.mockResolvedValue({ data: { data: [] } })

        expect(await connectCustomEndpoint({ url: "http://100.71.51.1:8000/v1", key: "" })).toEqual({ ok: true })
        expect(fetchRequest.mock.calls[0][1].headers.Authorization).toBe("Bearer saved-key")
        expect((stored as any).aiProviders.custom).toBe("saved-key")
    })

    it("refuses an unsafe address without calling it", async () => {
        const { connectCustomEndpoint } = await import("../../setup/aiKeys")
        const result = await connectCustomEndpoint({ url: "http://api.example.com/v1", key: "" })
        expect(result.ok).toBe(false)
        expect(fetchRequest).not.toHaveBeenCalled()
    })
})
