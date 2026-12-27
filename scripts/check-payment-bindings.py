"""Print only expected Worker binding presence/type, never credential values."""
import json
import os
import urllib.request
import urllib.error

account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
try:
    req = urllib.request.Request(
        f"https://api.cloudflare.com/client/v4/accounts/{account}/workers/scripts/portal/settings",
        headers={"Authorization": "Bearer " + token, "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as response:
        payload = json.load(response)
    if not payload.get("success"):
        print("Payment binding metadata unavailable (API did not confirm success).")
    else:
        bindings = {b.get("name"): b for b in payload.get("result", {}).get("bindings", [])}
        for name in ("MIDTRANS_SERVER_KEY_APK", "MIDTRANS_SIGNATURE_SECRET_KEY", "MIDTRANS_MODE"):
            b = bindings.get(name)
            if not b:
                print(f"{name}: MISSING")
            elif b.get("type") == "secret_text":
                print(f"{name}: present (secret)")
            elif b.get("type") == "plain_text":
                print(f"{name}: present (text)")
                if name == "MIDTRANS_MODE":
                    mode = str(b.get("text", "")).strip().lower()
                    print("MIDTRANS_MODE valid production: " + ("yes" if mode == "production" else "no"))
            else:
                print(f"{name}: present (other binding type)")
except urllib.error.HTTPError as e:
    print(f"Payment binding metadata unavailable (HTTP {e.code}).")
except Exception:
    print("Payment binding metadata unavailable (connection or response error).")
