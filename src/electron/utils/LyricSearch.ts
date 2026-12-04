import type { LyricSearchResult } from "../../types/Main"
import { HttpError } from "./lyrics/http"
import { genius } from "./lyrics/providers/genius"
import { hymnalNet } from "./lyrics/providers/hymnalNet"
import { hymnary } from "./lyrics/providers/hymnary"
import { letras } from "./lyrics/providers/letras"
import { lrclib } from "./lyrics/providers/lrclib"
import { ultimateGuitar } from "./lyrics/providers/ultimateGuitar"
import { cleanQuery, normalize, scoreResult } from "./lyrics/text"
import type { LyricProvider, LyricQuery } from "./lyrics/types"

// Genius only takes part when the user has added their own API credentials (Settings > Connection). The unofficial web endpoint
// it used before is behind a Cloudflare challenge, which we do not bypass.
// order is the tie-breaker when results score the same
const PROVIDERS: LyricProvider[] = [lrclib, hymnalNet, ultimateGuitar, genius, letras, hymnary]

const CACHE_TTL = 10 * 60 * 1000
// a source that answers 403/429 (bot protection, rate limit) is skipped for a while instead of slowing every search
const BLOCKED_COOLDOWN = 10 * 60 * 1000
const PROVIDER_TIMEOUT = 15000

const searchCache = new Map<string, { time: number; results: LyricSearchResult[] }>()
const blockedUntil = new Map<string, number>()

function isBlocked(provider: LyricProvider) {
    const until = blockedUntil.get(provider.name)
    if (!until) return false
    if (Date.now() < until) return true
    blockedUntil.delete(provider.name)
    return false
}

function withTimeout<T>(promise: Promise<T>, ms: number, name: string): Promise<T> {
    let timer: NodeJS.Timeout
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${name} timed out after ${ms}ms`)), ms)
    })
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

function blockIfDenied(provider: LyricProvider, err: unknown) {
    if (err instanceof HttpError && (err.status === 403 || err.status === 429)) blockedUntil.set(provider.name, Date.now() + BLOCKED_COOLDOWN)
}

async function searchProvider(provider: LyricProvider, query: LyricQuery): Promise<LyricSearchResult[]> {
    if (isBlocked(provider)) return []
    if (provider.isConfigured && !provider.isConfigured()) return []

    try {
        return await withTimeout(provider.search(query), PROVIDER_TIMEOUT, provider.name)
    } catch (err) {
        blockIfDenied(provider, err)
        console.error(`Lyrics search failed (${provider.name}):`, err instanceof Error ? err.message : err)
        return []
    }
}

export class LyricSearch {
    static search = async (artist: string, title: string): Promise<LyricSearchResult[]> => {
        const query: LyricQuery = { artist: cleanQuery(artist), title: cleanQuery(title) }
        if (!query.title) return []

        const cacheKey = `${normalize(query.artist)}|${normalize(query.title)}`
        const cached = searchCache.get(cacheKey)
        if (cached && Date.now() - cached.time < CACHE_TTL) return cached.results

        const perProvider = await Promise.all(PROVIDERS.map((provider) => searchProvider(provider, query)))

        // best title match first; the stable sort keeps provider order for equal scores
        const scored = perProvider
            .flat()
            .map((result) => ({ result, score: scoreResult(query, result) }))
            .sort((a, b) => b.score - a.score)

        // some sources search the full lyric text and return songs whose title shares no word with the query: drop those
        // unless nothing matches by title (the user may have typed a lyric line)
        const titleMatches = scored.filter(({ score }) => score > 0)
        const results = (titleMatches.length ? titleMatches : scored).map(({ result }) => result)

        // an empty list is usually a temporary failure, so do not cache it
        if (results.length) searchCache.set(cacheKey, { time: Date.now(), results })
        return results
    }

    // the typed query and a corrected one (from the LLM) are searched together, the corrected query's songs go first
    static searchAll = async (artist: string, title: string, alternative?: LyricQuery): Promise<LyricSearchResult[]> => {
        const typed = LyricSearch.search(artist, title)
        if (!alternative?.title?.trim()) return typed

        const [corrected, original] = await Promise.all([LyricSearch.search(alternative.artist || "", alternative.title), typed])

        const seen = new Set<string>()
        return [...corrected, ...original].filter((song) => {
            const key = `${song.source}|${song.key}`
            if (seen.has(key)) return false
            seen.add(key)
            return true
        })
    }

    static get = async (song: LyricSearchResult): Promise<string> => {
        const provider = PROVIDERS.find((a) => a.name === song.source)
        if (!provider) return ""

        try {
            return await withTimeout(provider.get(song), PROVIDER_TIMEOUT, provider.name)
        } catch (err) {
            // a source that denies the lyrics page (e.g. Letras) would only list dead-end results, so stop offering it for a while
            blockIfDenied(provider, err)
            console.error(`Lyrics fetch failed (${provider.name}):`, err instanceof Error ? err.message : err)
            return ""
        }
    }
}
