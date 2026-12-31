// A real Android phone or our virtual one, with the finished app on it: touches what stands on the screen, like a person.

import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep } from './time.mjs';

const LETTERS = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
const read = (text = '') => text.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(+code)).replace(/&\w+;/g, (sign) => LETTERS[sign] ?? sign);

/** Looks again until there is something, or null. */
export async function until(look, limit, every = 700) {
  for (const end = Date.now() + limit; ;) {
    const found = await look();
    if (found) return found;
    if (Date.now() > end) return null;
    await sleep(every);
  }
}

export class Android {
  constructor({ app, pictures, serial = process.env.ADB_SERIAL }) {
    Object.assign(this, { app, pictures, serial });
  }

  adb(args, options = {}) {
    return new Promise((done) => {
      execFile('adb', [...(this.serial ? ['-s', this.serial] : []), ...args], { timeout: 60_000, maxBuffer: 1 << 26, ...options }, (error, out, err) =>
        done(options.encoding ? out : `${out}${error ? err : ''}`.replaceAll('\r', '').trim()));
    });
  }

  sh(command) {
    return this.adb(['shell', command]);
  }

  /** What stands on the screen, also outside the app: `[{ text, isField, x, y, size }]`. */
  async screen() {
    const tree = await this.sh('uiautomator dump /sdcard/screen.xml >/dev/null 2>&1; cat /sdcard/screen.xml; rm -f /sdcard/screen.xml');
    return [...tree.matchAll(/<node [^>]*>/g)].map(([node]) => {
      const of = (name) => read(node.match(new RegExp(` ${name}="([^"]*)"`))?.[1]);
      const [left, top, right, bottom] = of('bounds').match(/\d+/g).map(Number);
      return {
        text: of('text') || of('content-desc'), isField: of('class').endsWith('EditText'),
        x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2), size: (right - left) * (bottom - top),
      };
    });
  }

  /** The smallest thing that says exactly this, else the smallest that contains it, or undefined. */
  async find(words) {
    const things = (await this.screen()).filter(({ text, size }) => size > 0 && text.includes(words)).sort((a, b) => a.size - b.size);
    return things.find(({ text }) => text.split('\n').includes(words)) ?? things[0];
  }

  /** Whether this comes onto the screen in time. */
  async shows(words, limit = 15_000) {
    return Boolean(await until(() => this.find(words), limit));
  }

  tap({ x, y }) {
    return this.sh(`input tap ${x} ${y}`);
  }

  /** Touches what says this, as soon as it is there. */
  async press(words, limit = 20_000) {
    const thing = await until(() => this.find(words), limit);
    if (!thing) throw new Error(`"${words}" is not on the screen. There is: ${(await this.words()).slice(0, 400)}`);
    await this.tap(thing);
  }

  async words() {
    return (await this.screen()).map(({ text }) => text).filter(Boolean).join(' | ');
  }

  async write(text) {
    const field = await until(async () => (await this.screen()).find(({ isField }) => isField), 15_000);
    if (!field) throw new Error('There is nothing to write into');
    await this.tap(field);
    await sleep(800);
    await this.sh(`input text '${text}'`);
  }

  /** The tags of our own notifications that lie there now. */
  async notifications() {
    const list = await this.sh('dumpsys notification --noredact');
    const ours = list.split('NotificationRecord(').slice(1).filter((one) => one.includes(`pkg=${this.app} `));
    return ours.map((one) => one.match(/ tag=(.*?) importance=/)?.[1] ?? one.match(/ tag=(\S+)/)?.[1]);
  }

  shade(open) {
    return this.sh(`cmd statusbar ${open ? 'expand-notifications' : 'collapse'}`);
  }

  internet(on) {
    return this.sh(`cmd connectivity airplane-mode ${on ? 'disable' : 'enable'}`);
  }

  async picture(name) {
    mkdirSync(this.pictures, { recursive: true });
    writeFileSync(join(this.pictures, `${name}.png`), await this.adb(['exec-out', 'screencap', '-p'], { encoding: 'buffer' }));
  }
}
