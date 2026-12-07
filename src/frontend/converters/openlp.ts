import { get } from "svelte/store"
import { uid } from "uid"
import type { Chords, Line } from "../../types/Show"
import { DEFAULT_ITEM_STYLE } from "../components/edit/scripts/itemHelpers"
import { setQuickAccessMetadata } from "../components/helpers/setShow"
import { checkName } from "../components/helpers/show"
import { translateText } from "../utils/language"
import { ShowObj } from "./../classes/Show"
import { activePopup, alertMessage, groups } from "./../stores"
import { createCategory, setTempShows } from "./importHelpers"
import { parseVerseName, parseVerseOrder } from "./openlpNames"
import { xml2json } from "./xml"

interface Song {
    title: string
    meta_title?: string
    notes?: string
    ccli?: string
    copyright?: string
    created?: string
    modified: string
    verseOrder: string
    authors: {
        type: string
        name: string
    }[]
    lyrics: {
        name: string
        lines: string[]
        chords: Chords[][]
    }[]
}

export function convertOpenLP(data: any) {
    activePopup.set("alert")
    alertMessage.set("popup.importing")

    const categoryId = createCategory("OpenLP")

    const tempShows: any[] = []

    setTimeout(() => {
        data?.forEach(({ content }: any) => {
            if (typeof content === "object") {
                const songs = sqliteConvert(content)
                songs.forEach(addShow)
                return
            }

            const song = XMLtoObject(content)
            addShow(song)
        })

        setTempShows(tempShows)
    }, 10)

    function addShow(song: Song) {
        if (!song) return

        const layoutID = uid()
        let show = new ShowObj(false, categoryId, layoutID)
        show.origin = "openlyrics"
        show.name = checkName(song.title)

        show.meta = {
            title: song.meta_title || show.name,
            author: song.authors?.find((a) => a.type?.includes("words"))?.name || "",
            artist: song.authors?.find((a) => a.type?.includes("music"))?.name || "",
            CCLI: song.ccli || "",
            copyright: song.copyright || ""
        }
        if (show.meta.CCLI) show = setQuickAccessMetadata(show, "CCLI", show.meta.CCLI)

        show.timestamps = {
            created: song.created ? new Date(song.created).getTime() : new Date().getTime(),
            modified: new Date(song.modified).getTime(),
            used: null
        }
        if (!show.timestamps.modified) show.timestamps.modified = show.timestamps.created

        const { slides, layout }: any = createSlides(song)

        show.slides = slides
        show.layouts = { [layoutID]: { name: translateText("example.default"), notes: song.notes || "", slides: layout } }

        tempShows.push({ id: uid(), show })
    }
}

function createSlides({ verseOrder, lyrics }: Song) {
    const slides: any = {}
    let layout: any[] = []
    const sequence = parseVerseOrder(verseOrder)
    // verse key ("v1") -> id of the slide that starts that verse
    const sequences: { [key: string]: string } = {}

    // split into multiple sub slides (https://github.com/ChurchApps/FreeShow/issues/1743)
    const slidesList: ((typeof lyrics)[number] & { isChild: boolean })[] = []
    lyrics?.forEach((lyricSlide) => {
        const currentSlides = lyricSlide.lines.join("__BREAK__").split(/<p\s*style=["']page-break-after:\s*always;["']\s*\/?>/i)
        currentSlides.forEach((slideData, i) => {
            const mergedLines = slideData.trim().split("__BREAK__").filter(Boolean)
            // Chords will "break" if splitted into multiple
            slidesList.push({ name: lyricSlide.name, isChild: i > 0, lines: mergedLines, chords: lyricSlide.chords })
        })
    })

    // the slide that following child slides belong to
    let currentParentId = ""

    slidesList.forEach((verse) => {
        if (!verse.lines) return

        const id: string = uid()
        const { key, part, group } = parseVerseName(verse.name)

        // "v1b", "v1c" are the next parts of "v1" and "verseOrder" only refers to "v1"
        const existingParentId = key ? sequences[key] : ""
        const isChild = verse.isChild || (!!part && !!existingParentId)

        if (!verse.isChild) {
            currentParentId = existingParentId && part ? existingParentId : id
            if (key && !existingParentId) sequences[key] = id
        }
        if (isChild && !slides[currentParentId]) return

        const items = [
            {
                style: DEFAULT_ITEM_STYLE,
                lines: verse.lines.map((a, i) => {
                    const line: Line = { align: "", text: [{ style: "", value: formatText(a) }] }
                    if (verse.chords?.[i]?.length) line.chords = verse.chords[i]
                    return line
                })
            }
        ]

        slides[id] = {
            group: isChild ? null : "",
            color: null,
            settings: {},
            notes: "",
            items
        }

        if (isChild) {
            const parent = slides[currentParentId]
            if (!parent.children) parent.children = []
            parent.children.push(id)
            return
        }

        layout.push({ id })

        if (group && get(groups)[group]) slides[id].globalGroup = group
        else if (verse.name) slides[id].group = verse.name
    })

    if (sequence.length) {
        const newLayout: any[] = []
        sequence.forEach((key) => {
            if (sequences[key]) newLayout.push({ id: sequences[key] })
        })
        if (newLayout.length) layout = newLayout
    }

    return { slides, layout }
}

function formatText(text: string) {
    // replace OpenLP formatting inside {}
    return text.replace(/ *\{[^}]*\} */g, "")
}

// SQLITE

// WIP import song books as categories
function sqliteConvert(content: any) {
    const songs: any[] = (content?.songs || []).map((song) => getSong(song, content))

    return songs
}

function getSong(song: any, content: any) {
    const newSong: Song = {
        title: song.alternate_title || song.title,
        meta_title: song.alternate_title,
        notes: song.comments,
        created: song.create_date,
        modified: song.last_modified,
        copyright: song.copyright,
        ccli: song.ccli_number,
        authors: getAuthors(),
        verseOrder: song.verse_order || "",
        lyrics: getLyrics()
    }

    return newSong

    function getAuthors() {
        let authors: any[] = []

        const currentSongAuthors = content.authors_songs.filter((a) => a.song_id === song.id)
        authors = currentSongAuthors.map((a) => ({ name: content.authors.find((author) => author.id === a.author_id)?.display_name || "", type: a.author_type || "words" }))

        return authors
    }

    function getLyrics() {
        let lyrics: any = xml2json(song.lyrics)

        lyrics = lyrics.song?.lyrics?.verse || []
        if (!Array.isArray(lyrics)) lyrics = [lyrics]

        lyrics = lyrics.filter(Boolean).map((a) => {
            const { lines, chords } = extractChordLines(a["#cdata"] || "")
            return { name: (a["@type"] || "") + (a["@label"] || ""), lines, chords }
        })

        return lyrics
    }
}

// XML

function XMLtoObject(xml: string) {
    const song = xml2json(xml).song || {}

    let lyrics = song.lyrics || {}
    const properties = song.properties || {}

    const notes =
        song["#comment"] ||
        (Array.isArray(properties.comments)
            ? properties.comments
                  .filter(Boolean)
                  .map((comment) => comment["#text"] || "")
                  .join("\n")
            : typeof properties.comments?.comment === "string"
              ? properties.comments.comment
              : typeof properties.comments === "string"
                ? properties.comments
                : "") ||
        ""

    const newSong: Song = {
        title: getTitle(),
        notes,
        // created: song["@createDate"],
        modified: song["@modifiedDate"],
        copyright: properties.copyright || "",
        ccli: properties.ccliNo || "",
        authors: getAuthors(),
        verseOrder: properties.verseOrder || "",
        lyrics: getLyrics()
    }

    return newSong

    function getTitle() {
        let currentSongTitle = properties.titles?.title || []
        if (Array.isArray(currentSongTitle)) currentSongTitle = currentSongTitle[0]
        if (!currentSongTitle) return ""

        const title = typeof currentSongTitle["#text"] != "undefined" ? currentSongTitle["#text"] : currentSongTitle

        return title
    }

    function getAuthors() {
        let currentSongAuthors = properties.authors?.author || []
        if (!Array.isArray(currentSongAuthors)) currentSongAuthors = [currentSongAuthors]

        let authors: any[] = []
        // a plain <author>Name</author> is parsed as a string, one with a type attribute as an object
        authors = currentSongAuthors
            .filter(Boolean)
            .map((author) => (typeof author === "string" ? { name: author, type: "words" } : { name: author["#text"] || "", type: author["@type"] || "words" }))
            .filter((author) => author.name)

        return authors
    }

    function getLyrics() {
        lyrics = song.lyrics?.verse || []
        if (!Array.isArray(lyrics)) lyrics = [lyrics]

        lyrics = lyrics.map((a) => {
            const { lines, chords } = getLines(a.lines || "")
            return { name: a["@name"], lines, chords }
        })

        return lyrics
    }

    function getLines(lines: string | any) {
        if (lines?.tag) lines = lines.tag.tag?.["#text"]
        if (!lines) return { lines: [], chords: [] }

        // might be <lines break="optional">
        if (lines && lines["#text"]) lines = lines["#text"]
        // some openlyrics verses can have multiple <lines> tags
        if (Array.isArray(lines)) {
            const convertedLines: string[] = lines.map(convertToText)
            function convertToText(line: any) {
                if (line && line["#text"]) return line["#text"]
                return line || ""
            }
            lines = convertedLines.join("\n")
        }

        if (typeof lines !== "string") lines = ""

        // remove unused line separator char
        lines = lines.replaceAll("&#8232;", "")
        // remove custom "force splits" (might return an empty line, resulting in a new slide)
        lines = lines.replaceAll("[--}{--]", "")
        // find line breaks
        lines = lines.replaceAll('xmlns="http://openlyrics.info/namespace/2009/song"', "").replaceAll("<br/>", "\n").replaceAll("<br />", "\n")

        return extractChordLines(lines)
    }
}

function extractChordLines(lines: string) {
    // CHORDS
    const chords: Chords[][] = []
    const newLines: string[] = lines
        .split("\n")
        .map((lineText: string) => {
            let newText = ""
            const lineChords: Chords[] = []

            // WIP duplicate of VideoPsalm
            lineText.split("]").forEach((t) => {
                let chordStart = t.indexOf("[")
                if (chordStart < 0) chordStart = t.length

                const chordText = t.slice(0, chordStart)
                newText += chordText

                const chord = t.slice(chordStart + 1)
                if (!chord) return
                // only: [Gm], not: [info] [x4]
                if (chord.length > 5 || chord.includes("x")) newText += `[${chord}]`
                else {
                    const chordId = uid(5)
                    lineChords.push({ id: chordId, pos: newText.length, key: chord })
                }
            })

            if (!newText.length) return ""

            chords.push(lineChords)

            return newText
        })
        .filter(Boolean)

    return { lines: newLines, chords }
}
