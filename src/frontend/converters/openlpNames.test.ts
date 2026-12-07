import { describe, expect, it } from "vitest"
import { parseVerseName, parseVerseOrder } from "./openlpNames"

describe("parseVerseName", () => {
    it("reads type, number and part", () => {
        expect(parseVerseName("v1")).toEqual({ key: "v1", part: "", group: "verse" })
        expect(parseVerseName("c2")).toEqual({ key: "c2", part: "", group: "chorus" })
        expect(parseVerseName("p1")).toEqual({ key: "p1", part: "", group: "pre_chorus" })
        expect(parseVerseName("b1")).toEqual({ key: "b1", part: "", group: "bridge" })
        expect(parseVerseName("o1")).toEqual({ key: "o1", part: "", group: "tag" })
    })

    it("treats a letter after the number as a part of the same verse", () => {
        expect(parseVerseName("v1a")).toEqual({ key: "v1", part: "a", group: "verse" })
        expect(parseVerseName("c1d")).toEqual({ key: "c1", part: "d", group: "chorus" })
    })

    it("defaults a missing number to 1 and ignores case", () => {
        expect(parseVerseName("V")).toEqual({ key: "v1", part: "", group: "verse" })
        expect(parseVerseName("C3")).toEqual({ key: "c3", part: "", group: "chorus" })
    })

    it("understands full type words", () => {
        expect(parseVerseName("Verse 2")).toEqual({ key: "v2", part: "", group: "verse" })
        expect(parseVerseName("Pre-Chorus")).toEqual({ key: "p1", part: "", group: "pre_chorus" })
        expect(parseVerseName("Bridge 1b")).toEqual({ key: "b1", part: "b", group: "bridge" })
    })

    it("keeps unknown names as they are without a group", () => {
        expect(parseVerseName("x1")).toEqual({ key: "x1", part: "", group: "" })
        expect(parseVerseName("Special")).toEqual({ key: "special", part: "", group: "" })
        expect(parseVerseName("")).toEqual({ key: "", part: "", group: "" })
    })
})

describe("parseVerseOrder", () => {
    it("normalizes entries so they match verse names", () => {
        expect(parseVerseOrder("v1 c1  v2 c1")).toEqual(["v1", "c1", "v2", "c1"])
        expect(parseVerseOrder("v c")).toEqual(["v1", "c1"])
        expect(parseVerseOrder("v1a c1")).toEqual(["v1", "c1"])
        expect(parseVerseOrder(undefined)).toEqual([])
    })
})
