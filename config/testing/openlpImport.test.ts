import { _electron as electron } from "playwright"
import { expect, test } from "@playwright/test"
import fs from "fs"
import path from "path"
import tmp from "tmp"

const timeoutMs = 2_000
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// OpenLP verse names with part letters (v1a, v1b) are what used to lose their groups
const OPENLP = `<?xml version='1.0' encoding='UTF-8'?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8" createdIn="OpenLP 3.1.7" modifiedDate="2024-07-13T12:34:02">
  <properties>
    <titles><title>E2E OpenLP Song</title></titles>
    <verseOrder>v1 c1</verseOrder>
    <authors><author>Test Author</author></authors>
  </properties>
  <lyrics>
    <verse name="v1a"><lines>First verse line one<br/>First verse line two</lines></verse>
    <verse name="v1b"><lines>First verse line three<br/>First verse line four</lines></verse>
    <verse name="c1"><lines>Chorus line one<br/>Chorus line two</lines></verse>
  </lyrics>
</song>`

test("Manual OpenLP/OpenLyrics import assigns groups and metadata", async () => {
    const files = tmp.dirSync({ unsafeCleanup: true })
    const write = (name: string, content: string) => {
        const filePath = path.join(files.name, name)
        fs.writeFileSync(filePath, content)
        return filePath
    }
    const selected = [write("openlp song (Test Author).xml", OPENLP)]

    // FS_MOCK_STORE_PATH only isolates the config file. Without a dataPath in it the app falls back to
    // ~/Documents/FreeShow (the real library), so point it at a throwaway data folder before launch.
    const tmpSettingFolder = tmp.dirSync({ unsafeCleanup: true })
    const tmpDataFolder = tmp.dirSync({ unsafeCleanup: true })
    fs.writeFileSync(path.join(tmpSettingFolder.name, "config.json"), JSON.stringify({ dataPath: tmpDataFolder.name }))

    const electronApp = await electron.launch({
        args: [".", "--no-sandbox"],
        env: { ...process.env, NODE_ENV: "production", FS_MOCK_STORE_PATH: tmpSettingFolder.name }
    })

    // the data folder picker of the first-run setup and the import picker both use showOpenDialog
    await electronApp.evaluate(
        async ({ dialog }, { dataFolder, songFiles }) => {
            let importPicks = 0
            dialog.showOpenDialog = async (...args: any[]): Promise<any> => {
                const options = args[args.length - 1] || {}
                // multi-select dialog = the song import, the single folder dialog = data location
                if (options.properties?.includes("multiSelections")) {
                    importPicks++
                    return { canceled: false, filePaths: songFiles }
                }
                return { canceled: false, filePaths: [dataFolder] }
            }
            ;(globalThis as any).__importPicks = () => importPicks
        },
        { dataFolder: tmpDataFolder.name, songFiles: selected }
    )

    await electronApp.waitForEvent("window")
    await delay(5_000)

    let window = electronApp.windows().find((w) => w.url().includes("index.html"))
    for (let i = 0; i < 20 && !window; i++) {
        await delay(500)
        window = electronApp.windows().find((w) => w.url().includes("index.html"))
    }
    if (!window) window = await electronApp.firstWindow()

    try {
        await window
            .locator(".popup button.start, .top")
            .first()
            .waitFor({ timeout: 10 * timeoutMs })

        const setupStart = window.locator(".popup button.start")
        let didSetup = false
        if ((await setupStart.count()) > 0) {
            const setupPopup = window.locator(".popup")
            await setupPopup
                .locator(".dropdown-trigger")
                .first()
                .click({ timeout: 5 * timeoutMs })
            await setupPopup.locator("li[role=option]").filter({ hasText: "English" }).first().click({ timeout: timeoutMs })
            await setupPopup.locator(".button-trigger").first().click({ timeout: timeoutMs })
            await setupStart.click({ timeout: timeoutMs })
            didSetup = true
        }

        const skipGuide = window.locator("#guideButtons").getByText("Skip")
        if (didSetup) await skipGuide.waitFor({ timeout: 5 * timeoutMs })
        if ((await skipGuide.count()) > 0) await skipGuide.click({ timeout: timeoutMs })

        // the Import button lives on the Shows tab of the drawer (the Media tab is the default)
        await window.getByText("Shows", { exact: true }).first().click({ timeout: timeoutMs })
        await window
            .locator("[data-title^='Import']")
            .first()
            .click({ timeout: 5 * timeoutMs })

        // every manual format button must be reachable in the popup
        const popup = window.locator(".popup")
        for (const name of ["Text file", "CSV", "ChordPro", "Word", "ProPresenter", "EasyWorship", "VideoPsalm", "OpenLP/OpenLyrics", "OpenSong", "MediaShout", "Quelea", "SoftProjector", "Songbeamer", "Easyslides", "VerseVIEW"]) {
            const button = popup.locator("button", { has: window.getByText(name, { exact: true }) })
            await button.scrollIntoViewIfNeeded({ timeout: 5 * timeoutMs })
            await expect(button).toBeVisible()
            const box = (await button.boundingBox())!
            expect(box.y + box.height, `${name} is inside the window`).toBeLessThanOrEqual(await window.evaluate(() => window.innerHeight))
        }
        await window.screenshot({ path: "test-output/screenshots/import-popup.png" })

        await popup.locator("button", { has: window.getByText("OpenLP/OpenLyrics", { exact: true }) }).click({ timeout: timeoutMs })

        // the file picker was used once
        await expect.poll(() => electronApp.evaluate(() => (globalThis as any).__importPicks()), { timeout: 10 * timeoutMs }).toBe(1)

        await expect(window.getByText("E2E OpenLP Song").first()).toBeVisible({ timeout: 15 * timeoutMs })

        // the OpenLP song kept its groups: v1a + v1b -> verse, c1 -> chorus (this was the original bug)
        await window.getByText("E2E OpenLP Song").first().click({ timeout: timeoutMs })
        const slides = window.locator(".slide")
        await expect(slides.filter({ hasText: "First verse line one" }).getByText("Verse", { exact: true })).toBeVisible({ timeout: 5 * timeoutMs })
        await expect(slides.filter({ hasText: "Chorus line one" }).getByText("Chorus", { exact: true })).toBeVisible({ timeout: timeoutMs })
        await expect(window.getByText("Test Author").first()).toBeVisible({ timeout: timeoutMs })

        await window.screenshot({ path: "test-output/screenshots/openlp-import.png" })
    } catch (ex) {
        console.log("Taking screenshot")
        await window.screenshot({ path: "test-output/screenshots/openlp-import-failed.png" })
        throw ex
    } finally {
        // always close the app, a leftover Electron process breaks the next launch
        const electronProcess = electronApp.process()
        await Promise.race([electronApp.close(), delay(5_000)]).catch(() => {})
        try {
            if (electronProcess?.pid && !electronProcess.killed) electronProcess.kill("SIGKILL")
        } catch {
            // already exited
        }
    }

    files.removeCallback()
    tmpDataFolder.removeCallback()
    tmpSettingFolder.removeCallback()
})
