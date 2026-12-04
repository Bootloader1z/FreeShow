// Semantic version comparison and update selection, kept free of stores and fetch so it can be unit tested.
//
// Fork versions are "<upstream version>.fork.<n>", e.g. 1.6.8-beta.7.fork.1. Every dot-separated part is compared on its own
// (numbers as numbers), so beta.10 is above beta.9 and fork.10 is above fork.2.

interface ParsedVersion {
    numbers: [number, number, number]
    pre: string[]
}

const VERSION_REGEX = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

export function parseVersion(version: string): ParsedVersion | null {
    const match = VERSION_REGEX.exec((version || "").trim())
    if (!match) return null

    return { numbers: [Number(match[1]), Number(match[2]), Number(match[3])], pre: match[4] ? match[4].split(".") : [] }
}

const isNumeric = (part: string) => /^\d+$/.test(part)

function comparePre(a: string[], b: string[]) {
    // a release is above any pre-release of the same version
    if (!a.length || !b.length) return a.length === b.length ? 0 : a.length ? -1 : 1

    for (let i = 0; i < Math.min(a.length, b.length); i++) {
        if (a[i] === b[i]) continue

        const aNumeric = isNumeric(a[i])
        const bNumeric = isNumeric(b[i])
        if (aNumeric && bNumeric) return Number(a[i]) < Number(b[i]) ? -1 : 1
        if (aNumeric !== bNumeric) return aNumeric ? -1 : 1
        return a[i] < b[i] ? -1 : 1
    }

    // all shared parts are equal: the longer one is higher (beta.7.fork.1 is above beta.7)
    return a.length === b.length ? 0 : a.length < b.length ? -1 : 1
}

/** -1, 0 or 1. Returns null when either version is not valid. */
export function compareVersions(a: string, b: string): -1 | 0 | 1 | null {
    const left = parseVersion(a)
    const right = parseVersion(b)
    if (!left || !right) return null

    for (let i = 0; i < 3; i++) {
        if (left.numbers[i] !== right.numbers[i]) return left.numbers[i] < right.numbers[i] ? -1 : 1
    }

    return comparePre(left.pre, right.pre)
}

export interface ReleaseInfo {
    tag_name?: string
    draft?: boolean
    prerelease?: boolean
    body?: string | null
}

export interface UpdateData {
    latestVersion: string
    changelog: string
    hasUpdate: boolean
}

/**
 * Picks the newest published release (by version, not by the order the API returned them).
 * Without beta alerts the newest non-pre-release is used, or the newest pre-release when the repository only has those.
 * An update is only offered when the release is above the running version.
 */
export function pickLatestRelease(releases: ReleaseInfo[], includeBeta: boolean, currentVersion: string): UpdateData {
    const published = releases.filter((release) => !release.draft && release.tag_name && parseVersion(release.tag_name)).sort((a, b) => -(compareVersions(a.tag_name!, b.tag_name!) || 0))

    const latestAll = published[0]
    const latestStable = published.find((release) => !release.prerelease)
    const latest = includeBeta ? latestAll : latestStable || latestAll

    const latestVersion = latest?.tag_name?.replace(/^v/i, "") || ""
    const comparison = latestVersion ? compareVersions(latestVersion, currentVersion) : null
    // a running version that is not a valid version (a development build) falls back to "different"
    const hasUpdate = !!latestVersion && (comparison === null ? latestVersion !== currentVersion : comparison > 0)

    return { latestVersion, changelog: latest?.body || "", hasUpdate }
}
