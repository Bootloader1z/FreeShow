import type { LyricSearchResult } from "../../../types/Main"

// sources that only contain church music, so they never need to be classified
const CHRISTIAN_SOURCES: LyricSearchResult["source"][] = ["Hymnary", "Hymnal.net"]

// keeps the prompt short and the reply fast, results are already sorted by relevance
const MAX_SONGS = 40

export const CHRISTIAN_SONGS_PROMPT = `
You classify songs for a church presentation app.

You receive a numbered list of songs as "number. title - artist" (the artist may be empty).
Return the numbers of the songs a church would sing or play: worship and praise songs, hymns, gospel, Christian contemporary music, and carols with Christian lyrics.

Exclude secular songs, songs from non-Christian religions, and songs that only share a title with a Christian song.
If you are not reasonably sure a song is Christian, exclude it, unless the artist is a well-known Christian or worship artist.
Use only what you know about the song. Never invent songs or numbers.
`

export const CHRISTIAN_SONGS_SCHEMA = {
    type: "object",
    properties: {
        christian: {
            type: "array",
            description: "Numbers of the songs that are Christian.",
            items: { type: "integer" }
        }
    },
    required: ["christian"],
    additionalProperties: false
}

type Request = (options: { systemPrompt: string; jsonSchema: object; prompt: string }) => Promise<{ christian?: unknown } | null>

// verdicts are kept for the session, the same song is often searched again
const verdicts = new Map<string, boolean>()

function songKey(song: LyricSearchResult) {
    return `${song.artist}|${song.title}`.toLowerCase().replace(/\s+/g, " ").trim()
}

export function buildSongList(songs: LyricSearchResult[]) {
    return songs.map((song, i) => `${i + 1}. ${song.title}${song.artist ? ` - ${song.artist}` : ""}`).join("\n")
}

// only valid, in range, whole numbers count: the model's reply is not trusted
export function parseChristianNumbers(reply: { christian?: unknown } | null, count: number): Set<number> | null {
    if (!reply || !Array.isArray(reply.christian)) return null

    const numbers = reply.christian.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= count)
    return new Set(numbers)
}

/**
 * Keeps the Christian songs, in the original order.
 * Returns null when the model could not be used, so the caller can show the unfiltered list.
 */
export async function filterChristianSongs(songs: LyricSearchResult[], request: Request): Promise<LyricSearchResult[] | null> {
    const unknown = songs.filter((song) => !CHRISTIAN_SOURCES.includes(song.source) && !verdicts.has(songKey(song))).slice(0, MAX_SONGS)

    if (unknown.length) {
        const reply = await request({ systemPrompt: CHRISTIAN_SONGS_PROMPT, jsonSchema: CHRISTIAN_SONGS_SCHEMA, prompt: buildSongList(unknown) })
        const accepted = parseChristianNumbers(reply, unknown.length)
        if (!accepted) return null

        unknown.forEach((song, i) => verdicts.set(songKey(song), accepted.has(i + 1)))
    }

    // songs beyond the cap were never classified: leave them out
    return songs.filter((song) => CHRISTIAN_SOURCES.includes(song.source) || verdicts.get(songKey(song)) === true)
}

export function clearChristianVerdicts() {
    verdicts.clear()
}
