# shellcheck shell=bash
# Sourced by the app and renderer tests only when PLASMA_MEDIA3=1.
# Keep downloaded archives in a shared cache, but only pass jars from this
# build's verified lockfile to javac and D8.
media3_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cache="$media3_dir/../../.build/media3"
: "${out:?}" "${tools:?}"
mkdir -p "$cache" "$out/media3"
verify_media3() {
    echo "$1  $2" | shasum -a 256 -c - >/dev/null
}
fetch_media3() (
    local tmp
    tmp=$(mktemp "$cache/tmp.XXXXXX")
    trap 'rm -f "$tmp"' EXIT
    curl -q --proto '=https' -fsS --retry 2 "$1" -o "$tmp"
    verify_media3 "$2" "$tmp"
    mv "$tmp" "$3"
)
while read -r hash url; do
    archive="$cache/${url##*/}"
    if [ ! -f "$archive" ] || ! verify_media3 "$hash" "$archive"; then
        fetch_media3 "$url" "$hash" "$archive"
    fi
    jar="$archive"
    if [[ "$archive" = *.aar ]]; then
        name="${archive##*/}"
        jar="$out/media3/${name%.aar}.jar"
        unzip -p "$archive" classes.jar > "$jar"
        if [[ "$name" = media3-exoplayer-*.aar ]]; then
            rm -rf "$out/media3/res"
            unzip -q "$archive" 'res/*' -d "$out/media3"
            "$tools/aapt2" compile --dir "$out/media3/res" -o "$out/media3/res.zip"
        fi
    fi
    classpath="$classpath:$jar"
    # Kotlin metadata on AndroidX annotations is only needed by javac.
    if [[ "$jar" != */kotlin-stdlib-*.jar ]]; then libs+=("$jar"); fi
done < "$media3_dir/media3.sha256"
resources+=(-R "$out/media3/res.zip" --java "$out/media3/gen" --extra-packages androidx.media3.exoplayer)
sources+=("$media3_dir"/media3/dev/bloodnative/tour/*.java "$out/media3/gen/androidx/media3/exoplayer/R.java")
# The app already bundles the Apache 2.0 text with ZXing.
echo 'AndroidX Media3, ExifInterface, Annotation and Guava (including failureaccess) are licensed under Apache 2.0. See ZXing-LICENSE.txt.' > "$out/assets/Media3-NOTICE.txt"
