/**
 * Where the main bucket and the backup bucket are, read from the environment.
 * No imports and no side effects: the restore scripts use it too.
 */
export interface BucketConfig {
  bucket: string;
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

type Env = Record<string, string | undefined>;

/** The only bucket keys that are photos: uploaded item photos and avatars. */
export const PHOTO_KEY = /^u\d+-(item|avatar)-[^/]+$/;

export function mainBucketConfig(env: Env): BucketConfig | null {
  const endpoint = env.R2_ENDPOINT || env.S3_ENDPOINT;
  const accessKeyId = env.R2_ACCESS_KEY_ID || env.S3_ACCESS_KEY_ID;
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY || env.S3_SECRET_ACCESS_KEY;
  const bucket = env.R2_BUCKET || env.S3_BUCKET;
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { bucket, endpoint, region: env.R2_REGION || env.S3_REGION || "auto", accessKeyId, secretAccessKey };
}

/**
 * The second copy. BACKUP_S3_BUCKET turns it on; anything else left unset is
 * taken from the main storage. `error` says why a requested copy is off.
 */
export function backupBucketConfig(env: Env): { config: BucketConfig | null; error: string | null } {
  if (!env.BACKUP_S3_BUCKET) return { config: null, error: null };
  const main = mainBucketConfig(env);
  if (!main) return { config: null, error: "BACKUP_S3_BUCKET is set but the main storage is not configured." };
  const config: BucketConfig = {
    bucket: env.BACKUP_S3_BUCKET,
    endpoint: env.BACKUP_S3_ENDPOINT || main.endpoint,
    region: env.BACKUP_S3_REGION || main.region,
    accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID || main.accessKeyId,
    secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY || main.secretAccessKey,
  };
  const plain = (url: string) => url.replace(/\/+$/, "").toLowerCase();
  if (plain(config.endpoint) === plain(main.endpoint) && config.bucket === main.bucket) {
    return { config: null, error: "The backup bucket is the main bucket, so it would not be a second copy." };
  }
  return { config, error: null };
}
