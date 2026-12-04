// Fork version helper. Fork versions are "<upstream version>.fork.<n>" (1.6.8-beta.8.fork.1), or "<upstream version>-fork.<n>" when the
// upstream version is stable (1.7.0-fork.1). See FORK_VERSIONING.md.
//
//   node scripts/forkVersion.js                      -> next fork build of the current upstream version (fork.1 -> fork.2)
//   node scripts/forkVersion.js --upstream 1.6.8-beta.8   -> after merging upstream: 1.6.8-beta.8.fork.1
//   node scripts/forkVersion.js --from 1.6.8-beta.7.fork.4 --dry   -> only print the result, change nothing
//
// It updates package.json and package-lock.json and prints the commit and tag commands. It does not commit, tag or push.

const { execFileSync } = require("child_process")
const { readFileSync } = require("fs")
const { join } = require("path")

// A pre-release upstream version (1.6.8-beta.8) takes ".fork.<n>" as more pre-release parts. A stable one (1.7.0) has no pre-release
// part yet, so it takes "-fork.<n>" (1.7.0.fork.1 would not be a valid semver version).
const FORK_SUFFIX = /^(.+?)[.-]fork\.(\d+)$/
const UPSTREAM_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/

const withFork = (upstream, n) => `${upstream}${upstream.includes("-") ? "." : "-"}fork.${n}`

function nextForkVersion(current) {
    const match = FORK_SUFFIX.exec(current)
    if (match) return withFork(match[1], Number(match[2]) + 1)
    if (!UPSTREAM_VERSION.test(current)) throw new Error(`"${current}" is not a version like 1.6.8 or 1.6.8-beta.7`)
    return withFork(current, 1)
}

function upstreamForkVersion(upstream) {
    if (FORK_SUFFIX.test(upstream) || !UPSTREAM_VERSION.test(upstream)) throw new Error(`"${upstream}" is not an upstream version like 1.6.8 or 1.6.8-beta.8`)
    return withFork(upstream, 1)
}

function getArg(name) {
    const index = process.argv.indexOf(name)
    return index === -1 ? null : process.argv[index + 1] || ""
}

function main() {
    const dry = process.argv.includes("--dry")
    const root = join(__dirname, "..")
    const current = getArg("--from") ?? JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version

    const upstream = getArg("--upstream")
    const next = upstream === null ? nextForkVersion(current) : upstreamForkVersion(upstream)

    if (dry) {
        console.log(next)
        return
    }

    // npm updates package.json and package-lock.json together
    execFileSync("npm", ["version", next, "--no-git-tag-version", "--ignore-scripts"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" })

    console.log(`\nVersion: ${current} -> ${next}\n\nNext:\n  git commit -am "Release v${next}"\n  git tag v${next}\n  git push origin HEAD v${next}\n\nThe tag builds the installers and publishes the GitHub release the app's update check reads.`)
}

try {
    main()
} catch (err) {
    console.error(err.message)
    process.exit(1)
}
