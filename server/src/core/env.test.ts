import { expect, test } from 'vitest';
import { readEnv } from './env.ts';

const production = {
  APP_ENV: 'production',
  DATABASE_URL: 'postgres://db.example.com/fambrella',
  SECRET: 'x'.repeat(32),
  LICENCE_SECRET: 'y'.repeat(32),
  API_URL: 'https://api.example.com',
  CLIENT_IP_HEADER: 'X-Real-IP',
  RESEND_API_KEY: 'key',
  S3_ENDPOINT: 'https://files.example.com',
  S3_BUCKET: 'files',
  S3_ACCESS_KEY_ID: 'id',
  S3_SECRET_ACCESS_KEY: 'key',
};

test('production does not start while something is missing, and development needs nothing', () => {
  expect(readEnv({}).APP_ENV).toBe('development');
  expect(readEnv(production)).toMatchObject({
    APP_ENV: 'production',
    PORT: 8787,
    CLIENT_IP_HEADER: 'x-real-ip',
    REVIEW_ACCOUNTS: [],
  });
  expect(() => readEnv({ ...production, SECRET: undefined, S3_BUCKET: ' ' })).toThrow(
    'Missing in production: SECRET, S3_BUCKET',
  );
  expect(() => readEnv({ ...production, SECRET: 'short' })).toThrow('SECRET');
});

test('the image does not become a server for tests because somebody forgets how it is called', () => {
  const image = { ...production, APP_ENV: undefined, NODE_ENV: 'production' };
  expect(readEnv(image).APP_ENV).toBe('production');
  expect(() => readEnv({ ...image, SECRET: undefined })).toThrow('Missing in production: SECRET');
  // Its own check on GitHub says so and gets one.
  expect(readEnv({ ...image, APP_ENV: 'development' }).APP_ENV).toBe('development');
  expect(() => readEnv({ ...image, APP_ENV: '' })).toThrow('APP_ENV');
});

test('half of what the shop needs is a mistake, and without it the server starts', () => {
  const half = { REVENUECAT_PROJECT_ID: 'project' };
  expect(() => readEnv({ ...production, ...half })).toThrow(
    'Only together: REVENUECAT_PROJECT_ID, REVENUECAT_KEY',
  );
  expect(() => readEnv({ ...half, REVENUECAT_KEY: 'key', REVENUECAT_HOOK_SECRET: 'secret' })).toThrow(
    'Only together: REVENUECAT_HOOK_AUTHORIZATION, REVENUECAT_HOOK_SECRET',
  );
  expect(readEnv({ ...half, REVENUECAT_KEY: 'key' })).toMatchObject({ ...half, REVENUECAT_KEY: 'key' });
});

test('the two settings for a test are off, and nobody can forget them', () => {
  const now = new Date('2026-12-30T12:00:00.000Z');
  const read = (source: Record<string, string>) => readEnv({ ...production, ...source }, now);
  expect(read({ LICENCE_OPEN_UNTIL: '', LICENCE_TEST_PURCHASES: '' })).toMatchObject({
    LICENCE_OPEN_UNTIL: undefined,
    LICENCE_TEST_PURCHASES: false,
  });
  expect(read({ LICENCE_OPEN_UNTIL: '2027-02-15', LICENCE_TEST_PURCHASES: 'true' })).toMatchObject({
    LICENCE_OPEN_UNTIL: new Date('2027-02-15T00:00:00.000Z'),
    LICENCE_TEST_PURCHASES: true,
  });
  // One that is over does no harm, and the server has to start.
  expect(() => read({ LICENCE_OPEN_UNTIL: '2026-12-01' })).not.toThrow();
  expect(() => read({ LICENCE_OPEN_UNTIL: '2027-02-28' })).not.toThrow();
  expect(() => read({ LICENCE_OPEN_UNTIL: '2027-03-01' })).toThrow('more than 60 days');
  for (const wrong of ['2027-02-30', '15.02.2027', 'true']) {
    expect(() => read({ LICENCE_OPEN_UNTIL: wrong }), wrong).toThrow('LICENCE_OPEN_UNTIL');
  }
  expect(() => read({ LICENCE_TEST_PURCHASES: 'yes' })).toThrow('LICENCE_TEST_PURCHASES');
});

test('the accounts for the testers of the shops are read strictly, and an error does not repeat them', () => {
  const read = (text: string) => readEnv({ REVIEW_ACCOUNTS: text }).REVIEW_ACCOUNTS;
  expect(
    read(' Play@review.fambrella.online:482913, play-buy@review.fambrella.online:570246:ended,'),
  ).toEqual([
    { email: 'play@review.fambrella.online', code: '482913', ended: false },
    { email: 'play-buy@review.fambrella.online', code: '570246', ended: true },
  ]);
  for (const wrong of [
    'play@review.fambrella.online',
    'play@review.fambrella.online:48291',
    'play@review.fambrella.online:482913:plus',
    'play@review.fambrella.online:482913:ended:more',
    'play@fambrella.online:482913',
    'ayse@example.com:482913',
    'play@review.fambrella.online@example.com:482913',
    '@review.fambrella.online:482913',
    'play@review.fambrella.online:482913, play@review.fambrella.online:570246',
    'play@review.fambrella.online:482913 play-buy@review.fambrella.online:570246',
  ]) {
    expect(() => read(wrong), wrong).toThrow(/REVIEW_ACCOUNTS/);
    expect(() => read(wrong), wrong).not.toThrow(/4829|5702/);
  }
});
