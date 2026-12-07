import { get } from "svelte/store"
import { Main } from "../../types/IPC/Main"
import type { LyricSearchResult } from "../../types/Main"
import { getSlideText } from "../components/edit/scripts/textStyle"
import { loadShows } from "../components/helpers/setShow"
import { touchShowModified } from "../components/helpers/shows"
import { requestMain } from "../IPC/main"
import { groups, shows, showsCache } from "../stores"
import { newToast } from "../utils/common"
import { fillBlankMeta, findSameSong } from "./webMatch"
import { findPatterns } from "./txtAutoSections"

// the lyric sources rate limit quickly (LRCLIB answers 429 to parallel requests), so songs are looked up one at a time
const REQUEST_GAP = 1200
const SEARCH_TIMEOUT = 20000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export interface RefreshResult {
    songs: number
    groupsAssigned: number
    metaFilled: number
    matched: number
    notMatched: number
}

/** Give the slides that have no group one, with the same detector the text import uses. Returns how many were set. */
function assignMissingGroups(show: any): number {
    const slides = show.slides || {}
    const parentIds = Object.keys(slides).filter((id) => slides[id].group !== null)
    if (!parentIds.length || parentIds.every((id) => slides[id].globalGroup)) return 0

    const sections = parentIds.map((id) => {
        const children: string[] = slides[id].children || []
        return [id, ...children]
            .map((slideId) => getSlideText(slides[slideId]).trim())
            .filter(Boolean)
            .join("\n")
    })

    const { indexes } = findPatterns(sections, true)
    const available = get(groups)

    let count = 0
    parentIds.forEach((id, i) => {
        if (slides[id].globalGroup) return
        const group = indexes[i]
        if (!available[group]) return

        slides[id].globalGroup = group
        count++
    })
    return count
}

async function findOnWeb(name: string, artist: string): Promise<LyricSearchResult[]> {
    const results = await requestMain(Main.SEARCH_LYRICS, { artist, title: name }, undefined, SEARCH_TIMEOUT)
    return results || []
}

/**
 * For every song in the category: assign missing groups locally, then look the song up on the web and fill BLANK metadata
 * when the title is exact and the artist agrees with the credited author. Lyrics and existing metadata are never changed.
 */
export async function refreshFromWeb(showIds: string[], onProgress?: (done: number, total: number) => void): Promise<RefreshResult> {
    const result: RefreshResult = { songs: showIds.length, groupsAssigned: 0, metaFilled: 0, matched: 0, notMatched: 0 }

    await loadShows(showIds)

    for (let i = 0; i < showIds.length; i++) {
        const id = showIds[i]
        onProgress?.(i, showIds.length)

        const show = get(showsCache)[id]
        if (!show) continue

        const name = get(shows)[id]?.name || show.name
        const found = findSameSong({ name, meta: show.meta }, await findOnWeb(name, ""))
        if (found) result.matched++
        else result.notMatched++

        showsCache.update((cache) => {
            const current = cache[id]
            if (!current) return cache

            const assigned = assignMissingGroups(current)
            result.groupsAssigned += assigned

            let filled: string[] = []
            if (found) {
                if (!current.meta) current.meta = {}
                filled = fillBlankMeta(current.meta, { artist: found.artist })
                result.metaFilled += filled.length
            }

            if (assigned || filled.length) touchShowModified(current)
            return cache
        })

        if (i < showIds.length - 1) await wait(REQUEST_GAP)
    }

    onProgress?.(showIds.length, showIds.length)
    return result
}

/** Runs the refresh for a whole category and reports the outcome in a toast. */
export async function refreshCategoryFromWeb(categoryId: string) {
    const ids = Object.entries(get(shows))
        .filter(([, show]) => show.category === categoryId)
        .map(([id]) => id)

    if (!ids.length) {
        newToast("This category has no songs.")
        return
    }

    newToast(`Checking ${ids.length} songs on the web. This takes about ${Math.ceil((ids.length * REQUEST_GAP) / 60000)} min.`)
    const result = await refreshFromWeb(ids)
    newToast(`Done: ${result.groupsAssigned} groups assigned, ${result.matched} of ${result.songs} songs matched on the web, ${result.metaFilled} metadata fields filled.`)
}
