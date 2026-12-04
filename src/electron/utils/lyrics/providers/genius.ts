import type { LyricSearchResult } from "../../../../types/Main"
import { fetchJson, HttpError } from "../http"
import { getGeniusCredentials, type GeniusCredentials } from "../geniusCredentials"
import { normalize, scoreResult } from "../text"
import type { LyricProvider } from "../types"
import { lrclib } from "./lrclib"

// Official Genius API (https://docs.genius.com). It only returns song metadata, never lyrics, and the lyrics pages are behind
// a Cloudflare challenge that we do not bypass. So Genius is used to find songs, and the lyrics come from LRCLIB.
const API = "https://api.genius.com"
const HEADERS = { "User-Agent": "FreeShow" }

let cachedToken: { clientId: string; token: string } | null = null

async function requestToken({ clientId, clientSecret }: GeniusCredentials): Promise<string> {
    const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" }).toString()
    const json = await fetchJson<{ access_token?: string }>(`${API}/oauth/token`, { method: "POST", body, headers: { ...HEADERS, "Content-Type": "application/x-www-form-urlencoded" } })
    if (!json?.access_token) throw new Error("Genius did not return an access token")
    return json.access_token
}

async function getToken(credentials: GeniusCredentials): Promise<string> {
    if (cachedToken?.clientId === credentials.clientId) return cachedToken.token

    const token = await requestToken(credentials)
    cachedToken = { clientId: credentials.clientId, token }
    return token
}

// true when Genius accepts the credentials
export async function verifyGeniusCredentials(credentials: GeniusCredentials): Promise<boolean> {
    try {
        cachedToken = null
        await getToken(credentials)
        return true
    } catch {
        cachedToken = null
        return false
    }
}

async function apiSearch(query: string, credentials: GeniusCredentials): Promise<any[]> {
    const request = async () => {
        const token = await getToken(credentials)
        return fetchJson<any>(`${API}/search?q=${encodeURIComponent(query)}&per_page=5`, { headers: { ...HEADERS, Authorization: `Bearer ${token}` } })
    }

    let json
    try {
        json = await request()
    } catch (err) {
        // an expired or revoked token: get a new one once
        if (!(err instanceof HttpError && err.status === 401)) throw err
        cachedToken = null
        json = await request()
    }

    return (json?.response?.hits || []).filter((hit: any) => hit?.type === "song" && hit.result).slice(0, 3)
}

export const genius: LyricProvider = {
    name: "Genius",
    isConfigured: () => !!getGeniusCredentials(),

    async search({ artist, title }) {
        const credentials = getGeniusCredentials()
        if (!credentials) return []

        const query = artist ? `${title} ${artist}` : title
        const hits = await apiSearch(query, credentials)
        return hits.map((hit): LyricSearchResult => ({ source: "Genius", key: String(hit.result.id), artist: hit.result.primary_artist?.name || "", title: hit.result.title || "", originalQuery: query }))
    },

    async get(song) {
        // only accept the same song: a wrong song's lyrics is worse than none
        const candidates = await lrclib.search({ artist: song.artist, title: song.title })
        const artist = normalize(song.artist)
        const match = candidates.find((candidate) => {
            if (scoreResult({ artist: "", title: song.title }, candidate) < 1) return false
            const candidateArtist = normalize(candidate.artist)
            return !artist || !candidateArtist || candidateArtist.includes(artist) || artist.includes(candidateArtist)
        })

        return match ? lrclib.get(match) : ""
    }
}
