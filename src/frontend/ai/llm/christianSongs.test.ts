import { beforeEach, describe, expect, it, vi } from "vitest"
import type { LyricSearchResult } from "../../../types/Main"
import { buildSongList, clearChristianVerdicts, filterChristianSongs, parseChristianNumbers } from "./christianSongs"

function song(title: string, artist: string, source: LyricSearchResult["source"] = "Genius"): LyricSearchResult {
    return { source, key: `${source}-${title}`, artist, title }
}

const songs = [song("Oceans (Where Feet May Fail)", "Hillsong United"), song("Wonderwall", "Oasis"), song("Amazing Grace", "", "Hymnal.net"), song("10,000 Reasons", "Matt Redman")]

describe("christian song filter", () => {
    beforeEach(() => clearChristianVerdicts())

    it("numbers the songs from 1 and skips an empty artist", () => {
        expect(buildSongList([songs[0], songs[2]])).toBe("1. Oceans (Where Feet May Fail) - Hillsong United\n2. Amazing Grace")
    })

    it("ignores invalid numbers from the model", () => {
        const reply = { christian: [1, 1.5, "2", 0, 99, null, 3] }
        expect([...parseChristianNumbers(reply, 3)!]).toEqual([1, 3])
        expect(parseChristianNumbers({ christian: "1" }, 3)).toBeNull()
        expect(parseChristianNumbers(null, 3)).toBeNull()
    })

    it("keeps the accepted songs and church-only sources, in order", async () => {
        // the church-only Hymnal.net song is not sent, so the model sees 3 songs
        const request = vi.fn().mockResolvedValue({ christian: [1, 3] })
        const result = await filterChristianSongs(songs, request)

        expect(request.mock.calls[0][0].prompt).toBe("1. Oceans (Where Feet May Fail) - Hillsong United\n2. Wonderwall - Oasis\n3. 10,000 Reasons - Matt Redman")
        expect(result?.map((s) => s.title)).toEqual(["Oceans (Where Feet May Fail)", "Amazing Grace", "10,000 Reasons"])
    })

    it("returns null when the model fails, so the list can be shown unfiltered", async () => {
        expect(await filterChristianSongs(songs, vi.fn().mockResolvedValue(null))).toBeNull()
        expect(await filterChristianSongs(songs, vi.fn().mockResolvedValue({ nope: [] }))).toBeNull()
    })

    it("does not ask again for songs already classified", async () => {
        const request = vi.fn().mockResolvedValue({ christian: [1] })
        await filterChristianSongs([songs[0], songs[1]], request)
        const again = await filterChristianSongs([songs[0], songs[1]], request)

        expect(request).toHaveBeenCalledTimes(1)
        expect(again?.map((s) => s.title)).toEqual(["Oceans (Where Feet May Fail)"])
    })

    it("does not call the model when every result is from a church-only source", async () => {
        const request = vi.fn()
        const result = await filterChristianSongs([songs[2]], request)

        expect(request).not.toHaveBeenCalled()
        expect(result).toHaveLength(1)
    })
})
