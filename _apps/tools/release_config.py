#!/usr/bin/env python3
"""Resolve VOX Android release metadata from release.json plus workflow inputs.

Usage: release_config.py DEFAULTS_JSON OUTPUT_JSON

Blank environment overrides keep the values from the defaults file:
  OVERRIDE_VERSION_CODE, OVERRIDE_VERSION_NAME, OVERRIDE_MIN_VERSION_CODE, OVERRIDE_NOTES
"""

import json
import os
import re
import sys
from pathlib import Path


def fail(message):
    print("error: " + message, file=sys.stderr)
    raise SystemExit(1)


def clean_notes(raw):
    value = (raw or "").replace("\r\n", "\n").replace("\r", "\n")
    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value).strip()
    if not value:
        fail("release notes must not be empty")
    if len(value) > 600:
        fail("release notes must be 600 characters or fewer")
    return value


def parse_int(raw, name):
    try:
        return int(str(raw).strip())
    except (TypeError, ValueError):
        fail(name + " must be an integer")


def main():
    if len(sys.argv) != 3:
        fail("usage: release_config.py DEFAULTS_JSON OUTPUT_JSON")
    defaults_path = Path(sys.argv[1])
    output_path = Path(sys.argv[2])
    try:
        data = json.loads(defaults_path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail("could not read release defaults " + str(defaults_path) + ": " + str(exc))
    if not isinstance(data, dict):
        fail("release defaults must be a JSON object")

    code_raw = os.environ.get("OVERRIDE_VERSION_CODE", "").strip()
    name_raw = os.environ.get("OVERRIDE_VERSION_NAME", "").strip()
    min_raw = os.environ.get("OVERRIDE_MIN_VERSION_CODE", "").strip()
    notes_raw = os.environ.get("OVERRIDE_NOTES", "")

    version_code = parse_int(code_raw if code_raw else data.get("versionCode", 0), "versionCode")
    version_name = name_raw if name_raw else str(data.get("versionName", "")).strip()
    min_version_code = parse_int(min_raw if min_raw else data.get("minVersionCode", 0), "minVersionCode")
    notes_source = notes_raw if notes_raw.strip() else data.get("notes", "")
    notes = clean_notes(notes_source if isinstance(notes_source, str) else "")

    if version_code < 1:
        fail("versionCode must be a positive integer")
    if not version_name:
        fail("versionName must not be empty")
    if len(version_name) > 40 or re.search(r"[\x00-\x1f\x7f]", version_name):
        fail("versionName must be 40 characters or fewer and contain no control characters")
    if min_version_code < 0 or min_version_code > version_code:
        fail("minVersionCode must be between 0 and versionCode")

    resolved = {
        "versionCode": version_code,
        "versionName": version_name,
        "minVersionCode": min_version_code,
        "notes": notes,
    }
    output_path.write_text(json.dumps(resolved, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
