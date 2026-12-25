#!/usr/bin/env bash
# Builds VOX Owner and VOX Admin Android apps (self-updating Trusted Web Activity launchers) without Gradle.
#   aapt2 -> javac -> d8 -> package -> zipalign -> apksigner
# Release defaults (versionCode, versionName) come from release.json; VERSION_CODE / VERSION_NAME override.
# Works with Termux's /tmp/opencode SDK, GitHub Actions' ANDROID_HOME toolchain, or tools on PATH.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SDK="${SDK:-/tmp/opencode}"
ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$ANDROID_HOME" ] && [ -d "/usr/local/lib/android/sdk" ]; then
    ANDROID_HOME="/usr/local/lib/android/sdk"
fi

if [ -n "$ANDROID_HOME" ] && [ -d "$ANDROID_HOME/build-tools" ]; then
    BT_LATEST="$(ls -d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -1 || true)"
    if [ -n "$BT_LATEST" ] && [ -d "$BT_LATEST" ]; then
        PATH="$BT_LATEST:$PATH"
    fi
fi
export PATH

find_android_jar() {
    local f latest
    for f in \
        "${ANDROID_JAR:-}" \
        "$SDK/sdk-platform/android-34/android.jar" \
        "${ANDROID_HOME:+$ANDROID_HOME/platforms/android-34/android.jar}" \
        "${ANDROID_HOME:+$ANDROID_HOME/platforms/android-35/android.jar}" \
        "${ANDROID_HOME:+$ANDROID_HOME/platforms/android-36/android.jar}"; do
        if [ -n "$f" ] && [ -f "$f" ]; then printf '%s\n' "$f"; return 0; fi
    done
    if [ -n "$ANDROID_HOME" ] && [ -d "$ANDROID_HOME/platforms" ]; then
        latest="$(find "$ANDROID_HOME/platforms" -mindepth 2 -maxdepth 2 -name android.jar 2>/dev/null | sort -V | tail -1 || true)"
        if [ -n "$latest" ] && [ -f "$latest" ]; then printf '%s\n' "$latest"; return 0; fi
    fi
    return 1
}

find_d8_jar() {
    local f
    for f in \
        "${D8:-}" \
        "$SDK/sdk-bt37/android-37.0/lib/d8.jar" \
        "$SDK"/sdk-bt*/android-*/lib/d8.jar; do
        if [ -n "$f" ] && [ -f "$f" ]; then printf '%s\n' "$f"; return 0; fi
    done
    if [ -n "$ANDROID_HOME" ] && [ -d "$ANDROID_HOME/build-tools" ]; then
        while IFS= read -r f; do
            if [ -n "$f" ] && [ -f "$f" ]; then printf '%s\n' "$f"; return 0; fi
        done < <(ls -1 "$ANDROID_HOME"/build-tools/*/lib/d8.jar 2>/dev/null | sort -Vr)
    fi
    return 1
}

if [ -z "${ANDROID_JAR:-}" ]; then ANDROID_JAR="$(find_android_jar || true)"; fi
if [ -z "${D8:-}" ]; then D8="$(find_d8_jar || true)"; fi
BROWSER_CLS="${BROWSER_CLS:-$ROOT/vendor/androidx-browser-cls}"
if [ ! -d "$BROWSER_CLS/androidx/browser/customtabs" ] && [ -d "$SDK/androidx/cls/androidx/browser/customtabs" ]; then
    BROWSER_CLS="$SDK/androidx/cls"
fi
if [ -z "${LOGO:-}" ]; then
    for f in "$ROOT/../vox-website/assets/logo.png" "$ROOT/../assets/logo.png" "$ROOT/logo.png"; do
        if [ -f "$f" ]; then LOGO="$f"; break; fi
    done
fi
SITE_ORIGIN="${SITE_ORIGIN:-https://voxwebsite.pages.dev}"
UPDATE_ORIGIN="${UPDATE_ORIGIN:-https://wegalad-netizen.github.io}"
RELEASE_FILE="${RELEASE_FILE:-$ROOT/release.json}"

RELEASE_VERSION_CODE=""
RELEASE_VERSION_NAME=""
if [ -f "$RELEASE_FILE" ]; then
    RELEASE_VERSION_CODE="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["versionCode"])' "$RELEASE_FILE")"
    RELEASE_VERSION_NAME="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["versionName"])' "$RELEASE_FILE")"
fi
VERSION_CODE="${VERSION_CODE:-$RELEASE_VERSION_CODE}"
VERSION_NAME="${VERSION_NAME:-$RELEASE_VERSION_NAME}"

case "$VERSION_CODE" in
    ''|*[!0-9]*) echo "VERSION_CODE must be a positive integer"; exit 1 ;;
esac
[ "$VERSION_CODE" -ge 1 ] || { echo "VERSION_CODE must be a positive integer"; exit 1; }
[ -n "$VERSION_NAME" ] || { echo "VERSION_NAME must not be empty"; exit 1; }

for f in "$ANDROID_JAR" "$D8"; do
    [ -n "$f" ] && [ -f "$f" ] || { echo "missing Android build tool (set SDK, ANDROID_HOME, ANDROID_JAR or D8)"; exit 1; }
done
for tool in aapt2 zipalign apksigner javac java keytool python3; do
    command -v "$tool" >/dev/null 2>&1 || { echo "missing $tool"; exit 1; }
done
[ -d "$BROWSER_CLS/androidx/browser/customtabs" ] || { echo "missing extracted AndroidX classes at $BROWSER_CLS"; exit 1; }
[ -f "$BROWSER_CLS/../classes.jar" ] || { echo "missing AndroidX classes.jar next to $BROWSER_CLS"; exit 1; }
[ -n "${LOGO:-}" ] && [ -f "$LOGO" ] || { echo "missing logo (set LOGO=...)"; exit 1; }

mkdir -p "$ROOT/build" "$ROOT/dist" "$ROOT/keys"

ensure_keystore() {
    local app="$1" cn="$2"
    local ks="$ROOT/keys/$app.keystore"
    local passfile="$ROOT/keys/$app.pass"
    if [ ! -f "$ks" ]; then
        if [ "${REQUIRE_EXISTING_KEYS:-0}" = "1" ] || [ -n "${CI:-}" ]; then
            echo "missing release keystore $ks; refusing to generate a new key in CI" >&2
            exit 1
        fi
        echo "==> generating release keystore for $app"
        openssl rand -hex 24 > "$passfile"
        chmod 600 "$passfile"
        keytool -genkeypair -keystore "$ks" -storepass "$(cat "$passfile")" -keypass "$(cat "$passfile")" \
            -alias "vox-$app" -keyalg RSA -keysize 3072 -validity 10000 \
            -dname "CN=$cn, OU=VOX Studio, O=VOX, C=LK" -noprompt >/dev/null 2>&1
        chmod 600 "$ks"
    fi
    [ -f "$passfile" ] || { echo "missing $passfile for existing keystore $ks"; exit 1; }
}

build_app() {
    local app="$1" pkg="$2" label="$3" role_word="$4" accent="$5" accent_dim="$6" tagline="$7" status="$8" out="$9"
    local stage="$ROOT/build/$app"
    local ks="$ROOT/keys/$app.keystore"
    local passfile="$ROOT/keys/$app.pass"
    local pkg_path="${pkg//./\/}"

    echo "=============================================="
    echo "==> building $label ($pkg)"
    echo "=============================================="
    ensure_keystore "$app" "VOX $role_word"

    rm -rf "$stage"
    mkdir -p "$stage/gen" "$stage/classes" "$stage/dex" "$stage/src/$pkg_path" \
        "$stage/src/androidx/browser/customtabs" "$stage/res" "$stage/browser/androidx/browser/customtabs"

    cp -R "$ROOT/template/res/." "$stage/res/"
    cp -R "$BROWSER_CLS/android/support" "$stage/browser/"

    # Copy only the AndroidX browser classes needed to bind a Custom Tabs session (no core deps).
    for pattern in 'CustomTabsClient*.class' 'CustomTabsSession*.class' 'CustomTabsCallback*.class' \
                   'CustomTabsServiceConnection*.class' 'CustomTabsFeatures*.class' \
                   'EngagementSignalsCallback*.class'; do
        for f in "$BROWSER_CLS/androidx/browser/customtabs"/$pattern; do
            [ -f "$f" ] && cp "$f" "$stage/browser/androidx/browser/customtabs/"
        done
    done

    APP_ROOT="$ROOT" APP_STAGE="$stage" APP_PKG="$pkg" APP_LABEL="$label" APP_ROLE="$role_word" \
    APP_ACCENT="$accent" APP_ACCENT_DIM="$accent_dim" APP_TAGLINE="$tagline" APP_STATUS="$status" \
    APP_URL="$SITE_ORIGIN/studio?login=1&app=$app" \
    APP_UPDATE_URL="$UPDATE_ORIGIN/updates/$app.json" \
    python3 - <<'PY'
import os, shutil

root = os.environ["APP_ROOT"]
stage = os.environ["APP_STAGE"]
pkg = os.environ["APP_PKG"]
url = os.environ["APP_URL"]
replacements = {
    "__PACKAGE__": pkg,
    "__LAUNCH_URL__": url,
    "__UPDATE_MANIFEST_URL__": os.environ["APP_UPDATE_URL"],
    "__APP_NAME__": os.environ["APP_LABEL"],
    "__ROLE_TAGLINE__": os.environ["APP_TAGLINE"],
    "__STATUS__": os.environ["APP_STATUS"],
    "__ACCENT__": os.environ["APP_ACCENT"],
    "__ACCENT_DIM__": os.environ["APP_ACCENT_DIM"],
}

def render(src, dst, names):
    text = open(src, encoding="utf-8").read()
    for key in names:
        text = text.replace(key, replacements[key])
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(dst, "w", encoding="utf-8").write(text)

pkg_dir = os.path.join(stage, "src", *pkg.split("."))
render(os.path.join(root, "template/MainActivity.java"),
       os.path.join(pkg_dir, "MainActivity.java"),
       ["__PACKAGE__", "__LAUNCH_URL__", "__UPDATE_MANIFEST_URL__"])
render(os.path.join(root, "template/AppUpdate.java"),
       os.path.join(pkg_dir, "AppUpdate.java"), ["__PACKAGE__"])
render(os.path.join(root, "template/UpdateFileProvider.java"),
       os.path.join(pkg_dir, "UpdateFileProvider.java"), ["__PACKAGE__"])
shutil.copyfile(os.path.join(root, "template/VoxSessionExtras.java"),
                os.path.join(stage, "src/androidx/browser/customtabs/VoxSessionExtras.java"))
render(os.path.join(root, "template/AndroidManifest.xml"),
       os.path.join(stage, "AndroidManifest.xml"), ["__PACKAGE__"])
render(os.path.join(root, "template/res/values/colors.xml"),
       os.path.join(stage, "res/values/colors.xml"), ["__ACCENT__", "__ACCENT_DIM__"])
render(os.path.join(root, "template/res/values/strings.xml"),
       os.path.join(stage, "res/values/strings.xml"),
       ["__APP_NAME__", "__ROLE_TAGLINE__", "__STATUS__"])
PY

    echo "==> icons"
    python3 "$ROOT/tools/make_icons.py" --res "$stage/res" --accent "$accent" --label "$role_word" \
        --logo "$LOGO" --preview "$ROOT/dist/preview-$app.png" >/dev/null

    echo "==> aapt2 compile"
    aapt2 compile --dir "$stage/res" -o "$stage/res.zip"

    echo "==> aapt2 link"
    aapt2 link -o "$stage/base.apk" \
        -I "$ANDROID_JAR" \
        --manifest "$stage/AndroidManifest.xml" \
        --java "$stage/gen" \
        --min-sdk-version 26 \
        --target-sdk-version 34 \
        --version-code "$VERSION_CODE" \
        --version-name "$VERSION_NAME" \
        "$stage/res.zip"

    echo "==> javac"
    javac --release 8 -Xlint:-options -encoding UTF-8 \
        -cp "$ANDROID_JAR:$BROWSER_CLS/../classes.jar" \
        -d "$stage/classes" \
        $(find "$stage/src" "$stage/gen" -name '*.java')

    echo "==> d8"
    java -cp "$D8" com.android.tools.r8.D8 --release --min-api 26 --lib "$ANDROID_JAR" \
        --output "$stage/dex" \
        $(find "$stage/classes" "$stage/browser" -name '*.class') 2>"$stage/d8.log"
    if grep -q "Error" "$stage/d8.log"; then cat "$stage/d8.log"; exit 1; fi

    echo "==> package + sign"
    cp "$stage/base.apk" "$stage/unsigned.apk"
    python3 - "$stage/unsigned.apk" "$stage/dex/classes.dex" <<'PY'
import sys, zipfile
apk, dex = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk, "a", zipfile.ZIP_DEFLATED) as z:
    z.write(dex, "classes.dex")
PY
    local PW
    PW="$(tr -d '\r\n' < "$passfile")"
    zipalign -f 4 "$stage/unsigned.apk" "$stage/aligned.apk"
    apksigner sign --ks "$ks" --ks-key-alias "vox-$app" \
        --ks-pass "pass:$PW" --key-pass "pass:$PW" \
        --out "$ROOT/dist/$out" "$stage/aligned.apk"
    apksigner verify --verbose --print-certs "$ROOT/dist/$out" > "$stage/verify.txt"

    echo "==> built $ROOT/dist/$out"
    ls -lh "$ROOT/dist/$out"
    grep -E "certificate SHA-256 digest|Verified using v2|Verified using v3" "$stage/verify.txt" || true
}

build_app owner "dev.vox.owner" "VOX Owner" "OWNER" \
    "#c9a24b" "#7a6230" \
    "Restricted owner studio" "Opening Owner Studio…" "VOX-Owner.apk"

build_app admin "dev.vox.admin" "VOX Admin" "ADMIN" \
    "#6b9bd1" "#41617f" \
    "Restricted admin studio" "Opening Admin Studio…" "VOX-Admin.apk"

echo
echo "==> built version $VERSION_NAME (versionCode $VERSION_CODE); update feed: $UPDATE_ORIGIN/updates/"
echo "==> SHA-256 signing certificate fingerprints (for .well-known/assetlinks.json)"
for app in owner admin; do
    echo -n "$app: "
    grep "certificate SHA-256 digest" "$ROOT/build/$app/verify.txt" | sed 's/.*certificate SHA-256 digest: //' | tr -d '\r' | python3 -c 'import sys; h=sys.stdin.read().strip().lower(); print(":".join(h[i:i+2].upper() for i in range(0,len(h),2)))'
done
