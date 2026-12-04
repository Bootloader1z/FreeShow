import type { LyricSearchResult } from "../../../types/Main"
import type { LyricQuery } from "./types"

export function decodeHtmlEntities(text: string) {
    const namedEntities: Record<string, string> = {
        amp: "&",
        apos: "'",
        nbsp: " ",
        quot: '"',
        lt: "<",
        gt: ">",
        lsquo: "'",
        rsquo: "'",
        ldquo: '"',
        rdquo: '"',
        hellip: "...",
        ndash: "-",
        mdash: "-"
    }

    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (_, entity: string) => {
        if (entity[0] === "#") {
            const codePoint = entity[1].toLowerCase() === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10)
            return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : _
        }

        return namedEntities[entity.toLowerCase()] || _
    })
}

// lowercase, strip accents and punctuation, collapse whitespace
export function normalize(text: string) {
    return (text || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
}

export function resultKey(result: Pick<LyricSearchResult, "title" | "artist">) {
    return `${normalize(result.title)}|${normalize(result.artist)}`
}

// 0-1.25: share of the query words found in the result title, a bonus for an exact title match, and a small artist boost
export function scoreResult(query: LyricQuery, result: LyricSearchResult) {
    const queryWords = normalize(query.title).split(" ").filter(Boolean)
    if (!queryWords.length) return 0

    const titleWords = new Set(normalize(result.title).split(" "))
    const found = queryWords.filter((word) => titleWords.has(word)).length
    let score = found / queryWords.length

    if (normalize(query.title) === normalize(result.title)) score += 0.25

    const queryArtist = normalize(query.artist)
    if (queryArtist && normalize(result.artist).includes(queryArtist)) score += 0.1

    return score
}

// "what a beautiful name lyrics" -> "what a beautiful name"
export function cleanQuery(text: string) {
    return (text || "")
        .replace(/["\u201c\u201d]/g, "")
        .replace(/\s+(lyrics?|chords?|with lyrics)$/i, "")
        .replace(/\s+/g, " ")
        .trim()
}

// "what a beautiful name by hillsong" -> title + artist. Only used as a fallback, because titles like "Stand By Me" contain "by"
export function splitByArtist(text: string): { title: string; artist: string } | null {
    const match = text.match(/^(.{2,}?)\s+by\s+(.{2,})$/i)
    return match ? { title: match[1].trim(), artist: match[2].trim() } : null
}

// ref: http://stackoverflow.com/a/1293163/2343
// parses a delimited string into an array of arrays
export function csvToArray(strData: string, strDelimiter = ",") {
    const objPattern = new RegExp("(\\" + strDelimiter + "|\\r?\\n|\\r|^)" + '(?:"([^"]*(?:""[^"]*)*)"|' + '([^"\\' + strDelimiter + "\\r\\n]*))", "gi")

    const arrData: string[][] = [[]]
    let arrMatches: RegExpExecArray | null = null
    while ((arrMatches = objPattern.exec(strData))) {
        const strMatchedDelimiter = arrMatches[1]
        if (strMatchedDelimiter.length && strMatchedDelimiter !== strDelimiter) {
            arrData.push([])
        }

        let strMatchedValue: string
        if (arrMatches[2]) strMatchedValue = arrMatches[2].replace(new RegExp('""', "g"), '"')
        else strMatchedValue = arrMatches[3]

        arrData[arrData.length - 1].push(strMatchedValue)
    }
    return arrData
}

// html lyric block -> plain lines (used by the scraped hymn/lyric sites)
export function getLyricFromHtml(songHtml: string, regex: RegExp) {
    let result = ""
    const match = regex.exec(songHtml)
    if (match) {
        result = match[0]
        result = result.replace(/<br\s*\/?>/gi, "\n")
        result = result.replaceAll("\n\n", "\n").replaceAll("\n\r\n", "\n")
        result = result.replaceAll("</p>", "\n\n")
        result = result.replaceAll("\n\n\n", "\n\n").replaceAll("\n\r\n\n", "\n\n")
        result = result.replace(/<[^>]*>?/gm, "")
        result = result.replaceAll("&#39;", "'")

        const lines = result.split("\n")
        const newLines: string[] = []
        lines.pop() // remove source
        lines.forEach((line) => {
            const contents = line.replace(/^\d+\s+/gm, "").trim() // remove leading numbers
            newLines.push(contents)
        })
        result = newLines.join("\n").trim()
    }
    return result
}
