// Pure rules for trusting a web lyric result as the same song as a show in FreeShow (no store imports, so they can be unit tested).
// A wrong song's details is worse than none, so a match needs the exact title AND an author that agrees.

interface Meta {
    author?: string
    artist?: string
    composer?: string
}

export interface WebSong {
    title: string
    artist: string
}

function normalize(text: string) {
    return (text || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
}

const UNKNOWN_AUTHORS = ["author unknown", "unknown", "anonymous", "traditional", "public domain"]

/** Names a show credits, split on "," "&" "and" "/" and ";" ("Isaac Watts & Lowell Mason" -> 2 names). */
export function creditedNames(meta: Meta): string[] {
    return [meta.author, meta.artist, meta.composer]
        .flatMap((value) => (value || "").split(/\s*(?:,|&|\/|;|\band\b)\s*/i))
        .map(normalize)
        .filter((name) => name && !UNKNOWN_AUTHORS.includes(name))
}

/** Two names agree when one contains the other, or they share a surname (the last word, 3+ letters). */
export function namesAgree(a: string, b: string) {
    // "Watts, Isaac" -> "Isaac Watts"
    const givenFirst = (name: string) => (name.includes(",") ? name.split(",").reverse().join(" ") : name)
    const first = normalize(givenFirst(a))
    const second = normalize(givenFirst(b))
    if (!first || !second) return false
    if (first.includes(second) || second.includes(first)) return true

    const lastA = first.split(" ").pop()!
    const lastB = second.split(" ").pop()!
    return lastA.length > 2 && lastA === lastB
}

/** The web song is the same song only if the titles are equal and the web artist matches a name the show credits. */
export function isSameSong(show: { name: string; meta?: Meta }, web: WebSong) {
    if (!normalize(show.name) || normalize(show.name) !== normalize(web.title)) return false

    const names = creditedNames(show.meta || {})
    // without a credited author there is nothing to confirm it with
    if (!names.length) return false

    return names.some((name) => namesAgree(name, web.artist))
}

/** The first of the results that is the same song, or null. */
export function findSameSong(show: { name: string; meta?: Meta }, results: WebSong[]) {
    return results.find((result) => isSameSong(show, result)) || null
}

/** Fill only empty fields, never replace a value that is already there. Returns the keys that were filled. */
export function fillBlankMeta(meta: { [key: string]: string | undefined }, found: { [key: string]: string | undefined }) {
    const filled: string[] = []
    Object.entries(found).forEach(([key, value]) => {
        if (!value || (meta[key] || "").trim()) return
        meta[key] = value
        filled.push(key)
    })
    return filled
}
