import type { LyricSearchResult } from "../../../../types/Main"
import { fetchText } from "../http"
import { decodeHtmlEntities, normalize } from "../text"
import type { LyricProvider } from "../types"

function parseStore(html: string) {
    const match = html.match(/class=['"]js-store['"][^>]*data-content=['"]([^'"]+)['"]/)
    if (!match) return null
    try {
        return JSON.parse(
            match[1]
                .replace(/&quot;/g, '"')
                .replace(/&#039;/g, "'")
                .replace(/&amp;/g, "&")
        )
    } catch {
        return null
    }
}

export const ultimateGuitar: LyricProvider = {
    name: "Ultimate Guitar",

    async search({ artist, title }) {
        const html = await fetchText(`https://www.ultimate-guitar.com/search.php?title=${encodeURIComponent(title)}&type=300`)
        let results: any[] = parseStore(html)?.store?.page?.data?.results
        if (!Array.isArray(results)) return []

        results = results.filter((r) => r.type?.toLowerCase() !== "pro" && r.marketing_type === undefined)

        const wantedArtist = normalize(artist)
        if (wantedArtist) results = results.filter((r) => r.artist_name && normalize(r.artist_name).includes(wantedArtist))

        return results.slice(0, 3).map((song): LyricSearchResult => ({
            source: "Ultimate Guitar",
            key: song.tab_url || song.url || "",
            artist: song.artist_name || song.artist || "",
            title: song.song_name || song.title || "",
            originalQuery: artist ? `${title} ${artist}` : title
        }))
    },

    async get(song) {
        const html = await fetchText(song.key)
        const content: string | undefined = parseStore(html)?.store?.page?.data?.tab_view?.wiki_tab?.content
        if (!content) return ""
        return decodeHtmlEntities(content.replace(/(\[\/ch\]|\[\/tab\]|\[tab\]|\[ch\])/gi, "").replace(/^[ \t]+/gm, ""))
    }
}
