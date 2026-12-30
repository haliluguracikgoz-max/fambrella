import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { bucketFiles, localFiles } from './files.ts';

/** As much of a bucket as we use, with two names on a page. */
const kept = new Map<string, Buffer>();
let isBroken = false;
vi.stubGlobal('fetch', async (request: Request) => {
  const { pathname, searchParams } = new URL(request.url);
  const name = pathname.slice(1);
  if (isBroken) return new Response('', { status: 403 });
  if (request.method === 'PUT') kept.set(name, Buffer.from(await request.arrayBuffer()));
  if (request.method === 'DELETE') kept.delete(name);
  if (request.method !== 'GET') return new Response();
  const file = kept.get(name);
  if (name !== '') return file ? new Response(new Uint8Array(file)) : new Response('', { status: 404 });
  const prefix = searchParams.get('prefix') ?? '';
  const after = Number(searchParams.get('continuation-token')?.replace('after+', '') ?? 0);
  const inside = [...kept.keys()]
    .toSorted()
    .filter((key) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/'));
  const page = inside.slice(after, after + 2).map((key) => `<Contents><Key>${key}</Key></Contents>`);
  if (inside.length > after + 2)
    page.push(`<NextContinuationToken>after+${after + 2}</NextContinuationToken>`);
  return new Response(`<ListBucketResult><Prefix>${prefix}</Prefix>${page.join('')}</ListBucketResult>`);
});
afterAll(() => vi.unstubAllGlobals());

const stores = {
  'a folder': localFiles(join(tmpdir(), 'fb-test-media', randomUUID())),
  'a bucket': bucketFiles({
    endpoint: 'https://example.com',
    region: 'auto',
    name: 'files',
    accessKeyId: 'id',
    secretAccessKey: 'key',
  }),
};

describe.each(Object.entries(stores))('files in %s', (_, files) => {
  test('are read as they were written until they are removed, also an empty one', async () => {
    expect(await files.read('photo')).toBeNull();
    await files.write('photo', Buffer.from('ışık'), 'image/jpeg');
    await files.write('markers/empty', Buffer.alloc(0), 'application/octet-stream');
    expect(String(await files.read('photo'))).toBe('ışık');
    expect(await files.read('markers/empty')).toHaveLength(0);
    for (const name of ['photo', 'markers/empty', 'never was there']) await files.remove(name);
    expect(await files.read('photo')).toBeNull();
    expect(await files.read('markers/empty')).toBeNull();
  });

  test('are listed by folder, all of them', async () => {
    expect(await files.list()).toEqual([]);
    expect(await files.list('markers')).toEqual([]);
    const photos = Array.from({ length: 5 }, () => randomUUID()).toSorted();
    const markers = ['markers/1_deleted_a', 'markers/2_left_b', 'markers/3_role_c_adult'];
    for (const name of [...photos, ...markers, 'system/step'])
      await files.write(name, Buffer.from('x'), 'text/plain');
    expect((await files.list()).toSorted()).toEqual(photos);
    expect((await files.list('markers')).toSorted()).toEqual(markers);
  });
});

test('a bucket that refuses is never taken for an empty one', async () => {
  isBroken = true;
  const files = stores['a bucket'];
  await expect(files.list('markers')).rejects.toThrow('The bucket answered 403 to GET');
  await expect(files.read('system/step')).rejects.toThrow('The bucket answered 403 to GET');
  await expect(files.write('a', Buffer.from('b'), 'text/plain')).rejects.toThrow('403');
  isBroken = false;
});
