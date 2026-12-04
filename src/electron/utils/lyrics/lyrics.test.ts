import { beforeEach, describe, expect, it, vi } from "vitest"

const fetchMock = vi.fn()
vi.mock("electron", () => ({ net: { fetch: (...args: any[]) => fetchMock(...args) } }))

// secrets store used by the Genius credentials
let secrets: Record<string, string> = {}
vi.mock("../../data/store", () => ({
    getStoreValue: () => secrets,
    setStoreValue: (data: { value: Record<string, string> }) => {
        secrets = data.value
    }
}))

function respond(body: string, status = 200) {
    return { ok: status >= 200 && status < 300, status, text: async () => body }
}

// routes by url substring; unmatched urls answer 404
function routes(table: Record<string, string | { status: number; body?: string }>) {
    fetchMock.mockImplementation(async (url: string) => {
        const hit = Object.keys(table).find((key) => url.includes(key))
        if (!hit) return respond("", 404)
        const value = table[hit]
        return typeof value === "string" ? respond(value) : respond(value.body || "", value.status)
    })
}

const HYMNAL_SEARCH = `
<div class="results"><div class="hn-sr__list">
  <a class="hn-sr__item" href="/en/hymn/h/313">
    <span class="hn-sr__bookcol">Hymns<strong>313</strong></span>
    <span class="hn-sr__body"><span class="hn-sr__t"><mark>Amazing</mark> <mark>Grace</mark></span></span>
  </a>
</div></div>`

const HYMNAL_HYMN = `
<div class="lyrics" lang="en"><article class="js-stanzas">
  <div data-type="verse" class="verse ">
    <div class="verse-num"><span>1</span></div>
    <div class="text-container">Amazing grace! how sweet the sound,<br/><span class="hn-ln-in" aria-hidden="true"></span>That saved&#8288; a wretch like me!</div>
    <div class="chord-container hidden"><div class="line">chords that must not leak</div></div>
  </div>
  <div data-type="chorus" class="chorus ">
    <div class="text-container">Praise God, praise God</div>
  </div>
</article></div>`

const LRCLIB = JSON.stringify([
    { id: 1, trackName: "How Great Is Our God", artistName: "Chris Tomlin", instrumental: false, plainLyrics: "The splendour of a King" },
    { id: 2, trackName: "How Great Is Our God", artistName: "Chris Tomlin", instrumental: false, plainLyrics: "The splendour of a King" },
    { id: 3, trackName: "How Great Is Our God", artistName: "Passion", instrumental: false, plainLyrics: "The splendour of a King" },
    { id: 4, trackName: "How Great Is Our God (Karaoke)", artistName: "Karaoke", instrumental: true, plainLyrics: null }
])

beforeEach(() => {
    secrets = {}
    fetchMock.mockReset()
    vi.resetModules()
})

describe("text helpers", () => {
    it("normalizes accents and punctuation", async () => {
        const { normalize } = await import("./text")
        expect(normalize("  Cómo Es Grande Él!! ")).toBe("como es grande el")
    })

    it("scores an exact title above a partial one", async () => {
        const { scoreResult } = await import("./text")
        const query = { artist: "", title: "amazing grace" }
        const exact = scoreResult(query, { source: "LRCLIB", key: "1", artist: "A", title: "Amazing Grace" })
        const partial = scoreResult(query, { source: "LRCLIB", key: "2", artist: "A", title: "Grace" })
        const none = scoreResult(query, { source: "LRCLIB", key: "3", artist: "A", title: "Other Song" })
        expect(exact).toBeGreaterThan(partial)
        expect(partial).toBeGreaterThan(none)
        expect(none).toBe(0)
    })

    it("parses quoted csv fields", async () => {
        const { csvToArray } = await import("./text")
        expect(csvToArray('a,"b, c",d\n1,2,3', ",")).toEqual([
            ["a", "b, c", "d"],
            ["1", "2", "3"]
        ])
    })
})

describe("hymnal.net provider", () => {
    it("parses search results", async () => {
        routes({ "hymnal.net/en/search": HYMNAL_SEARCH })
        const { hymnalNet } = await import("./providers/hymnalNet")
        const results = await hymnalNet.search({ artist: "", title: "amazing grace" })
        expect(results).toEqual([{ source: "Hymnal.net", key: "/en/hymn/h/313", artist: "Hymns313", title: "Amazing Grace", originalQuery: "amazing grace" }])
    })

    it("extracts verse and chorus text without chords", async () => {
        routes({ "/en/hymn/h/313": HYMNAL_HYMN })
        const { hymnalNet } = await import("./providers/hymnalNet")
        const lyrics = await hymnalNet.get({ source: "Hymnal.net", key: "/en/hymn/h/313", artist: "", title: "" })
        expect(lyrics).toBe("Amazing grace! how sweet the sound,\nThat saved a wretch like me!\n\n[Chorus]\nPraise God, praise God")
        expect(lyrics).not.toContain("chords")
    })
})

describe("lrclib provider", () => {
    it("drops instrumentals and duplicate uploads", async () => {
        routes({ "lrclib.net/api/search": LRCLIB })
        const { lrclib } = await import("./providers/lrclib")
        const results = await lrclib.search({ artist: "", title: "how great is our god" })
        expect(results.map((a) => `${a.artist}|${a.key}`)).toEqual(["Chris Tomlin|1", "Passion|3"])
    })
})

describe("LyricSearch", () => {
    it("returns results from working sources when others fail, best title match first", async () => {
        routes({
            "lrclib.net/api/search": LRCLIB,
            "hymnal.net/en/search": HYMNAL_SEARCH,
            "genius.com": { status: 403 },
            "ultimate-guitar.com": { status: 500 },
            "solr.sscdn.co": { status: 403 },
            "hymnary.org": { status: 500 }
        })
        vi.spyOn(console, "error").mockImplementation(() => {})
        const { LyricSearch } = await import("../LyricSearch")

        const results = await LyricSearch.search("", "how great is our god")
        // the unrelated hymnal.net hit ("Amazing Grace") shares no title word with the query and is dropped; the 403/500 sources add nothing
        expect(results.map((a) => a.source)).toEqual(["LRCLIB", "LRCLIB"])
    })

    it("keeps non-title matches when nothing matches by title (lyric line search)", async () => {
        routes({ "hymnal.net/en/search": HYMNAL_SEARCH })
        vi.spyOn(console, "error").mockImplementation(() => {})
        const { LyricSearch } = await import("../LyricSearch")

        const results = await LyricSearch.search("", "how sweet the sound")
        expect(results.map((a) => a.source)).toEqual(["Hymnal.net"])
    })

    it("stops offering a source whose lyrics page is denied", async () => {
        routes({ "solr.sscdn.co": 'LetrasSug({"response":{"docs":[{"id":"mus1","dns":"a","url":"b","art":"Artist","txt":"Song Title"}]}})', "www.letras.mus.br": { status: 403 } })
        vi.spyOn(console, "error").mockImplementation(() => {})
        const { LyricSearch } = await import("../LyricSearch")

        const first = await LyricSearch.search("", "song title")
        expect(first.map((a) => a.source)).toEqual(["Letras"])
        expect(await LyricSearch.get(first[0])).toBe("")

        const second = await LyricSearch.search("", "song title again")
        expect(second).toEqual([])
    })

    it("pauses a source after a 403 and does not call it again", async () => {
        routes({ "lrclib.net/api/search": "[]", "ultimate-guitar.com": { status: 403 } })
        vi.spyOn(console, "error").mockImplementation(() => {})
        const { LyricSearch } = await import("../LyricSearch")

        await LyricSearch.search("", "first query")
        const guitarCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).includes("ultimate-guitar.com")).length
        expect(guitarCalls()).toBe(1)

        await LyricSearch.search("", "second query")
        expect(guitarCalls()).toBe(1)
    })

    it("skips Genius until credentials are saved", async () => {
        routes({ "lrclib.net/api/search": "[]" })
        vi.spyOn(console, "error").mockImplementation(() => {})
        const { LyricSearch } = await import("../LyricSearch")

        await LyricSearch.search("", "any query")
        expect(fetchMock.mock.calls.some(([url]) => String(url).includes("genius.com"))).toBe(false)
    })

    it("does not cache empty results", async () => {
        routes({ "lrclib.net/api/search": "[]" })
        vi.spyOn(console, "error").mockImplementation(() => {})
        const { LyricSearch } = await import("../LyricSearch")

        await LyricSearch.search("", "nothing here")
        const before = fetchMock.mock.calls.length
        await LyricSearch.search("", "nothing here")
        expect(fetchMock.mock.calls.length).toBeGreaterThan(before)
    })

    it("returns an empty string when the source is unknown or fails", async () => {
        routes({})
        vi.spyOn(console, "error").mockImplementation(() => {})
        const { LyricSearch } = await import("../LyricSearch")
        expect(await LyricSearch.get({ source: "LRCLIB", key: "9", artist: "", title: "" })).toBe("")
    })
})

describe("genius provider (official API)", () => {
    const GENIUS_SEARCH = JSON.stringify({
        response: {
            hits: [
                { type: "song", result: { id: 7, title: "How Great Is Our God", primary_artist: { name: "Chris Tomlin" } } },
                { type: "artist", result: { id: 8 } }
            ]
        }
    })

    it("gets a token with the saved credentials and lists song hits", async () => {
        secrets = { geniusClientId: "id1", geniusClientSecret: "secret1" }
        routes({ "api.genius.com/oauth/token": JSON.stringify({ access_token: "tok" }), "api.genius.com/search": GENIUS_SEARCH })
        const { genius } = await import("./providers/genius")

        const results = await genius.search({ artist: "", title: "how great is our god" })
        expect(results).toEqual([{ source: "Genius", key: "7", artist: "Chris Tomlin", title: "How Great Is Our God", originalQuery: "how great is our god" }])

        const tokenCall = fetchMock.mock.calls.find(([url]) => String(url).includes("oauth/token"))!
        expect(tokenCall[1].method).toBe("POST")
        expect(String(tokenCall[1].body)).toContain("grant_type=client_credentials")
        const searchCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/search"))!
        expect(searchCall[1].headers.Authorization).toBe("Bearer tok")
    })

    it("does nothing without credentials", async () => {
        routes({})
        const { genius } = await import("./providers/genius")

        expect(genius.isConfigured?.()).toBe(false)
        expect(await genius.search({ artist: "", title: "x" })).toEqual([])
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("takes the lyrics from LRCLIB only for the same song", async () => {
        routes({ "lrclib.net/api/search": LRCLIB, "lrclib.net/api/get/1": JSON.stringify({ plainLyrics: "The splendour of a King" }) })
        const { genius } = await import("./providers/genius")

        const lyrics = await genius.get({ source: "Genius", key: "7", artist: "Chris Tomlin", title: "How Great Is Our God" })
        expect(lyrics).toBe("The splendour of a King")

        // a song with a different title is never used
        expect(await genius.get({ source: "Genius", key: "9", artist: "Someone", title: "A Different Song" })).toBe("")
    })

    it("only saves credentials that Genius accepts", async () => {
        const { verifyGeniusCredentials } = await import("./providers/genius")

        routes({ "api.genius.com/oauth/token": { status: 401 } })
        expect(await verifyGeniusCredentials({ clientId: "bad", clientSecret: "bad" })).toBe(false)

        routes({ "api.genius.com/oauth/token": JSON.stringify({ access_token: "tok" }) })
        expect(await verifyGeniusCredentials({ clientId: "good", clientSecret: "good" })).toBe(true)
    })

    it("saves and removes credentials without touching other secrets", async () => {
        secrets = { canvaClientId: "keep" }
        const { saveGeniusCredentials, getGeniusCredentials } = await import("./geniusCredentials")

        saveGeniusCredentials({ clientId: "a", clientSecret: "b" })
        expect(getGeniusCredentials()).toEqual({ clientId: "a", clientSecret: "b" })
        expect(secrets.canvaClientId).toBe("keep")

        saveGeniusCredentials(null)
        expect(getGeniusCredentials()).toBeNull()
        expect(secrets).toEqual({ canvaClientId: "keep" })
    })
})

describe("search improvements", () => {
    const track = (id: number, name: string, artist: string) => ({ id, trackName: name, artistName: artist, instrumental: false, plainLyrics: "la" })

    it("cleans trailing 'lyrics' and quotes from the typed text", async () => {
        const { cleanQuery, splitByArtist } = await import("./text")
        expect(cleanQuery('"What a Beautiful Name" lyrics')).toBe("What a Beautiful Name")
        expect(cleanQuery("amazing   grace chords")).toBe("amazing grace")
        expect(splitByArtist("what a beautiful name by hillsong")).toEqual({ title: "what a beautiful name", artist: "hillsong" })
        expect(splitByArtist("amazing grace")).toBeNull()
    })

    it("LRCLIB retries by track name, then splits 'title by artist'", async () => {
        const { lrclib } = await import("./providers/lrclib")
        fetchMock.mockImplementation(async (url: string) => {
            if (url.includes("track_name=what+a+beautiful+name") && url.includes("artist_name=hillsong")) return respond(JSON.stringify([track(5, "What A Beautiful Name", "Hillsong Worship")]))
            return respond("[]")
        })

        const results = await lrclib.search({ artist: "", title: "what a beautiful name by hillsong" })
        expect(results.map((r) => r.title)).toEqual(["What A Beautiful Name"])
        expect(fetchMock.mock.calls.length).toBe(3)
    })

    it("LRCLIB does not retry when the first search has results", async () => {
        const { lrclib } = await import("./providers/lrclib")
        fetchMock.mockImplementation(async () => respond(JSON.stringify([track(1, "Amazing Grace", "X")])))

        await lrclib.search({ artist: "", title: "amazing grace" })
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it("Hymnary searches the hymn text when no title matches", async () => {
        const { hymnary } = await import("./providers/hymnary")
        const header = "displayTitle,firstLine,textTitle,refrainFirstLine,textAuthNumber,languages,authors,meter,textSources,totalInstances"
        const row = '"Amazing Grace","Amazing grace! How sweet the sound","Amazing Grace",,amazing_grace_how_sweet_the_sound,"English","John Newton",,,1'
        fetchMock.mockImplementation(async (url: string) => respond(decodeURIComponent(url).includes("textTitle:") ? header : `${header}\n${row}`))

        const results = await hymnary.search({ artist: "", title: "how sweet the sound" })
        expect(results.map((r) => r.key)).toEqual(["amazing_grace_how_sweet_the_sound"])
    })

    it("searchAll puts the corrected query's songs first and drops duplicates", async () => {
        routes({
            "lrclib.net/api/search?q=amazng": "[]",
            "lrclib.net/api/search?track_name=amazng": "[]",
            "lrclib.net/api/search?q=Amazing": JSON.stringify([track(1, "Amazing Grace", "A"), track(2, "Amazing Love", "B")])
        })
        vi.spyOn(console, "error").mockImplementation(() => {})
        const { LyricSearch } = await import("../LyricSearch")

        const results = await LyricSearch.searchAll("", "amazng grace", { artist: "", title: "Amazing Grace" })
        const ids = results.filter((r) => r.source === "LRCLIB").map((r) => r.key)
        expect(ids[0]).toBe("1")
        expect(new Set(ids).size).toBe(ids.length)
    })
})
