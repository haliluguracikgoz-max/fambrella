import { randomUUID } from 'node:crypto';
import { identifyDevice } from '../../core/identity.ts';
import { createClient, type Client, type Json } from '../../testing/client.ts';
import type { Kit } from '../../testing/kit.ts';
import { createPhone, type TestPhone } from '../../testing/phone.ts';

/** For `createKit`, so that everybody can call from a network of their own. */
export const BEHIND_PROXY = { CLIENT_IP_HEADER: 'x-real-ip' };

/** A phone with the app on it, before and after somebody signs in. */
export function createPhones(kit: Kit) {
  const settle = () => kit.settle();
  const client = (base: string, headers: Record<string, string>): Client =>
    createClient(
      () => kit.app,
      base,
      async () => headers,
      settle,
    );
  let networks = 0;

  const newPhone = (more: Partial<Record<string, string>> = {}) => {
    const { ip = `198.51.100.${(networks += 1)}`, ...facts } = more;
    const app = client('/v1', { 'x-real-ip': ip, 'accept-language': 'tr' });
    const device = {
      installId: randomUUID(),
      kind: 'phone',
      platform: 'android',
      model: 'Pixel 9',
      osVersion: '16',
      appVersion: '1.0.0',
      lang: 'tr',
      timezone: 'Europe/Istanbul',
      ...facts,
    };
    return {
      device,
      /** Calls without being signed in. */
      app,
      /** Asks for a code and finds it in the mail. */
      async code(email: string): Promise<string> {
        await app.post('/auth/otp', { email, lang: device.lang });
        return kit.mails(email.toLowerCase()).at(-1)?.code ?? '';
      },
      enter: (email: string, code: string) =>
        app.post('/auth/verify', { email, code, device, terms: '2027-01' }),
      async signIn(email: string): Promise<Json> {
        return this.enter(email, await this.code(email));
      },
    };
  };

  /** What the native code does with the device token, also while the app is closed. */
  const native = ({ deviceToken }: Json) => client('/v1/device', { authorization: `Device ${deviceToken}` });

  return {
    newPhone,
    /** What the screens do with the access token. */
    screens: ({ accessToken }: Json) => client('/v1', { authorization: `Bearer ${accessToken}` }),
    native,
    /** The same with its link open, so that messages arrive. */
    online: async (result: Json): Promise<TestPhone> => {
      const phone = createPhone({
        deviceId: result.deviceId,
        token: result.deviceToken,
        identify: () => identifyDevice(kit.ctx, `Device ${result.deviceToken}`),
        timezone: result.user.timezone,
        clock: kit.clock,
        link: () => kit.server.link,
        http: native(result),
        settle,
      });
      await phone.online();
      return phone;
    },
  };
}
