import type { LyricSearchResult } from "../../../../types/Main"
import { fetchJson } from "../http"
import { resultKey, splitByArtist } from "../text"
import type { LyricProvider } from "../types"

// https://lrclib.net/docs - free, no API key. Community-submitted lyrics for popular worship/pop songs.
const BASE = "https://lrclib.net/api"

interface LrclibTrack {
    id: number
    trackName: string
    artistName: string
    instrumental: boolean
    plainLyrics: string | null
}

async function searchTracks(params: Record<string, string>) {
    const tracks = await fetchJson<LrclibTrack[]>(`${BASE}/search?${new URLSearchParams(params)}`)
    return Array.isArray(tracks) ? tracks : []
}

// the free-text search needs every word to match, so "title by artist" finds nothing: try a title-only search, then split the artist off
async function findTracks(artist: string, title: string, query: string) {
    let tracks = await searchTracks({ q: query })
    if (tracks.length) return tracks

    tracks = await searchTracks({ track_name: title, ...(artist ? { artist_name: artist } : {}) })
    if (tracks.length) return tracks

    const split = artist ? null : splitByArtist(title)
    return split ? searchTracks({ track_name: split.title, artist_name: split.artist }) : []
}

export const lrclib: LyricProvider = {
    name: "LRCLIB",

    async search({ artist, title }) {
        const query = artist ? `${title} ${artist}` : title
        const tracks = await findTracks(artist, title, query)

        // the same song is uploaded once per album, so keep one entry per title+artist
        const seen = new Set<string>()
        const results: LyricSearchResult[] = []
        for (const track of tracks) {
            if (track.instrumental || !track.plainLyrics) continue

            const result: LyricSearchResult = { source: "LRCLIB", key: String(track.id), artist: track.artistName, title: track.trackName, originalQuery: query }
            const id = resultKey(result)
            if (seen.has(id)) continue
            seen.add(id)
            results.push(result)
        }

        return results.slice(0, 3)
    },

    async get(song) {
        const track = await fetchJson<LrclibTrack>(`${BASE}/get/${encodeURIComponent(song.key)}`)
        return (track.plainLyrics || "").trim()
    }
}
