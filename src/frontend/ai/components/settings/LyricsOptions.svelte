<script lang="ts">
    import Title from "../../../components/input/Title.svelte"
    import MaterialToggleSwitch from "../../../components/inputs/MaterialToggleSwitch.svelte"
    import { ai } from "../../../stores"

    $: settings = $ai.lyrics || {}
    $: hasLlm = !!$ai.llm?.provider && $ai.llm.provider !== "none"

    function updateValue(key: string, value: any) {
        ai.update((a) => {
            if (!a.lyrics) a.lyrics = {}
            a.lyrics[key] = value
            return a
        })
    }
</script>

<Title label="show.song" icon="music" />

<MaterialToggleSwitch label="ai.christian_only" checked={!!settings.christianOnly} defaultValue={false} disabled={!hasLlm} on:change={(e) => updateValue("christianOnly", e.detail)} />
<MaterialToggleSwitch label="ai.smart_lyric_search" checked={!!settings.smartSearch} defaultValue={false} disabled={!hasLlm} on:change={(e) => updateValue("smartSearch", e.detail)} />
