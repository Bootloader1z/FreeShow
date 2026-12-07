import { describe, expect, it } from "vitest"
import { creditedNames, fillBlankMeta, findSameSong, isSameSong, namesAgree } from "./webMatch"

describe("namesAgree", () => {
    it("accepts the same person written differently", () => {
        expect(namesAgree("Isaac Watts", "Watts, Isaac")).toBe(true)
        expect(namesAgree("W. H. Monk", "William Henry Monk")).toBe(true)
        expect(namesAgree("Brian Doerksen", "Doerksen")).toBe(true)
    })
    it("rejects different people and empty names", () => {
        expect(namesAgree("W. H. Monk", "Ella Fitzgerald")).toBe(false)
        expect(namesAgree("", "Ella Fitzgerald")).toBe(false)
    })
})

describe("creditedNames", () => {
    it("splits credits and drops unknown authors", () => {
        expect(creditedNames({ author: "Isaac Watts & Lowell Mason" })).toEqual(["isaac watts", "lowell mason"])
        expect(creditedNames({ author: "Author Unknown" })).toEqual([])
    })
})

describe("isSameSong", () => {
    const show = { name: "Abide With Me", meta: { author: "W. H. Monk" } }

    it("rejects an exact title by a different artist", () => {
        expect(isSameSong(show, { title: "Abide With Me", artist: "Ella Fitzgerald" })).toBe(false)
    })
    it("accepts an exact title with an agreeing artist", () => {
        expect(isSameSong({ name: "'Di Mag-iisa", meta: { author: "Musikatha" } }, { title: "'Di Mag-iisa", artist: "Musikatha" })).toBe(true)
    })
    it("rejects when the show has no credited author", () => {
        expect(isSameSong({ name: "A New Commandment", meta: { author: "Author Unknown" } }, { title: "A New Commandment", artist: "Brian Doerksen" })).toBe(false)
    })
    it("rejects a different title", () => {
        expect(isSameSong({ name: "Amazing Grace", meta: { author: "John Newton" } }, { title: "Amazing Grace (My Chains Are Gone)", artist: "John Newton" })).toBe(false)
    })
})

describe("findSameSong", () => {
    it("returns the first agreeing result", () => {
        const results = [
            { title: "Abide With Me", artist: "Ella Fitzgerald" },
            { title: "Abide With Me", artist: "William Henry Monk" }
        ]
        expect(findSameSong({ name: "Abide With Me", meta: { author: "Monk" } }, results)).toEqual(results[1])
    })
})

describe("fillBlankMeta", () => {
    it("fills blanks and keeps existing values", () => {
        const meta: { [key: string]: string | undefined } = { author: "Monk", artist: "" }
        const filled = fillBlankMeta(meta, { author: "Someone Else", artist: "Choir" })
        expect(filled).toEqual(["artist"])
        expect(meta).toEqual({ author: "Monk", artist: "Choir" })
    })
})
