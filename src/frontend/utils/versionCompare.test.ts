import { describe, expect, it } from "vitest"
import { compareVersions, parseVersion, pickLatestRelease } from "./versionCompare"

describe("compareVersions", () => {
    it("orders releases and pre-releases", () => {
        expect(compareVersions("1.6.8", "1.6.8-beta.7")).toBe(1)
        expect(compareVersions("1.6.9-beta.1", "1.6.8")).toBe(1)
        expect(compareVersions("1.6.8-beta.7", "1.6.8-beta.7")).toBe(0)
        expect(compareVersions("v1.6.8-beta.7", "1.6.8-beta.7")).toBe(0)
    })

    it("compares numbers as numbers, not text", () => {
        expect(compareVersions("1.6.8-beta.10", "1.6.8-beta.9")).toBe(1)
        expect(compareVersions("1.10.0", "1.9.0")).toBe(1)
        expect(compareVersions("1.6.8-beta.7.fork.10", "1.6.8-beta.7.fork.2")).toBe(1)
    })

    it("puts a fork build above its upstream version and below the next upstream beta", () => {
        expect(compareVersions("1.6.8-beta.7.fork.1", "1.6.8-beta.7")).toBe(1)
        expect(compareVersions("1.6.8-beta.7.fork.2", "1.6.8-beta.7.fork.1")).toBe(1)
        expect(compareVersions("1.6.8-beta.8", "1.6.8-beta.7.fork.9")).toBe(1)
        expect(compareVersions("1.6.8-beta.8.fork.1", "1.6.8-beta.7.fork.9")).toBe(1)
    })

    it("ignores build metadata and rejects invalid versions", () => {
        expect(compareVersions("1.6.8+abc", "1.6.8+xyz")).toBe(0)
        expect(compareVersions("local", "1.6.8")).toBeNull()
        expect(parseVersion("1.6")).toBeNull()
        expect(parseVersion("")).toBeNull()
    })
})

describe("pickLatestRelease", () => {
    const release = (tag: string, extra: object = {}) => ({ tag_name: tag, draft: false, prerelease: tag.includes("-"), body: `notes ${tag}`, ...extra })

    it("uses the highest version whatever order the API returns", () => {
        const result = pickLatestRelease([release("v1.6.8-beta.7.fork.2"), release("v1.6.8-beta.7.fork.10"), release("v1.6.8-beta.7.fork.1")], true, "1.6.8-beta.7.fork.1")
        expect(result).toEqual({ latestVersion: "1.6.8-beta.7.fork.10", changelog: "notes v1.6.8-beta.7.fork.10", hasUpdate: true })
    })

    it("offers no update when running the latest or a newer build", () => {
        const releases = [release("v1.6.8-beta.7.fork.1")]
        expect(pickLatestRelease(releases, true, "1.6.8-beta.7.fork.1").hasUpdate).toBe(false)
        expect(pickLatestRelease(releases, true, "1.6.8-beta.7.fork.2").hasUpdate).toBe(false)
        expect(pickLatestRelease(releases, true, "1.6.8").hasUpdate).toBe(false)
    })

    it("skips drafts and tags that are not versions", () => {
        const result = pickLatestRelease([release("v9.9.9", { draft: true }), release("nightly"), release("v1.6.8-beta.7.fork.1")], true, "1.6.8-beta.7")
        expect(result.latestVersion).toBe("1.6.8-beta.7.fork.1")
        expect(result.hasUpdate).toBe(true)
    })

    it("prefers a stable release without beta alerts, and falls back when there is none", () => {
        const mixed = [release("v1.7.0-beta.1"), release("v1.6.8")]
        expect(pickLatestRelease(mixed, false, "1.6.0").latestVersion).toBe("1.6.8")
        expect(pickLatestRelease(mixed, true, "1.6.0").latestVersion).toBe("1.7.0-beta.1")
        expect(pickLatestRelease([release("v1.6.8-beta.7.fork.1")], false, "1.6.0").latestVersion).toBe("1.6.8-beta.7.fork.1")
    })

    it("handles an empty repository and a development build", () => {
        expect(pickLatestRelease([], true, "1.6.8")).toEqual({ latestVersion: "", changelog: "", hasUpdate: false })
        expect(pickLatestRelease([release("v1.6.8-beta.7.fork.1")], true, "dev").hasUpdate).toBe(true)
    })
})
