import { execFileSync } from "child_process"
import { join } from "path"
import { describe, expect, it } from "vitest"

const script = join(__dirname, "..", "scripts", "forkVersion.js")
const run = (...args: string[]) => execFileSync("node", [script, "--dry", ...args], { encoding: "utf8" }).trim()
const fails = (...args: string[]) => {
    try {
        run(...args)
        return false
    } catch {
        return true
    }
}

describe("fork version script", () => {
    it("bumps the fork number of the current upstream version", () => {
        expect(run("--from", "1.6.8-beta.7.fork.1")).toBe("1.6.8-beta.7.fork.2")
        expect(run("--from", "1.6.8-beta.7.fork.9")).toBe("1.6.8-beta.7.fork.10")
    })

    it("starts at fork.1 from a plain upstream version", () => {
        expect(run("--from", "1.6.8-beta.7")).toBe("1.6.8-beta.7.fork.1")
        expect(run("--from", "1.7.0")).toBe("1.7.0-fork.1")
    })

    it("uses a dash after a stable upstream version, so the result is valid semver", () => {
        expect(run("--from", "1.7.0-fork.1")).toBe("1.7.0-fork.2")
        expect(run("--from", "1.7.0-fork.9", "--upstream", "1.7.1")).toBe("1.7.1-fork.1")
        expect(run("--upstream", "1.7.0")).toBe("1.7.0-fork.1")
    })

    it("restarts at fork.1 on a new upstream version", () => {
        expect(run("--from", "1.6.8-beta.7.fork.4", "--upstream", "1.6.8-beta.8")).toBe("1.6.8-beta.8.fork.1")
    })

    it("rejects versions it does not understand", () => {
        expect(fails("--from", "local")).toBe(true)
        expect(fails("--upstream", "1.6.8-beta.8.fork.2")).toBe(true)
        expect(fails("--upstream", "latest")).toBe(true)
    })
})
