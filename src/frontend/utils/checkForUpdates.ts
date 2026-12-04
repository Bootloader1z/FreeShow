import { get } from "svelte/store"
import { activePopup, alertUpdates, isDev, popupData, special } from "./../stores"
import { RELEASES_API } from "./appRepo"
import { pickLatestRelease, type UpdateData } from "./versionCompare"

export async function getUpdateData(currentVersion: string, includeBeta: boolean): Promise<UpdateData> {
    const response = await fetch(RELEASES_API)
    if (!response.ok) throw new Error(`Could not read the releases (HTTP ${response.status})`)

    // an error answer (e.g. rate limit) is an object, not a list
    const data = await response.json()
    if (!Array.isArray(data)) throw new Error(data?.message || "Unexpected answer from the releases API")

    return pickLatestRelease(data, includeBeta, currentVersion)
}

export function checkForUpdates(currentVersion: string) {
    if (get(isDev) || get(alertUpdates) === false) return
    const includeBeta = currentVersion.includes("-beta") || get(special).betaVersionAlert

    getUpdateData(currentVersion, includeBeta)
        .then(({ latestVersion, changelog, hasUpdate }) => {
            if (get(activePopup) !== null) return
            if (!hasUpdate) return

            popupData.set({ changelog, latestVersion })
            activePopup.set("new_update")
        })
        .catch((error) => {
            console.warn(error)
        })
}
