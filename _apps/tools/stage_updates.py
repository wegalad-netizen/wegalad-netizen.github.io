#!/usr/bin/env python3
"""Stage signed VOX APKs and update manifests in vox-website/updates.

The manifests are consumed by the Android apps' auto-update checker. Each APK is
verified with aapt2 before and after copying, and every manifest records the
exact byte size and SHA-256 digest the app checks before installing.
"""

import argparse
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

APPS = [
    {
        "key": "owner",
        "label": "VOX Owner",
        "package": "dev.vox.owner",
        "source": "VOX-Owner.apk",
        "prefix": "VOX-Owner",
    },
    {
        "key": "admin",
        "label": "VOX Admin",
        "package": "dev.vox.admin",
        "source": "VOX-Admin.apk",
        "prefix": "VOX-Admin",
    },
]
PACKAGE_LINE = re.compile(r"^package: name='([^']+)' versionCode='(\d+)' versionName='([^']*)'", re.MULTILINE)


def fail(message):
    print("error: " + message, file=sys.stderr)
    raise SystemExit(1)


def badging(apk):
    try:
        proc = subprocess.run(
            ["aapt2", "dump", "badging", str(apk)],
            check=True,
            capture_output=True,
            text=True,
        )
    except FileNotFoundError:
        fail("aapt2 was not found on PATH")
    except subprocess.CalledProcessError as exc:
        fail("aapt2 could not read " + str(apk) + ": " + (exc.stderr or "").strip())
    match = PACKAGE_LINE.search(proc.stdout)
    if not match:
        fail("could not read package metadata from " + str(apk))
    return match.group(1), int(match.group(2)), match.group(3)


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def clean_notes(raw):
    value = (raw or "").replace("\r\n", "\n").replace("\r", "\n")
    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value).strip()
    if not value:
        fail("release notes must not be empty")
    if len(value) > 600:
        fail("release notes must be 600 characters or fewer (the app displays up to 600)")
    return value


def write_atomic(path, data):
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def main():
    parser = argparse.ArgumentParser(description="Stage VOX Android APKs and update manifests.")
    parser.add_argument("--apps-dir", required=True, help="Directory containing VOX-Owner.apk and VOX-Admin.apk")
    parser.add_argument("--updates-dir", required=True, help="Destination directory (vox-website/updates)")
    parser.add_argument("--min-version-code", type=int, default=1, help="Oldest versionCode allowed to run without a required update")
    notes_group = parser.add_mutually_exclusive_group(required=True)
    notes_group.add_argument("--notes", help="Release notes shown in the update prompt")
    notes_group.add_argument("--notes-file", help="Read release notes from this UTF-8 file")
    parser.add_argument("--release-json", help="Write resolved release metadata to this file after staging")
    args = parser.parse_args()

    apps_dir = Path(args.apps_dir).resolve()
    updates_dir = Path(args.updates_dir).resolve()
    if args.notes_file:
        try:
            raw_notes = Path(args.notes_file).read_text(encoding="utf-8")
        except OSError as exc:
            fail("could not read notes file: " + str(exc))
    else:
        raw_notes = args.notes
    notes = clean_notes(raw_notes)
    if args.min_version_code < 0:
        fail("--min-version-code must be zero or greater")
    published_at = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")

    updates_dir.mkdir(parents=True, exist_ok=True)

    prepared = []
    for spec in APPS:
        source = apps_dir / spec["source"]
        if not source.is_file():
            fail("missing built APK: " + str(source))
        package, version_code, version_name = badging(source)
        if package != spec["package"]:
            fail(spec["source"] + " has package " + package + ", expected " + spec["package"])
        if version_code < 1:
            fail(spec["source"] + " has an invalid versionCode " + str(version_code))
        if not version_name:
            fail(spec["source"] + " has an empty versionName")
        if args.min_version_code > version_code:
            fail("--min-version-code " + str(args.min_version_code) + " is newer than " + spec["label"] + " versionCode " + str(version_code))

        file_name = spec["prefix"] + "-" + str(version_code) + ".apk"
        destination = updates_dir / file_name
        existing_manifest_path = updates_dir / (spec["key"] + ".json")
        source_sha = sha256_file(source)
        if existing_manifest_path.is_file():
            try:
                existing = json.loads(existing_manifest_path.read_text(encoding="utf-8"))
            except Exception:
                existing = None
            if isinstance(existing, dict):
                old_code = existing.get("versionCode")
                old_sha = existing.get("sha256")
                if isinstance(old_code, int) and version_code < old_code:
                    fail(spec["label"] + " versionCode " + str(version_code) + " is older than the published versionCode " + str(old_code) + "; bump VERSION_CODE")
                if isinstance(old_code, int) and version_code == old_code and isinstance(old_sha, str) and old_sha != source_sha:
                    fail(spec["label"] + " versionCode " + str(version_code) + " is already published with a different APK; bump VERSION_CODE for a new build")
        prepared.append({
            "spec": spec,
            "source": source,
            "version_code": version_code,
            "version_name": version_name,
            "file_name": file_name,
            "destination": destination,
            "sha256": source_sha,
            "size": source.stat().st_size,
        })

    codes = {item["version_code"] for item in prepared}
    names = {item["version_name"] for item in prepared}
    if len(codes) != 1 or len(names) != 1:
        fail("VOX Owner and VOX Admin APKs must share the same versionCode and versionName")

    # Copy APKs first, then atomically replace both manifests, then remove older APKs.
    for item in prepared:
        tmp = item["destination"].with_name(item["destination"].name + ".tmp")
        shutil.copyfile(item["source"], tmp)
        os.replace(tmp, item["destination"])
        copied_package, copied_code, _ = badging(item["destination"])
        if copied_package != item["spec"]["package"] or copied_code != item["version_code"]:
            fail("copied APK failed verification: " + str(item["destination"]))
        if sha256_file(item["destination"]) != item["sha256"] or item["destination"].stat().st_size != item["size"]:
            fail("copied APK digest mismatch: " + str(item["destination"]))

    for item in prepared:
        manifest = {
            "schema": 1,
            "package": item["spec"]["package"],
            "versionCode": item["version_code"],
            "versionName": item["version_name"],
            "minVersionCode": args.min_version_code,
            "path": item["file_name"],
            "size": item["size"],
            "sha256": item["sha256"],
            "notes": notes,
            "publishedAt": published_at,
        }
        encoded = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
        write_atomic(updates_dir / (item["spec"]["key"] + ".json"), encoded)

    keep_names = {item["file_name"] for item in prepared}
    for item in prepared:
        prefix = item["spec"]["prefix"] + "-"
        for old in updates_dir.glob(prefix + "*.apk"):
            if old.name not in keep_names:
                try:
                    old.unlink()
                except OSError:
                    pass

    if args.release_json:
        release_path = Path(args.release_json).resolve()
        release_data = {
            "versionCode": prepared[0]["version_code"],
            "versionName": prepared[0]["version_name"],
            "minVersionCode": args.min_version_code,
            "notes": notes,
        }
        write_atomic(release_path, (json.dumps(release_data, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))

    for item in prepared:
        print(
            item["spec"]["label"] + ": version " + item["version_name"] + " (versionCode " + str(item["version_code"]) + "), "
            + item["file_name"] + ", " + str(item["size"]) + " bytes, sha256 " + item["sha256"][:16] + "…"
        )


if __name__ == "__main__":
    main()
