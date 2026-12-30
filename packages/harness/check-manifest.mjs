#!/usr/bin/env node
// Checks a merged Android manifest against docs/NATIVE.md: what Google Play would refuse must not come in, neither
// from us nor from a library.
//
//   node packages/harness/check-manifest.mjs [manifest or build folder] [FB_SEND_SMS=false] [FB_SPECIAL_USE=false]
//
// Without a path it looks at the release build of the app. The manifest alone is quick to make:
//   ./gradlew :app:processReleaseMainManifest

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const switches = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')));
const off = (name) => switches[name] === 'false';
const start = args.find((a) => !a.includes('=')) ?? join(dirname(fileURLToPath(import.meta.url)), '../../app/build/app');

const file = existsSync(start) && statSync(start).isDirectory() ? newest(start) : start;
if (!file || !existsSync(file)) {
  console.error(`No merged manifest in ${start}. Build one first, see the top of this file.`);
  process.exit(2);
}
const problems = check(readFileSync(file, 'utf8'));
console.log(`${file}\n${problems.length ? problems.map((p) => `  WRONG  ${p}`).join('\n') : '  all rules are kept'}`);
process.exit(problems.length ? 1 : 0);

/** The newest merged manifest of a release below a build folder, or of any build when there is no release. */
function newest(folder) {
  const root = [join(folder, 'intermediates/merged_manifest'), join(folder, 'app/intermediates/merged_manifest')].find(existsSync);
  if (!root) return null;
  const found = readdirSync(root, { recursive: true })
    .filter((f) => f.endsWith('AndroidManifest.xml'))
    .map((f) => ({ path: join(root, f), release: /^release/i.test(f), at: statSync(join(root, f)).mtimeMs }))
    .sort((a, b) => b.release - a.release || b.at - a.at);
  return found[0]?.path;
}

function check(xml) {
  const text = xml.replace(/<!--[\s\S]*?-->/g, '');
  const tags = (name) => [...text.matchAll(new RegExp(`<${name}\\b([^>]*?)(/?)>`, 'g'))].map((m) => ({
    get: (key) => new RegExp(`android:${key}\\s*=\\s*"([^"]*)"`).exec(m[1])?.[1],
    inside: m[2] ? '' : text.slice(m.index, text.indexOf(`</${name}>`, m.index)),
  }));
  const permissions = [...tags('uses-permission'), ...tags('uses-permission-sdk-23')].map((t) => t.get('name'));
  const services = tags('service').filter((s) => s.get('foregroundServiceType'));
  const problems = [];
  const wrong = (condition, what) => condition && problems.push(what);

  const never = [
    'READ_SMS', 'RECEIVE_SMS', 'READ_CONTACTS', 'READ_MEDIA_\\w+', 'READ_CALL_LOG', 'QUERY_ALL_PACKAGES', 'AD_ID',
    'USE_EXACT_ALARM', 'ACTIVITY_RECOGNITION', 'BODY_SENSORS\\w*', 'health\\.\\w+',
    ...(off('FB_SEND_SMS') ? ['SEND_SMS'] : []),
    ...(off('FB_SPECIAL_USE') ? ['FOREGROUND_SERVICE_SPECIAL_USE'] : []),
  ];
  for (const p of permissions) wrong(new RegExp(`(^|\\.)(${never.join('|')})$`).test(p), `permission ${p}`);

  wrong(/isMonitoringTool/.test(text), 'isMonitoringTool');
  const telephony = tags('uses-feature').filter((f) => f.get('name') === 'android.hardware.telephony');
  wrong(telephony.some((f) => f.get('required') !== 'false'), 'android.hardware.telephony is required');
  wrong(permissions.includes('android.permission.SEND_SMS') && !telephony.length, 'SEND_SMS without telephony required="false"');

  wrong(services.length > 1, `more than one foreground service: ${services.map((s) => s.get('name')).join(', ')}`);
  for (const s of services) {
    const special = s.get('foregroundServiceType').includes('specialUse');
    wrong(special && off('FB_SPECIAL_USE'), `${s.get('name')} uses specialUse`);
    wrong(special && !s.inside.includes('PROPERTY_SPECIAL_USE_FGS_SUBTYPE'), `${s.get('name')} does not say what specialUse is for`);
  }

  // The harness has a door for commands that any other app could use.
  wrong(!/package="online\.fambrella\.harness"/.test(text) && text.includes('online.fambrella.harness'), 'something of the harness');
  return problems;
}
