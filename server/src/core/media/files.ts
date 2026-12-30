import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { AwsClient } from 'aws4fetch';
import type { Env } from '../env.ts';

/**
 * Where the bytes are. Names are ids, so nothing about a file can be read from its address. What has a folder in front
 * of its name is no file of a person, see `core/restored/`.
 */
export interface FileStore {
  write(name: string, bytes: Buffer, mime: string): Promise<void>;
  /** Null when it is gone. */
  read(name: string): Promise<Buffer | null>;
  remove(name: string): Promise<void>;
  /** All names in this folder; without one those of the files of people. */
  list(folder?: string): Promise<string[]>;
}

/** For development and tests. */
export function localFiles(folder: string): FileStore {
  return {
    async write(name, bytes) {
      await mkdir(dirname(join(folder, name)), { recursive: true });
      await writeFile(join(folder, name), bytes);
    },
    read: (name) => readFile(join(folder, name)).catch(() => null),
    remove: (name) => rm(join(folder, name), { force: true }),
    async list(inside) {
      const entries = await readdir(join(folder, inside ?? ''), { withFileTypes: true }).catch(() => []);
      const names = entries.filter((entry) => entry.isFile()).map(({ name }) => name);
      return inside === undefined ? names : names.map((name) => `${inside}/${name}`);
    },
  };
}

/** Any bucket that speaks S3, with the bucket in the host name. */
export function bucketFiles(bucket: {
  endpoint: string;
  region: string;
  name: string;
  accessKeyId: string;
  secretAccessKey: string;
}): FileStore {
  const { region, accessKeyId, secretAccessKey } = bucket;
  const client = new AwsClient({ accessKeyId, secretAccessKey, region, service: 's3', retries: 3 });
  const host = new URL(bucket.endpoint);
  const address = (name: string) => `${host.protocol}//${bucket.name}.${host.host}/${name}`;

  const call = async (method: string, name: string, init: RequestInit = {}) => {
    const response = await client.fetch(address(name), {
      ...init,
      method,
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok && response.status !== 404)
      throw new Error(`The bucket answered ${response.status} to ${method}`);
    return response;
  };
  return {
    async write(name, bytes, mime) {
      const response = await call('PUT', name, {
        body: new Uint8Array(bytes),
        headers: { 'content-type': mime },
      });
      if (!response.ok) throw new Error('The bucket does not exist');
    },
    async read(name) {
      const response = await call('GET', name);
      return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
    },
    async remove(name) {
      await call('DELETE', name);
    },
    async list(inside) {
      const names: string[] = [];
      let more: string | undefined;
      do {
        const query = new URLSearchParams({
          'list-type': '2',
          delimiter: '/',
          ...(inside !== undefined && { prefix: `${inside}/` }),
          ...(more !== undefined && { 'continuation-token': more }),
        });
        const response = await call('GET', `?${query.toString()}`);
        if (!response.ok) throw new Error('The bucket does not exist');
        const page = await response.text();
        // Our names hold nothing that XML would write in another way.
        names.push(...[...page.matchAll(/<Key>([^<]+)<\/Key>/g)].flatMap(([, name]) => name ?? []));
        more = /<NextContinuationToken>([^<]+)</.exec(page)?.[1];
      } while (more !== undefined);
      return names;
    },
  };
}

export function openFiles(env: Env): FileStore {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = env;
  if (S3_ENDPOINT && S3_BUCKET && S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY) {
    return bucketFiles({
      endpoint: S3_ENDPOINT,
      region: env.S3_REGION,
      name: S3_BUCKET,
      accessKeyId: S3_ACCESS_KEY_ID,
      secretAccessKey: S3_SECRET_ACCESS_KEY,
    });
  }
  return localFiles(env.MEDIA_DIR);
}
