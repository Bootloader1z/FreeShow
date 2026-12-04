import { describe, expect, it } from "vitest"
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { parse, merge, stringify } = require("../scripts/mergeMacUpdate.js")

const part = (arch: string, date: string, version = "1.6.8-beta.8.fork.1") => `version: ${version}
files:
  - url: FreeShow-${version}-${arch}.zip
    sha512: zip${arch}==
    size: 100
  - url: FreeShow-${version}-${arch}.dmg
    sha512: dmg${arch}==
    size: 200
path: FreeShow-${version}-${arch}.zip
sha512: zip${arch}==
releaseDate: '${date}'
`

describe("merge macOS update files", () => {
    it("keeps the files of both architectures and the Intel zip as the main path", () => {
        const merged = merge([parse(part("arm64", "2026-12-05T01:00:00.000Z"), "a"), parse(part("x64", "2026-12-05T02:00:00.000Z"), "b")])
        expect(merged.files.map((f: { url: string }) => f.url)).toEqual(["FreeShow-1.6.8-beta.8.fork.1-arm64.zip", "FreeShow-1.6.8-beta.8.fork.1-arm64.dmg", "FreeShow-1.6.8-beta.8.fork.1-x64.zip", "FreeShow-1.6.8-beta.8.fork.1-x64.dmg"])
        expect(merged.path).toBe("FreeShow-1.6.8-beta.8.fork.1-x64.zip")
        expect(merged.sha512).toBe("zipx64==")
        // the value is kept exactly as electron-builder wrote it, quotes included
        expect(merged.releaseDate).toBe("'2026-12-05T02:00:00.000Z'")
    })

    it("works with only one architecture (the Intel build is optional)", () => {
        const merged = merge([parse(part("arm64", "2026-12-05T01:00:00.000Z"), "a")])
        expect(merged.files.map((f: { url: string }) => f.url)).toEqual(["FreeShow-1.6.8-beta.8.fork.1-arm64.zip", "FreeShow-1.6.8-beta.8.fork.1-arm64.dmg"])
        expect(merged.path).toBe("FreeShow-1.6.8-beta.8.fork.1-arm64.zip")
    })

    it("writes a file that reads back the same", () => {
        const merged = merge([parse(part("arm64", "2026-12-05T01:00:00.000Z"), "a"), parse(part("x64", "2026-12-05T01:00:00.000Z"), "b")])
        expect(parse(stringify(merged), "merged")).toEqual(merged)
    })

    it("refuses to mix versions or read a file it does not understand", () => {
        expect(() => merge([parse(part("arm64", "d"), "a"), parse(part("x64", "d", "1.6.8-beta.9.fork.1"), "b")])).toThrow(/different versions/)
        expect(() => parse("version: 1\nsomething: odd\n", "x")).toThrow(/unexpected line/)
        expect(() => merge([])).toThrow(/no update files/)
    })
})
