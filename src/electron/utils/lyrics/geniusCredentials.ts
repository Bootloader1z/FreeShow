import { getStoreValue, setStoreValue } from "../../data/store"

export interface GeniusCredentials {
    clientId: string
    clientSecret: string
}

// stored with the other secrets (same store as the Canva and AI keys), never in code or env files
export function getGeniusCredentials(): GeniusCredentials | null {
    const secrets = getStoreValue({ file: "ACCESS", key: "secrets" }) || {}
    const clientId: string = secrets.geniusClientId || ""
    const clientSecret: string = secrets.geniusClientSecret || ""
    return clientId && clientSecret ? { clientId, clientSecret } : null
}

// null removes the saved credentials
export function saveGeniusCredentials(credentials: GeniusCredentials | null) {
    const { geniusClientId, geniusClientSecret, ...secrets } = getStoreValue({ file: "ACCESS", key: "secrets" }) || {}
    const value = credentials ? { ...secrets, geniusClientId: credentials.clientId, geniusClientSecret: credentials.clientSecret } : secrets
    setStoreValue({ file: "ACCESS", key: "secrets", value })
}
