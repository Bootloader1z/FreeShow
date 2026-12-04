#!/bin/bash
# Checks that a built macOS app is for one processor: the main executable and every native module must contain it.
# Prebuilt modules that ship one file per processor (e.g. @discordjs/opus/prebuild/...-darwin-x64-...) are fine as long as the file
# for this processor is present, because only that one is loaded.
#
#   scripts/checkMacArch.sh <path to FreeShow.app> <arm64|x86_64>
set -u
app="$1"
expect="$2"
case "$expect" in
    arm64) other="x64" ; tag="arm64" ;;
    x86_64) other="arm64" ; tag="x64" ;;
    *) echo "expected arm64 or x86_64" ; exit 2 ;;
esac

main=$(lipo -archs "$app/Contents/MacOS/FreeShow")
echo "main executable: $main"
[ "$main" = "$expect" ] || { echo "::error::main executable is [$main], expected $expect"; exit 1; }

bad=0
count=0
while IFS= read -r f; do
    # a file named for the other processor is its prebuild, not used on this one; build-tmp* is a compiler leftover that is never loaded
    case "$f" in *"darwin-$other"*|*/build-tmp*) continue ;; esac
    count=$((count + 1))
    archs=$(lipo -archs "$f" 2>/dev/null || true)
    case " $archs " in
        *" $expect "*) ;;
        *) echo "::error::${f#"$app"/} has [$archs], expected $expect" ; bad=1 ;;
    esac
done < <(find "$app" -type f \( -name "*.node" -o -name "*.dylib" \))

# the opus module has a prebuild for each processor: this processor's file must be there
opus=$(find "$app" -type f -path "*opus*" -name "opus.node" -path "*darwin-$tag*" | wc -l | tr -d ' ')
[ "$opus" -ge 1 ] || { echo "::error::no opus.node for darwin-$tag" ; bad=1 ; }

[ "$bad" = 0 ] || exit 1
echo "$count native files checked, all contain $expect"
