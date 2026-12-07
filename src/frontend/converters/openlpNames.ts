// Pure helpers for OpenLP/OpenLyrics verse names (no store imports, so they can be unit tested).
//
// OpenLyrics names a verse by type letter + number + optional part letter: "v1", "c2", "v1a", "v1b".
// A part letter means the verse was split over several slides, and <verseOrder> refers to the
// whole verse ("v1"), not to its parts.

export const OPENLP_GROUPS: Record<string, string> = { V: "verse", C: "chorus", P: "pre_chorus", B: "bridge", O: "tag", I: "intro", E: "outro" }

// full words some exporters use instead of the type letter
const WORD_TYPES: Record<string, string> = {
    verse: "V",
    chorus: "C",
    refrain: "C",
    prechorus: "P",
    bridge: "B",
    other: "O",
    tag: "O",
    intro: "I",
    introduction: "I",
    ending: "E",
    outro: "E"
}

export interface VerseName {
    /** normalized verse reference used by verseOrder, e.g. "v1" ("v1a" -> "v1", "v" -> "v1") */
    key: string
    /** part letter, e.g. "a" for "v1a" */
    part: string
    /** FreeShow global group id, empty if the name is not a known type */
    group: string
}

export function parseVerseName(rawName: string): VerseName {
    const name = (rawName || "").trim().toLowerCase()
    if (!name) return { key: "", part: "", group: "" }

    // "v1", "c2", "v1a", "v" (number missing)
    const short = name.match(/^([a-z])(\d*)([a-z]?)$/)
    if (short) {
        const [, letter, number, part] = short
        return { key: letter + (number || "1"), part, group: OPENLP_GROUPS[letter.toUpperCase()] || "" }
    }

    // "verse 1", "pre-chorus 2", "chorus"
    const compact = name.replace(/[\s-]+/g, "")
    const word = Object.keys(WORD_TYPES).find((w) => new RegExp(`^${w}\\d*[a-z]?$`).test(compact))
    if (word) {
        const [, number, part] = compact.slice(word.length).match(/^(\d*)([a-z]?)$/)!
        const type = WORD_TYPES[word]
        return { key: type.toLowerCase() + (number || "1"), part, group: OPENLP_GROUPS[type] }
    }

    return { key: name, part: "", group: "" }
}

/** Turn a space separated <verseOrder> into normalized verse keys ("v1 c1 v2" -> ["v1", "c1", "v2"]). */
export function parseVerseOrder(verseOrder: string | undefined): string[] {
    return (verseOrder || "")
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => parseVerseName(id).key)
}
