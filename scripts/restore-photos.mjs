/**
 * Copy photos the main bucket is missing back from the backup bucket.
 *   node scripts/restore-photos.mjs           show what would be copied
 *   node scripts/restore-photos.mjs --apply   copy them
 */
import { pathToFileURL } from "node:url";
import { PHOTO_KEY, backupBucketConfig, mainBucketConfig } from "../lib/bucket-config.ts";

export async function restorePhotos(main, backup, apply) {
  const present = new Set((await main.list("u")).map((o) => o.key));
  const plan = (await backup.list("u")).map((o) => o.key).filter((k) => PHOTO_KEY.test(k) && !present.has(k));
  let copied = 0;
  let errors = 0;
  if (apply) {
    for (const key of plan) {
      try {
        await main.put(key, await backup.get(key));
        copied++;
      } catch (err) {
        console.error(`Failed to copy ${key}: ${err.message}`);
        errors++;
      }
    }
  }
  return { plan, copied, errors };
}

async function run() {
  const mainConfig = mainBucketConfig(process.env);
  const { config, error } = backupBucketConfig(process.env);
  if (!mainConfig || !config) throw new Error(error ?? "Set up both the main and the backup bucket first.");

  const apply = process.argv.includes("--apply");
  const { bucketStore } = await import("./bucket-store.mjs");
  const { plan, copied, errors } = await restorePhotos(bucketStore(mainConfig), bucketStore(config), apply);
  for (const key of plan) console.log(key);
  if (apply) console.log(`Copied ${copied} of ${plan.length} photos to ${mainConfig.bucket}; ${errors} failed.`);
  else console.log(`${plan.length} photos would be copied to ${mainConfig.bucket}. Add --apply to copy them.`);
  if (errors > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
