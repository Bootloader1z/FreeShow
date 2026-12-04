import type { LyricSearchResult } from "../../../../types/Main"
import { fetchText } from "../http"
import { getLyricFromHtml } from "../text"
import type { LyricProvider } from "../types"

export const letras: LyricProvider = {
    name: "Letras",

    async search({ artist, title }) {
        const query = artist ? `${title} ${artist}` : title
        const text = await fetchText(`https://solr.sscdn.co/letras/m1/?q=${encodeURIComponent(query)}`)

        // the response is JSONP: LetrasSug({...})
        const start = text.indexOf("(")
        const end = text.lastIndexOf(")")
        if (start < 0 || end <= start) return []

        const json = JSON.parse(text.slice(start + 1, end))
        const docs: any[] = json?.response?.docs || []

        return docs
            .filter((doc) => typeof doc.id === "string" && doc.id.startsWith("mus"))
            .slice(0, 3)
            .map((doc): LyricSearchResult => ({ source: "Letras", key: `${doc.dns}/${doc.url}`, artist: doc.art, title: doc.txt, originalQuery: query }))
    },

    async get(song) {
        const html = await fetchText(`https://www.letras.mus.br/${song.key}`)
        return getLyricFromHtml(html, /<div class="lyric-original">([\s\S]*?)<\/div>/g)
    }
}
