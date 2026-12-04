import type { LyricSearchResult } from "../../../../types/Main"
import { fetchText } from "../http"
import { decodeHtmlEntities } from "../text"
import type { LyricProvider } from "../types"

const BASE = "https://www.hymnal.net"

function stripTags(html: string) {
    return decodeHtmlEntities(html.replace(/<[^>]+>/g, ""))
        .replace(/[\u200b-\u200f\u2060]/g, "") // zero-width marks the site inserts for line breaking
        .trim()
}

export const hymnalNet: LyricProvider = {
    name: "Hymnal.net",

    async search({ title }) {
        const html = await fetchText(`${BASE}/en/search/all/all/${encodeURIComponent(title)}`)

        const items = [...html.matchAll(/<a class="hn-sr__item" href="(\/en\/hymn\/[^"]+)">([\s\S]*?)<\/a>/g)]
        return items.slice(0, 3).map((item): LyricSearchResult => {
            const body = item[2]
            const itemTitle = stripTags(body.match(/<span class="hn-sr__t">([\s\S]*?)<\/span>/)?.[1] || "")
            const book = stripTags(body.match(/<span class="hn-sr__bookcol">([\s\S]*?)<\/span>/)?.[1] || "")
            return { source: "Hymnal.net", key: item[1], artist: book, title: itemTitle, originalQuery: title }
        })
    },

    async get(song) {
        const html = await fetchText(`${BASE}${song.key}`)

        // the plain text of each verse/chorus; the chord overlay lives in a separate .chord-container, so it is skipped
        const blocks = [...html.matchAll(/<div data-type="(verse|chorus)"[^>]*>([\s\S]*?)<div class="text-container">([\s\S]*?)<\/div>/g)]
        const sections = blocks
            .map((block) => {
                const text = block[3]
                    .replace(/<br\s*\/?>/gi, "\n")
                    .split("\n")
                    .map((line) => stripTags(line))
                    .join("\n")
                    .trim()
                return block[1] === "chorus" ? `[Chorus]\n${text}` : text
            })
            .filter(Boolean)

        return sections.join("\n\n")
    }
}
