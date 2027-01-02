#!/usr/bin/env python3
"""Fetch/refresh IOS_APP_STORE provisioning profiles via App Store Connect API for CI."""

import base64
import json
import os
import plistlib
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://api.appstoreconnect.apple.com/v1"
APP_GROUP = "group.app.gosmpl.ios"

TARGETS = [
    ("SMPL_PROFILE_APP", "app.gosmpl.ios", "GoSMPL CI App Store", True),
    ("SMPL_PROFILE_SHARE", "app.gosmpl.ios.share", "GoSMPL CI Share App Store", False),
    ("SMPL_PROFILE_WIDGET", "app.gosmpl.ios.widget", "GoSMPL CI Widget App Store", False),
]


def b64u(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def der_ecdsa_to_raw(der: bytes, size: int = 32) -> bytes:
    idx = 0
    if der[idx] != 0x30:
        raise ValueError("Invalid DER sequence")
    idx += 1
    seq_len = der[idx]
    idx += 1
    if seq_len & 0x80:
        idx += seq_len & 0x7F

    def read_int(pos: int):
        if der[pos] != 0x02:
            raise ValueError("Expected INTEGER")
        pos += 1
        length = der[pos]
        pos += 1
        val = der[pos : pos + length]
        pos += length
        val = val.lstrip(b"\x00")
        return val.rjust(size, b"\x00"), pos

    r, idx = read_int(idx)
    s, idx = read_int(idx)
    return r + s


def make_jwt(issuer_id: str, key_id: str, p8_pem: str) -> str:
    now = int(time.time())
    header = {"alg": "ES256", "kid": key_id, "typ": "JWT"}
    payload = {"iss": issuer_id, "iat": now, "exp": now + 1200, "aud": "appstoreconnect-v1"}
    signing_input = (
        b64u(json.dumps(header, separators=(",", ":")).encode())
        + "."
        + b64u(json.dumps(payload, separators=(",", ":")).encode())
    ).encode("ascii")

    with tempfile.NamedTemporaryFile("w", suffix=".p8", delete=False) as tf:
        tf.write(p8_pem)
        key_path = tf.name
    try:
        os.chmod(key_path, 0o600)
        proc = subprocess.run(
            ["openssl", "dgst", "-sha256", "-sign", key_path],
            input=signing_input,
            capture_output=True,
            check=True,
        )
        raw_sig = der_ecdsa_to_raw(proc.stdout, 32)
    finally:
        os.unlink(key_path)

    return signing_input.decode("ascii") + "." + b64u(raw_sig)


def asc_request(token: str, method: str, path: str, body=None):
    url = path if path.startswith("http") else f"{BASE}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
            return json.loads(raw.decode("utf-8")) if raw else {}
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"ASC {method} {path} -> HTTP {e.code}: {err_body}") from None


def parse_mobileprovision(raw: bytes) -> dict:
    start = raw.find(b"<?xml")
    end = raw.find(b"</plist>")
    if start == -1 or end == -1:
        raise RuntimeError("Could not locate plist inside .mobileprovision")
    return plistlib.loads(raw[start : end + len(b"</plist>")])


def main():
    key_id = os.environ["ASC_KEY_ID"].strip()
    issuer_id = os.environ["ASC_ISSUER_ID"].strip()
    p8_pem = base64.b64decode(os.environ["ASC_PRIVATE_KEY_P8_BASE64"].strip()).decode("utf-8")
    cert_id = os.environ["APPLE_DIST_CERT_ID"].strip()
    team_id = os.environ["DEVELOPMENT_TEAM"].strip()
    export_plist_path = os.environ.get("EXPORT_OPTIONS_PLIST", "ExportOptions.plist")

    token = make_jwt(issuer_id, key_id, p8_pem)

    profile_dirs = [
        os.path.expanduser("~/Library/MobileDevice/Provisioning Profiles"),
        os.path.expanduser("~/Library/Developer/Xcode/UserData/Provisioning Profiles"),
    ]
    for d in profile_dirs:
        os.makedirs(d, exist_ok=True)

    provisioning_map = {}
    env_lines = []

    for env_var, bundle_id, profile_name, needs_apple_signin in TARGETS:
        qs = urllib.parse.urlencode({"filter[identifier]": bundle_id, "limit": "10"})
        bundles = asc_request(token, "GET", f"/bundleIds?{qs}").get("data", [])
        match = next((b for b in bundles if b["attributes"]["identifier"] == bundle_id), None)
        if not match:
            raise RuntimeError(f"Bundle ID {bundle_id} not found in Apple Developer account.")
        bundle_res_id = match["id"]

        # Remove any previous CI-managed profile with the same name so latest entitlements/App Group apply.
        pqs = urllib.parse.urlencode({"filter[name]": profile_name, "limit": "20"})
        existing = asc_request(token, "GET", f"/profiles?{pqs}").get("data", [])
        for p in existing:
            if p["attributes"]["name"] == profile_name:
                asc_request(token, "DELETE", f"/profiles/{p['id']}")

        created = asc_request(
            token,
            "POST",
            "/profiles",
            {
                "data": {
                    "type": "profiles",
                    "attributes": {
                        "name": profile_name,
                        "profileType": "IOS_APP_STORE",
                    },
                    "relationships": {
                        "bundleId": {"data": {"type": "bundleIds", "id": bundle_res_id}},
                        "certificates": {"data": [{"type": "certificates", "id": cert_id}]},
                    },
                }
            },
        )["data"]

        raw = base64.b64decode(created["attributes"]["profileContent"])
        plist = parse_mobileprovision(raw)
        uuid = plist["UUID"]
        entitlements = plist.get("Entitlements", {})
        groups = entitlements.get("com.apple.security.application-groups", [])
        if APP_GROUP not in groups:
            raise RuntimeError(
                f"Provisioning profile for {bundle_id} is missing App Group '{APP_GROUP}' (found: {groups}). "
                f"Register '{APP_GROUP}' in developer.apple.com and assign it to {bundle_id}."
            )
        if needs_apple_signin and "com.apple.developer.applesignin" not in entitlements:
            raise RuntimeError(
                f"Provisioning profile for {bundle_id} is missing Sign in with Apple entitlement."
            )

        for d in profile_dirs:
            with open(os.path.join(d, f"{uuid}.mobileprovision"), "wb") as f:
                f.write(raw)

        provisioning_map[bundle_id] = uuid
        env_lines.append(f"{env_var}={uuid}")
        print(f"Installed profile {profile_name} ({uuid}) for {bundle_id}")

    export_options = {
        "method": "app-store-connect",
        "destination": "export",
        "signingStyle": "manual",
        "teamID": team_id,
        "signingCertificate": "Apple Distribution",
        "provisioningProfiles": provisioning_map,
        "stripSwiftSymbols": True,
        "uploadSymbols": True,
    }
    with open(export_plist_path, "wb") as f:
        plistlib.dump(export_options, f)
    print(f"Wrote {export_plist_path}")

    github_env = os.environ.get("GITHUB_ENV")
    if github_env:
        with open(github_env, "a", encoding="utf-8") as f:
            for line in env_lines:
                f.write(line + "\n")


if __name__ == "__main__":
    main()
