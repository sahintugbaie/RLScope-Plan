#!/usr/bin/env tsx
/**
 * rotate-encryption-key.ts
 *
 * Re-encrypts every connected project's stored API keys from OLD_ENCRYPTION_KEY
 * to the current ENCRYPTION_KEY without any downtime.
 *
 * Usage
 * -----
 *   OLD_ENCRYPTION_KEY=<old 64-char hex> \
 *   ENCRYPTION_KEY=<new 64-char hex>     \
 *   pnpm --filter @workspace/api-server tsx src/scripts/rotate-encryption-key.ts
 *
 * Add --dry-run to preview affected rows without writing anything.
 *
 * Safety notes
 * ------------
 * - Run this BEFORE removing the old key from your secrets store so you can
 *   roll back if anything fails.
 * - The script is idempotent: rows that are already encrypted with the new key
 *   will fail the old-key decryption check and be reported as skipped.
 * - Verify the row count in the summary matches your expectation before
 *   decommissioning OLD_ENCRYPTION_KEY.
 */

import { eq } from "drizzle-orm";
import { db, connectedProjectsTable } from "@workspace/db";
import { reEncrypt, DecryptionError } from "../lib/encryption";

const DRY_RUN = process.argv.includes("--dry-run");

async function main() {
  const oldKeyHex = process.env.OLD_ENCRYPTION_KEY;
  const newKeyHex = process.env.ENCRYPTION_KEY;

  if (!oldKeyHex || oldKeyHex.length !== 64) {
    console.error(
      "❌  OLD_ENCRYPTION_KEY must be set to a 64-character hex string (32 bytes).",
    );
    process.exit(1);
  }
  if (!newKeyHex || newKeyHex.length !== 64) {
    console.error(
      "❌  ENCRYPTION_KEY must be set to a 64-character hex string (32 bytes).",
    );
    process.exit(1);
  }
  if (oldKeyHex === newKeyHex) {
    console.error(
      "❌  OLD_ENCRYPTION_KEY and ENCRYPTION_KEY are identical — nothing to do.",
    );
    process.exit(1);
  }

  console.log(
    DRY_RUN ? "🔍  Dry-run mode — no rows will be written." : "🔑  Starting key rotation…",
  );

  const rows = await db.select().from(connectedProjectsTable);
  console.log(`   Found ${rows.length} connected project(s).`);

  let rotated = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of rows) {
    let newAnonKeyEncrypted: string;
    let newServiceRoleKeyEncrypted: string | null = null;

    // Attempt to re-encrypt the anon key
    try {
      newAnonKeyEncrypted = reEncrypt(row.anonKeyEncrypted, oldKeyHex);
    } catch (err) {
      if (err instanceof DecryptionError) {
        console.warn(
          `   ⚠️  Skipped project ${row.id} (${row.name}): anon key could not be decrypted with OLD_ENCRYPTION_KEY — already rotated or corrupt.`,
        );
        skipped++;
        continue;
      }
      console.error(
        `   ❌  Error re-encrypting anon key for project ${row.id} (${row.name}):`,
        err,
      );
      failed++;
      continue;
    }

    // Attempt to re-encrypt the service role key (if present)
    if (row.serviceRoleKeyEncrypted !== null) {
      try {
        newServiceRoleKeyEncrypted = reEncrypt(row.serviceRoleKeyEncrypted, oldKeyHex);
      } catch (err) {
        if (err instanceof DecryptionError) {
          console.warn(
            `   ⚠️  Skipped project ${row.id} (${row.name}): service role key could not be decrypted with OLD_ENCRYPTION_KEY — already rotated or corrupt.`,
          );
          skipped++;
          continue;
        }
        console.error(
          `   ❌  Error re-encrypting service role key for project ${row.id} (${row.name}):`,
          err,
        );
        failed++;
        continue;
      }
    }

    if (DRY_RUN) {
      console.log(
        `   ✅  [dry-run] Would rotate project ${row.id} (${row.name})`,
      );
    } else {
      await db
        .update(connectedProjectsTable)
        .set({
          anonKeyEncrypted: newAnonKeyEncrypted,
          serviceRoleKeyEncrypted: newServiceRoleKeyEncrypted,
          updatedAt: new Date(),
        })
        .where(eq(connectedProjectsTable.id, row.id));

      console.log(`   ✅  Rotated project ${row.id} (${row.name})`);
    }

    rotated++;
  }

  console.log("\n📊  Summary:");
  console.log(`   Rotated : ${rotated}`);
  console.log(`   Skipped : ${skipped}`);
  console.log(`   Failed  : ${failed}`);

  if (failed > 0) {
    console.error(
      "\n❌  Some rows could not be rotated. Do NOT decommission OLD_ENCRYPTION_KEY yet.",
    );
    process.exit(1);
  }

  if (DRY_RUN) {
    console.log("\n✅  Dry run complete — rerun without --dry-run to apply.");
  } else {
    console.log(
      "\n✅  Rotation complete. You can now decommission OLD_ENCRYPTION_KEY.",
    );
  }
}

main().catch((err) => {
  console.error("Unhandled error:", err);
  process.exit(1);
});
