import type { LyricSearchResult } from "../../../types/Main"

export interface LyricQuery {
    artist: string
    title: string
}

export interface LyricProvider {
    // must match LyricSearchResult["source"]
    name: LyricSearchResult["source"]
    // sources that need credentials report false until they are set up, and are then skipped
    isConfigured?: () => boolean
    search: (query: LyricQuery) => Promise<LyricSearchResult[]>
    get: (song: LyricSearchResult) => Promise<string>
}
