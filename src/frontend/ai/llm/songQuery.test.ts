import { describe, expect, it, vi } from "vitest"
import { identifySong } from "./songQuery"

describe("identifySong", () => {
    it("returns the corrected title and artist", async () => {
        const request = vi.fn().mockResolvedValue({ title: "Amazing Grace", artist: "John Newton" })
        expect(await identifySong("amazng grace", request)).toEqual({ title: "Amazing Grace", artist: "John Newton" })
        expect(request.mock.calls[0][0].prompt).toBe("amazng grace")
    })

    it("finds the song from a lyric line", async () => {
        const request = vi.fn().mockResolvedValue({ title: "How Great Is Our God", artist: "Chris Tomlin" })
        expect((await identifySong("the splendor of a king clothed in majesty", request))?.title).toBe("How Great Is Our God")
    })

    it("returns null when the model only repeats the typed text", async () => {
        expect(await identifySong("Amazing Grace", async () => ({ title: "amazing  grace!", artist: "" }))).toBeNull()
    })

    it("keeps the same title when it brings an artist", async () => {
        expect(await identifySong("what a beautiful name", async () => ({ title: "What a Beautiful Name", artist: "Hillsong Worship" }))).toEqual({ title: "What a Beautiful Name", artist: "Hillsong Worship" })
    })

    it("returns null when the model failed or sent an unusable reply", async () => {
        expect(await identifySong("x", async () => null)).toBeNull()
        expect(await identifySong("x", async () => ({ title: 42, artist: null }))).toBeNull()
        expect(await identifySong("   ", async () => ({ title: "a", artist: "" }))).toBeNull()
    })

    it("cuts very long replies", async () => {
        const result = await identifySong("a", async () => ({ title: "t".repeat(500), artist: "" }))
        expect(result?.title.length).toBe(120)
    })
})
