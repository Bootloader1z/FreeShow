import type { LyricSearchResult } from "../../../../types/Main"
import { fetchText } from "../http"
import { csvToArray, getLyricFromHtml } from "../text"
import type { LyricProvider } from "../types"

// CSV columns: displayTitle, firstLine, textTitle, refrainFirstLine, textAuthNumber, languages, authors, ...
const COLUMN = { title: 0, key: 4, authors: 6 }
const MIN_COLUMNS = 7

export const hymnary: LyricProvider = {
    name: "Hymnary",

    async search({ title }) {
        const getRows = async (query: string) =>
            csvToArray(await fetchText(`https://hymnary.org/search?qu=${encodeURIComponent(query)}&export=csv`), ",")
                .slice(1) // header
                .filter((row) => row.length >= MIN_COLUMNS && row[COLUMN.key])

        // "textTitle:" searches hymn texts by title ("tuneTitle:" only matches tune names, so song titles returned nothing)
        let rows = await getRows(`textTitle:${title} media:text in:texts`)
        // nothing with that title: the user may have typed a line from the song, so search the text itself
        if (!rows.length) rows = await getRows(`${title} in:texts`)

        return rows.slice(0, 3).map((row): LyricSearchResult => ({ source: "Hymnary", key: row[COLUMN.key], artist: row[COLUMN.authors], title: row[COLUMN.title], originalQuery: title }))
    },

    async get(song) {
        const html = await fetchText(`https://hymnary.org/text/${song.key}`, { timeout: 20000 })
        return getLyricFromHtml(html, /<div property=['"]text['"]>([\s\S]*?)<\/div>/g)
    }
}
