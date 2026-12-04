// Merges the per-architecture macOS update files (latest-mac-arm64.part.yml, latest-mac-x64.part.yml) into the single latest-mac.yml
// that electron-updater reads. Each file is written by electron-builder: version, a files list (url, sha512, size), path, sha512, releaseDate.
// No dependencies: the release job runs without "npm ci".
//
//   node scripts/mergeMacUpdate.js <folder>      reads the .part.yml files in the folder, writes latest-mac.yml, deletes the parts

const { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } = require("fs")
const { join } = require("path")

function parse(text, name) {
    const out = { files: [] }
    let current = null
    for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue
        let match
        if ((match = /^(version|path|sha512|releaseDate):\s*(.+)$/.exec(line))) {
            out[match[1]] = match[2].trim()
            current = null
        } else if (/^files:\s*$/.test(line)) {
            current = null
        } else if ((match = /^\s+- url:\s*(.+)$/.exec(line))) {
            current = { url: match[1].trim() }
            out.files.push(current)
        } else if (current && (match = /^\s+(sha512|size):\s*(.+)$/.exec(line))) {
            current[match[1]] = match[2].trim()
        } else {
            throw new Error(`${name}: unexpected line "${line}"`)
        }
    }
    if (!out.version || !out.files.length) throw new Error(`${name}: no version or files`)
    for (const file of out.files) if (!file.url || !file.sha512 || !file.size) throw new Error(`${name}: incomplete entry for ${file.url}`)
    return out
}

function merge(parts) {
    if (!parts.length) throw new Error("no update files to merge")
    const versions = new Set(parts.map((part) => part.version))
    if (versions.size > 1) throw new Error(`the update files are for different versions: ${[...versions].join(", ")}`)

    const files = []
    for (const part of parts) for (const file of part.files) if (!files.some((f) => f.url === file.url)) files.push(file)

    // the top-level path and sha512 are the first zip (electron-builder lists the Intel zip first)
    const base = parts.find((part) => /x64/.test(part.path || "")) || parts[0]
    const latest = parts
        .map((part) => part.releaseDate)
        .filter(Boolean)
        .sort()
        .pop()
    return { version: base.version, files, path: base.path, sha512: base.sha512, releaseDate: latest }
}

function stringify(data) {
    const lines = [`version: ${data.version}`, "files:"]
    for (const file of data.files) lines.push(`  - url: ${file.url}`, `    sha512: ${file.sha512}`, `    size: ${file.size}`)
    lines.push(`path: ${data.path}`, `sha512: ${data.sha512}`)
    if (data.releaseDate) lines.push(`releaseDate: ${data.releaseDate}`)
    return lines.join("\n") + "\n"
}

function main() {
    const folder = process.argv[2]
    if (!folder || !existsSync(folder)) throw new Error("usage: node scripts/mergeMacUpdate.js <folder>")

    const names = readdirSync(folder).filter((name) => /^latest-mac-.+\.part\.yml$/.test(name))
    const parts = names.map((name) => parse(readFileSync(join(folder, name), "utf8"), name))
    writeFileSync(join(folder, "latest-mac.yml"), stringify(merge(parts)))
    for (const name of names) unlinkSync(join(folder, name))
    console.log(`Merged ${names.join(", ")} into latest-mac.yml`)
}

module.exports = { parse, merge, stringify }

if (require.main === module) {
    try {
        main()
    } catch (err) {
        console.error(err.message)
        process.exit(1)
    }
}
