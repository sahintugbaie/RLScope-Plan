# ENCRYPTION_KEY Rotation Runbook

Connected-project API keys (anon key + service role key) are encrypted at rest
with AES-256-GCM using the `ENCRYPTION_KEY` secret.  If that key is ever rotated,
all stored ciphertext must be re-encrypted under the new key **before** the old key
is removed from the environment — otherwise every connected project becomes
inaccessible with a clear `PROJECT_CREDENTIALS_DECRYPTION_FAILED` error (HTTP 409).

---

## What happens on a decryption failure?

Any inspector endpoint (`/tables`, `/policies`, `/roles`, `/simulate`) will return:

```json
{
  "error": "The stored credentials for this project could not be decrypted — the encryption key may have been rotated. Please re-connect this project to restore access.",
  "code": "PROJECT_CREDENTIALS_DECRYPTION_FAILED"
}
```

HTTP status **409 Conflict** (not 500).  The UI should surface this as an
actionable "Re-connect project" prompt rather than a generic error.

---

## Rotation procedure

### 1. Generate a new key

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

This prints a 64-character hex string suitable for `ENCRYPTION_KEY`.

### 2. Stage the new key in secrets without removing the old one

In the Replit Secrets panel (or your deployment secrets manager):

- Keep `ENCRYPTION_KEY` set to the **old** value for now.
- Add `OLD_ENCRYPTION_KEY` set to the same **old** value.
- Update `ENCRYPTION_KEY` to the **new** value.

At this point the API server is running with the new key.  Any **newly** connected
projects will be encrypted with the new key.  Existing projects will fail to
decrypt until the script runs.

### 3. Dry-run the rotation script

```bash
OLD_ENCRYPTION_KEY=<old key> \
ENCRYPTION_KEY=<new key>     \
pnpm --filter @workspace/api-server tsx src/scripts/rotate-encryption-key.ts --dry-run
```

Confirm the row count shown matches your expectation.

### 4. Run the rotation for real

```bash
OLD_ENCRYPTION_KEY=<old key> \
ENCRYPTION_KEY=<new key>     \
pnpm --filter @workspace/api-server tsx src/scripts/rotate-encryption-key.ts
```

Expected output:

```
🔑  Starting key rotation…
   Found N connected project(s).
   ✅  Rotated project <id> (<name>)
   …

📊  Summary:
   Rotated : N
   Skipped : 0
   Failed  : 0

✅  Rotation complete. You can now decommission OLD_ENCRYPTION_KEY.
```

If **Failed > 0**, do **not** remove the old key.  Review the logged errors and
re-run after fixing the root cause.

### 5. Remove OLD_ENCRYPTION_KEY

Once the script exits with `Rotated: N, Failed: 0`, remove `OLD_ENCRYPTION_KEY`
from your secrets store.  The old value is no longer needed.

---

## Rollback

If the new key must be abandoned before step 4 completes:

1. Set `ENCRYPTION_KEY` back to the old value.
2. Remove `OLD_ENCRYPTION_KEY`.
3. Restart the API server.

All rows are still encrypted with the old key — nothing was changed yet.

---

## Idempotency

The script is idempotent.  Rows already encrypted with the new key will fail
the old-key decryption check and be reported as **Skipped** (not **Failed**).
It is safe to re-run.

---

## Testing the rotation locally

```bash
# 1. Generate two keys
OLD=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
NEW=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")

# 2. Start the API server with OLD key, connect a test project via the UI

# 3. Rotate
OLD_ENCRYPTION_KEY=$OLD ENCRYPTION_KEY=$NEW \
  pnpm --filter @workspace/api-server tsx src/scripts/rotate-encryption-key.ts

# 4. Restart the server with NEW key and confirm the project still loads
```
