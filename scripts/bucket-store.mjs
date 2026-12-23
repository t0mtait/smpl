/** Minimal access to one bucket for the restore scripts. */
import {
  S3Client,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

export function bucketStore({ bucket, endpoint, region, accessKeyId, secretAccessKey }) {
  const client = new S3Client({ region, endpoint, credentials: { accessKeyId, secretAccessKey } });
  return {
    bucket,
    async list(prefix) {
      const out = [];
      let token;
      do {
        const res = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token })
        );
        for (const o of res.Contents ?? []) if (o.Key) out.push({ key: o.Key, lastModified: o.LastModified ?? null });
        token = res.IsTruncated ? res.NextContinuationToken : undefined;
      } while (token);
      return out;
    },
    async get(key) {
      const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return { buffer: Buffer.from(await res.Body.transformToByteArray()), contentType: res.ContentType };
    },
    async put(key, { buffer, contentType }) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: buffer, ContentType: contentType }));
    },
  };
}
