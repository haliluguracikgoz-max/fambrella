import type { Client } from '../../testing/client.ts';
import type { Kit, TestUser } from '../../testing/kit.ts';

/** A picture as a phone takes it, with the place where it was taken inside. `mark` tells it from another one. */
export const picture = (mark = 1) => {
  const place = Buffer.from('Exif\0\0taken at 41.01 28.97');
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, place.length + 2]),
    place,
    Buffer.from([0xff, 0xdb, 0, 4, 1, 1, 0xff, 0xda, 0, 4, 1, 1, mark, mark, mark, mark, 0xff, 0xd9]),
  ]);
};

/** The person chooses this file as their photo. */
export async function sendPhoto(kit: Kit, { bearer }: Pick<TestUser, 'bearer'>, bytes: Buffer) {
  const edge = 'edge-of-the-parts';
  const head = `--${edge}\r\ncontent-disposition: form-data; name="file"; filename="me.jpg"\r\ncontent-type: image/jpeg\r\n\r\n`;
  const response = await kit.app.inject({
    method: 'PUT',
    url: '/v1/me/photo',
    headers: { ...(await bearer()), 'content-type': `multipart/form-data; boundary=${edge}` },
    payload: Buffer.concat([Buffer.from(head), bytes, Buffer.from(`\r\n--${edge}--\r\n`)]),
  });
  await kit.settle();
  return { status: response.statusCode, body: response.json() };
}

/** What is behind an address that works without signing in. */
export async function open(kit: Kit, address: string) {
  const { pathname, search } = new URL(address);
  const { statusCode: status, rawPayload: bytes } = await kit.app.inject({
    method: 'GET',
    url: pathname + search,
  });
  return { status, bytes };
}

export const avatarOf = async (viewer: Client, memberId: string): Promise<string | null> =>
  (await viewer.get('/')).members.find((one: { id: string }) => one.id === memberId).avatar.photoUrl;
