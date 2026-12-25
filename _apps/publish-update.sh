#!/usr/bin/env bash
# Builds both VOX apps and publishes their auto-update feed to GitHub Pages.
#   ./publish-update.sh                 build + stage + commit + push (live feed)
#   ./publish-update.sh --skip-build    publish the APKs already in dist/
#   ./publish-update.sh --stage-only    build + stage into ../vox-website/updates, no commit
# Release metadata defaults come from release.json (versionCode, versionName, minVersionCode, notes).
# Optional env: VERSION_CODE, VERSION_NAME, MIN_VERSION_CODE, RELEASE_NOTES, RELEASE_NOTES_FILE,
# RELEASE_FILE, UPDATE_ORIGIN, WEBSITE_DIR.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
if [ -z "${WEBSITE_DIR:-}" ]; then
    if [ -d "$ROOT/../updates" ] && [ -f "$ROOT/../_worker.js" ]; then
        WEBSITE_DIR="$(cd "$ROOT/.." && pwd)"
    elif [ -d "$ROOT/../vox-website" ]; then
        WEBSITE_DIR="$(cd "$ROOT/../vox-website" && pwd)"
    else
        WEBSITE_DIR="$(cd "$ROOT/.." && pwd)"
    fi
fi
UPDATE_ORIGIN="${UPDATE_ORIGIN:-https://wegalad-netizen.github.io}"
RELEASE_FILE="${RELEASE_FILE:-$ROOT/release.json}"
DO_BUILD=1
DO_COMMIT=1

usage() {
    sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
}

for arg in "$@"; do
    case "$arg" in
        --skip-build) DO_BUILD=0 ;;
        --stage-only) DO_COMMIT=0 ;;
        -h|--help) usage; exit 0 ;;
        *) echo "Unknown option: $arg" >&2; usage >&2; exit 2 ;;
    esac
done

if [ "$DO_BUILD" = 1 ]; then
    echo "==> building signed APKs"
    (cd "$ROOT" && RELEASE_FILE="$RELEASE_FILE" UPDATE_ORIGIN="$UPDATE_ORIGIN" ./build.sh)
fi

[ -d "$WEBSITE_DIR" ] || { echo "Website directory not found: $WEBSITE_DIR" >&2; exit 1; }
UPDATES_DIR="$WEBSITE_DIR/updates"
mkdir -p "$UPDATES_DIR"

# Resolve defaults from the release metadata file; explicit environment overrides win.
if [ -f "$RELEASE_FILE" ]; then
    DEFAULT_MIN="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["minVersionCode"])' "$RELEASE_FILE")"
    DEFAULT_NOTES="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["notes"])' "$RELEASE_FILE")"
else
    DEFAULT_MIN=0
    DEFAULT_NOTES="Bug fixes and improvements."
fi
MIN_VERSION_CODE="${MIN_VERSION_CODE:-$DEFAULT_MIN}"
if [ -n "${RELEASE_NOTES_FILE:-}" ]; then
    [ -f "$RELEASE_NOTES_FILE" ] || { echo "Notes file not found: $RELEASE_NOTES_FILE" >&2; exit 1; }
    NOTES_ARGS=(--notes-file "$RELEASE_NOTES_FILE")
elif [ "${RELEASE_NOTES+x}" = x ]; then
    NOTES_ARGS=(--notes "$RELEASE_NOTES")
else
    NOTES_ARGS=(--notes "$DEFAULT_NOTES")
fi

python3 "$ROOT/tools/stage_updates.py" \
    --apps-dir "$ROOT/dist" \
    --updates-dir "$UPDATES_DIR" \
    --min-version-code "$MIN_VERSION_CODE" \
    "${NOTES_ARGS[@]}" \
    --release-json "$RELEASE_FILE"

OWNER_VERSION="$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1], encoding="utf-8")); print(d["versionName"] + " (" + str(d["versionCode"]) + ")")' "$UPDATES_DIR/owner.json")"
ADMIN_VERSION="$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1], encoding="utf-8")); print(d["versionName"] + " (" + str(d["versionCode"]) + ")")' "$UPDATES_DIR/admin.json")"
echo "Update feed staged in $UPDATES_DIR"
echo "  VOX Owner: $OWNER_VERSION -> $UPDATE_ORIGIN/updates/owner.json"
echo "  VOX Admin: $ADMIN_VERSION -> $UPDATE_ORIGIN/updates/admin.json"

if [ "$DO_COMMIT" = 0 ]; then
    echo "Stage-only mode: commit and push updates/ to publish the feed."
    exit 0
fi

cd "$WEBSITE_DIR"
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "Stage-only mode: $WEBSITE_DIR is not a git repository." >&2
    exit 1
fi
TRACKED=(updates)
RELEASE_ABS="$(cd "$(dirname "$RELEASE_FILE")" && pwd)/$(basename "$RELEASE_FILE")"
case "$RELEASE_ABS" in
    "$WEBSITE_DIR"/*) TRACKED+=("${RELEASE_ABS#"$WEBSITE_DIR"/}") ;;
esac
git add -- "${TRACKED[@]}"
if git diff --cached --quiet -- "${TRACKED[@]}"; then
    echo "No update feed changes to commit."
else
    git commit -m "Publish VOX Android apps $OWNER_VERSION" -- "${TRACKED[@]}"
    git push origin HEAD
    echo "Pushed. GitHub Pages publishes the new feed within about a minute."
fi
