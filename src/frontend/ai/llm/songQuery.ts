// Lets the LLM work out which song the user means from what they typed: a misspelled title, a line from the song, or "title by artist".

export const SONG_QUERY_PROMPT = `
You help find songs for a church lyrics search.

The user typed text that may be a song title (possibly misspelled), a title with an artist, or a line from the lyrics.
Return the most likely song title and its artist.

Fix spelling mistakes. If the text is a lyric line, give the title of the song it comes from.
Leave the artist empty when you do not know it, or when several artists recorded the song and none is clearly meant.
Never invent a song. If you cannot tell which song it is, return the typed text as the title, with spelling fixed.
`

export const SONG_QUERY_SCHEMA = {
    type: "object",
    properties: {
        title: { type: "string", description: "The song title." },
        artist: { type: "string", description: "The artist, or an empty string when unknown." }
    },
    required: ["title", "artist"],
    additionalProperties: false
}

type Request = (options: { systemPrompt: string; jsonSchema: object; prompt: string }) => Promise<{ title?: unknown; artist?: unknown } | null>

const MAX_LENGTH = 120

function clean(value: unknown) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_LENGTH) : ""
}

function sameText(a: string, b: string) {
    return a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") === b.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")
}

/**
 * Returns a better search query, or null when the model could not help or found nothing new.
 * The reply is only used as a search query, never shown as a result, so a wrong guess just finds fewer songs.
 */
export async function identifySong(typed: string, request: Request): Promise<{ title: string; artist: string } | null> {
    const text = clean(typed)
    if (!text) return null

    const reply = await request({ systemPrompt: SONG_QUERY_PROMPT, jsonSchema: SONG_QUERY_SCHEMA, prompt: text })
    const title = clean(reply?.title)
    if (!title) return null

    const artist = clean(reply?.artist)
    // the same search again would only repeat the work
    if (sameText(title, text) && !artist) return null

    return { title, artist }
}
