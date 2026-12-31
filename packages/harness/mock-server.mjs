#!/usr/bin/env node
// A stand-in for the Fambrella server, for people who work on the native plugins.
// It implements docs/api/device.md (calls and link) without any dependency and can misbehave on purpose.
// What it says has the shape of docs/api/contract.json: app/test/core/harness_test.dart compares them.
//
//   node packages/harness/mock-server.mjs                 start on port 8788, control page on http://localhost:8788
//   node packages/harness/mock-server.mjs help            commands to steer the running server from a second terminal
//
// Everything lives in memory. People and phone numbers are invented.

import { createServer, request } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

const PORT = Number(process.env.PORT ?? 8788);
const command = process.argv[2];

if (command && command !== 'start') {
  await client(command, process.argv.slice(3));
} else {
  start();
}

// ------------------------------------------------------------------------------------------------ server

function start() {
  const iso = (ms = Date.now()) => new Date(ms).toISOString();
  const minutes = (n) => iso(Date.now() + n * 60_000);
  const log = (what, text = '') => {
    const line = { at: iso(), what, text };
    state.log.push(line);
    if (state.log.length > 2000) state.log.shift();
    console.log(`${line.at.slice(11, 23)}  ${what.padEnd(9)} ${text}`);
  };

  /** What the server does wrong at the moment. */
  const noFaults = () => ({
    silence: false, //       the link stays open, but nothing is answered or sent, not even a ping
    loseReceipts: false, //  receipts that come over the link are ignored, as if they had been lost
    dropResults: false, //   calls over the link are carried out but never answered
    refuseLink: false, //    the link cannot be opened (503)
    http: null, //           every HTTP call answers with this status, or hangs with "hang"
    revoked: false, //       the device token is not valid any more (401)
    licence: false, //       "I am OK" is refused, because the licence of the person has ended (402)
    delayMs: 0, //           every answer takes this much longer
    keepaliveSec: null, //   overrules what the phone asks for; may be shorter than 60 to test faster
    clockSkewSec: 0, //      the server's clock is this much ahead
  });

  const state = {
    faults: noFaults(),
    link: null, //           the one open connection
    links: [], //            history of connections
    waiting: new Map(), //   envelopes that are not confirmed yet, by id
    sent: [], //             every envelope with its times
    calls: [], //            every call of the phone
    log: [],
    config: sampleConfig(),
    sos: null,
    paused: false, //        the person has stopped the protection
  };

  const serverNow = () => Date.now() + state.faults.clockSkewSec * 1000;

  // ---------------------------------------------------------------- calls

  /** Carries out one device call, whichever way it came. Returns [status, body]. */
  function handle(method, path, body, via) {
    const p = path.replace(/^\/v1/, '').split('?')[0];
    const call = { at: iso(), via, method, path: p, body };
    state.calls.push(call);
    if (state.calls.length > 5000) state.calls.shift();
    const answer = route(method, p, body, via);
    call.status = answer[0];
    log(via === 'link' ? 'call/link' : 'call/http', `${method} ${p} ${answer[0]}${summary(p, body)}`);
    return answer;
  }

  function route(method, p, body, via) {
    const alive = () => ({
      configVersion: state.config.version,
      live: state.config.tracking.live,
      ...(via === 'http' ? { envelopes: waitingInOrder().slice(0, 20).map((w) => w.envelope) } : {}),
    });
    const key = `${method} ${p}`;
    if (state.faults.licence && key === 'POST /device/ok') return [402, error('licence_required', 'Fambrella bu telefonda kapalı')];
    if (key === 'GET /device/config') {
      return [200, { ...state.config, serverTime: iso(serverNow()) }];
    }
    if (key === 'GET /device/envelopes') return [200, { items: waitingInOrder().map((w) => w.envelope) }];
    if (key === 'POST /device/heartbeat') return [200, alive()];
    if (key === 'POST /device/locations') {
      if (!Array.isArray(body?.points)) return bad('points');
      if (body.points.length > 200) return bad('too many points');
      return [200, alive()];
    }
    if (key === 'POST /device/receipts') {
      if (!Array.isArray(body?.items)) return bad('items');
      receipts(body.items, via);
      return [204];
    }
    if (key === 'POST /device/actions') {
      if (!body?.token) return bad('token');
      if (body.token === 'expired') return [410, error('gone', 'Bu soru artık geçerli değil.')];
      return [200, { ok: true, ...(body.token.startsWith('silent') ? {} : { message: 'Ailene iletildi' }) }];
    }
    if (key === 'POST /device/sos') {
      if (!body?.id) return bad('id');
      const again = state.sos?.id === body.id;
      state.sos = { ...(again ? state.sos : {}), ...body, startedAt: again ? state.sos.startedAt : iso(), endedAt: null };
      return [200, { items: [sosShape(state.sos)] }];
    }
    if (method === 'POST' && /^\/device\/sos\/[^/]+\/end$/.test(p)) {
      if (state.sos) state.sos.endedAt = iso();
      return [204];
    }
    if (key === 'POST /device/checkins') {
      if (!body?.id || !Array.isArray(body.memberIds)) return bad('id or memberIds');
      return [200, { items: body.memberIds.map(checkinShape) }];
    }
    if (key === 'POST /device/pause') {
      if (typeof body?.paused !== 'boolean') return bad('paused');
      state.paused = body.paused;
      return [204];
    }
    if (method === 'POST' && ['/device/geofence', '/device/power-off', '/device/activity', '/device/ok'].includes(p)) {
      return [204];
    }
    return [404, error('not_found', 'Bulunamadı')];
  }

  /** The own SOS as the family sees it. Nobody has been reached yet: `send sos.reach` says who was. */
  const sosShape = ({ id, kind = 'sos', point: where = null, startedAt, endedAt, reason = null, smsSentTo = [] }) => ({
    id, familyId: 'f-1', memberId: 'm-ayse', kind, startedAt, endedAt, endedBy: endedAt && 'm-ayse', reason: endedAt && (reason ?? 'safe'),
    person: { name: 'Ayşe', colorIndex: 0, photoUrl: null, phone: null },
    point: where && {
      speed: null, heading: null, altitude: null, motion: 'unknown', ...where,
      at: where.at ?? startedAt, accuracy: where.accuracy ?? 1000, source: 'sos', mock: where.mock ?? false,
    },
    place: null, note: null, track: [],
    responses: [{ memberId: 'm-mehmet', name: 'Mehmet', reached: false, sms: smsSentTo.length > 0, seenAt: null, comingAt: null }],
  });
  const checkinShape = (toId) => {
    const now = serverNow();
    return {
      id: randomUUID(), kind: 'ask', fromIds: ['m-ayse'], toId, note: null, noteFromId: null, askedAt: iso(now), quietSince: null,
      shownAt: null, reachable: true, step: 1, loud: false, steps: [0, 5, 10, 15].map((n) => iso(now + n * 60_000)), nextStepAt: iso(now + 300_000),
      firstIds: [], told: [], state: 'open', endedBy: null, endedAt: null, answeredAt: null, answerNote: null, closedBy: null,
    };
  };

  const error = (code, message) => ({ error: { code, message, details: {} } });
  const bad = (what) => [400, error('invalid_request', `invalid: ${what}`)];

  function summary(p, body) {
    if (p === '/device/locations') return `  ${body?.points?.length ?? 0} points`;
    if (p === '/device/receipts') return `  ${(body?.items ?? []).map((i) => i.state).join(', ')}`;
    if (p === '/device/activity') return `  ${body?.kind}`;
    if (p === '/device/checkins') return `  ${body?.memberIds?.join(', ')}`;
    if (p === '/device/sos') return `  ${body?.kind}${body?.point ? ' with position' : ''}, SMS to ${body?.smsSentTo?.length ?? 0}`;
    if (p === '/device/actions') return `  ${body?.token}${body?.input ? ` "${body.input}"` : ''}`;
    if (p === '/device/heartbeat') return `  battery ${body?.battery?.pct}, config ${body?.configVersion}`;
    return '';
  }

  // ---------------------------------------------------------------- envelopes

  const rank = { critical: 0, high: 1, normal: 2, low: 3 };

  function waitingInOrder() {
    const now = serverNow();
    for (const [id, w] of state.waiting) {
      if (w.envelope.expiresAt && Date.parse(w.envelope.expiresAt) < now) state.waiting.delete(id);
    }
    return [...state.waiting.values()].sort(
      (a, b) =>
        (a.envelope.priority === 'critical' ? 0 : 1) - (b.envelope.priority === 'critical' ? 0 : 1) ||
        a.queuedMs - b.queuedMs,
    );
  }

  function queue(envelope) {
    const tag = envelope.notify?.tag;
    if (tag) {
      // Of several with the same tag only the newest is worth delivering.
      for (const [id, w] of state.waiting) if (w.envelope.notify?.tag === tag && !w.sentMs) state.waiting.delete(id);
    }
    const w = { envelope, queuedMs: Date.now(), sentMs: null, tries: 0, timer: null };
    state.waiting.set(envelope.id, w);
    state.sent.push({ id: envelope.id, type: envelope.type, queuedAt: iso(), times: {}, ms: {} });
    if (state.sent.length > 1000) state.sent.shift();
    log('envelope', `${envelope.type} ${envelope.id.slice(0, 8)} ${state.link?.ready ? '' : '(waits, phone not connected)'}`);
    if (state.link?.ready) deliver(state.link, w);
    return envelope;
  }

  function deliver(link, w) {
    if (link !== state.link || link.dead || state.faults.silence || !state.waiting.has(w.envelope.id)) return;
    w.tries++;
    w.sentMs ??= Date.now();
    link.send({ type: 'envelope', envelope: w.envelope });
    clearTimeout(w.timer);
    w.timer = setTimeout(() => {
      if (!state.waiting.has(w.envelope.id) || link !== state.link) return;
      if (w.tries < 2) {
        log('envelope', `${w.envelope.id.slice(0, 8)} not confirmed, once more`);
        deliver(link, w);
      } else {
        log('link', 'envelope not confirmed within 10 s: closing');
        w.tries = 0;
        link.destroy('unconfirmed');
      }
    }, 5000);
  }

  function receipts(items, via) {
    if (via === 'link' && state.faults.loseReceipts) {
      log('fault', `${items.length} receipt(s) lost on purpose`);
      return;
    }
    for (const item of items) {
      const w = state.waiting.get(item.id);
      if (w) {
        clearTimeout(w.timer);
        state.waiting.delete(item.id);
      }
      const s = state.sent.findLast((e) => e.id === item.id);
      if (s && !s.times[item.state]) {
        s.times[item.state] = iso();
        s.ms[item.state] = Date.now() - Date.parse(s.queuedAt);
      }
    }
  }

  // ---------------------------------------------------------------- link

  function openLink(req, socket) {
    const refuse = (status, text) => {
      log('link', `refused with ${status}`);
      socket.end(`HTTP/1.1 ${status} ${text}\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n${JSON.stringify(error(status === 401 ? 'unauthorized' : 'unavailable', text))}`);
    };
    if (state.faults.refuseLink) return refuse(503, 'Unavailable');
    if (state.faults.revoked || !/^Device \S+/.test(req.headers.authorization ?? '')) return refuse(401, 'Unauthorized');
    if (!/\/device\/ws$/.test(req.url.split('?')[0])) return refuse(404, 'Not Found');

    const accept = createHash('sha1')
      .update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    socket.setNoDelay(true);
    socket.setTimeout(0);

    // dead: like a mobile connection the operator has dropped, neither side hears the other and nobody says so
    const link = { dead: false, openedMs: Date.now(), ready: false, network: '?', keepaliveSec: 240, pings: 0, pongMs: null };
    const record = { openedAt: iso(), closedAt: null, reason: null, network: null, keepaliveSec: null };
    state.links.push(record);
    let gone = false;
    let pingTimer = null;
    let pongTimer = null;
    const helloTimer = setTimeout(() => link.close(4408, 'no hello'), 10_000);

    link.send = (frame) => {
      if (!gone && !link.dead && !state.faults.silence) socket.write(encodeFrame(1, Buffer.from(JSON.stringify(frame))));
    };
    link.close = (code, reason) => {
      if (gone) return;
      const payload = Buffer.alloc(2);
      payload.writeUInt16BE(code);
      socket.end(encodeFrame(8, payload));
      finish(reason);
    };
    link.destroy = (reason) => {
      socket.destroy();
      finish(reason);
    };
    link.bye = (reason) => {
      link.send({ type: 'bye', reason });
      link.close(reason === 'revoked' ? 4401 : reason === 'restart' ? 1012 : 4409, `bye ${reason}`);
    };

    const finish = (reason) => {
      if (gone) return;
      gone = true;
      clearTimeout(helloTimer);
      clearTimeout(pingTimer);
      clearTimeout(pongTimer);
      record.closedAt = iso();
      record.reason = reason;
      if (state.link === link) state.link = null;
      log('link', `closed after ${Math.round((Date.now() - link.openedMs) / 1000)} s: ${reason}`);
    };

    const ping = () => {
      clearTimeout(pingTimer);
      pingTimer = setTimeout(() => {
        if (gone) return;
        if (!link.dead && !state.faults.silence) {
          link.send({ type: 'ping' });
          link.pings++;
          link.pingMs = Date.now();
          clearTimeout(pongTimer);
          pongTimer = setTimeout(() => {
            log('link', 'no pong within 20 s: dead');
            link.destroy('no pong');
          }, 20_000);
        }
        ping();
      }, link.keepaliveSec * 1000);
    };

    const onFrame = (text) => {
      if (link.dead || state.faults.silence) return;
      let f;
      try {
        f = JSON.parse(text);
      } catch {
        return log('link', 'unreadable frame');
      }
      if (f.type === 'hello') {
        clearTimeout(helloTimer);
        if (state.link && state.link !== link) state.link.bye('replaced');
        state.link = link;
        link.ready = true;
        link.network = record.network = f.network;
        record.protection = f.protection;
        link.keepaliveSec = record.keepaliveSec = wantedKeepalive(f.keepaliveSec);
        log('link', `hello over ${f.network}, keep-alive ${link.keepaliveSec} s, battery ${f.battery?.pct}, config ${f.configVersion}`);
        later(() => {
          link.send({
            type: 'welcome',
            serverTime: iso(serverNow()),
            keepaliveSec: link.keepaliveSec,
            configVersion: state.config.version,
            live: state.config.tracking.live,
          });
          for (const w of waitingInOrder()) {
            w.tries = 0;
            deliver(link, w);
          }
          ping();
        });
      } else if (f.type === 'pong') {
        clearTimeout(pongTimer);
        link.pongMs = Date.now() - (link.pingMs ?? Date.now());
        log('link', `pong after ${link.pongMs} ms`);
      } else if (f.type === 'receipts') {
        receipts(f.items ?? [], 'link');
        log('receipts', (f.items ?? []).map((i) => `${i.state} ${String(i.id).slice(0, 8)}`).join(', '));
      } else if (f.type === 'network') {
        link.network = record.network = f.network;
        link.keepaliveSec = record.keepaliveSec = wantedKeepalive(f.keepaliveSec);
        log('link', `now ${f.network}, keep-alive ${link.keepaliveSec} s`);
        ping();
      } else if (f.type === 'call') {
        later(() => {
          const [status, body] = handle(f.method, f.path, f.body, 'link');
          if (state.faults.dropResults) return log('fault', 'result dropped on purpose');
          link.send({ type: 'result', id: f.id, status, body: body ?? null });
        });
      } else {
        log('link', `unknown frame ${f.type}`);
      }
    };

    const decode = frameDecoder(
      (opcode, payload) => {
        if (opcode === 1) onFrame(payload.toString('utf8'));
        else if (opcode === 8) {
          const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
          if (!gone) socket.end(encodeFrame(8, payload));
          finish(`phone closed (${code})`);
        } else if (opcode === 9 && !link.dead && !state.faults.silence) socket.write(encodeFrame(10, payload));
      },
      () => link.destroy('protocol error'),
    );
    socket.on('data', decode);
    socket.on('error', (e) => finish(`error ${e.code ?? e.message}`));
    socket.on('close', () => finish('connection lost'));
  }

  const wantedKeepalive = (asked) =>
    state.faults.keepaliveSec ?? Math.min(900, Math.max(60, Number(asked) || 240));

  const later = (fn) => (state.faults.delayMs ? setTimeout(fn, state.faults.delayMs) : fn());

  // ---------------------------------------------------------------- HTTP

  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      let body = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        return answer(res, 400, error('invalid_request', 'JSON?'));
      }
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/mock/')) return control(url, body, res);
      if (url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(page());
      }
      if (url.pathname.startsWith('/photo/')) {
        res.writeHead(200, { 'content-type': 'image/png' });
        return res.end(samplePhoto());
      }
      if (!url.pathname.startsWith('/v1/device/')) return answer(res, 404, error('not_found', '?'));
      if (state.faults.revoked || !/^Device \S+/.test(req.headers.authorization ?? '')) {
        log('call/http', `${req.method} ${url.pathname} 401`);
        return answer(res, 401, error('unauthorized', 'Bu telefon çıkarıldı'));
      }
      if (state.faults.http === 'hang') return log('fault', `${req.method} ${url.pathname} left hanging`);
      if (state.faults.http) {
        log('fault', `${req.method} ${url.pathname} ${state.faults.http} on purpose`);
        return answer(res, Number(state.faults.http), error('internal', 'Sunucu hatası'));
      }
      later(() => {
        const [status, out] = handle(req.method, url.pathname, body, 'http');
        answer(res, status, out);
      });
    });
  });
  server.on('upgrade', (req, socket) => openLink(req, socket));
  server.listen(PORT, '0.0.0.0', () => {
    log('server', `http://localhost:${PORT}  (from the emulator http://10.0.2.2:${PORT})`);
  });
  process.on('SIGINT', () => {
    state.link?.bye('restart');
    setTimeout(() => process.exit(0), 100);
  });

  function answer(res, status, body) {
    if (status === 204 || body === undefined) {
      res.writeHead(status);
      return res.end();
    }
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  }

  // ---------------------------------------------------------------- control

  function control(url, body, res) {
    const what = url.pathname.slice('/mock/'.length);
    if (what === 'send') {
      const { template, ...rest } = body ?? {};
      if (!template) return answer(res, 200, queue(body));
      const make = templates[template];
      if (!make) return answer(res, 404, { error: `unknown template, one of ${Object.keys(templates).join(' ')}` });
      return answer(res, 200, queue(merge(make(rest), rest)));
    }
    if (what === 'template') return answer(res, 200, templates[url.searchParams.get('name')]?.({}) ?? {});
    if (what === 'faults') {
      if (body?.none) state.faults = noFaults();
      else if (body) Object.assign(state.faults, body);
      if (body) log('fault', JSON.stringify(state.faults));
      return answer(res, 200, state.faults);
    }
    if (what === 'bye') {
      const reason = body?.reason ?? 'restart';
      if (reason === 'revoked') state.faults.revoked = true;
      state.link?.bye(reason);
      return answer(res, 200, { ok: true });
    }
    if (what === 'drop') {
      state.link?.destroy('dropped on purpose');
      return answer(res, 200, { ok: true });
    }
    if (what === 'dead') {
      if (state.link) state.link.dead = true;
      log('fault', 'this connection is dead from now on, a new one is fine');
      return answer(res, 200, { ok: true });
    }
    if (what === 'config') {
      if (body) {
        state.config = merge(state.config, body);
        state.config.version++;
        state.config.summary.updatedAt = iso();
        if (!body.quiet) queue(templates['config.changed']({}));
      }
      return answer(res, 200, state.config);
    }
    if (what === 'calls') {
      const path = url.searchParams.get('path');
      const n = Number(url.searchParams.get('n') ?? 50);
      return answer(res, 200, state.calls.filter((c) => !path || c.path.includes(path)).slice(-n));
    }
    if (what === 'state') {
      return answer(res, 200, {
        connected: !!state.link?.ready,
        link: state.link && {
          sinceSec: Math.round((Date.now() - state.link.openedMs) / 1000),
          network: state.link.network,
          keepaliveSec: state.link.keepaliveSec,
          pings: state.link.pings,
          pongMs: state.link.pongMs,
        },
        waiting: waitingInOrder().map((w) => `${w.envelope.type} ${w.envelope.id}`),
        faults: state.faults,
        links: state.links.slice(-30),
        sent: state.sent.slice(-30),
        sos: state.sos,
      });
    }
    if (what === 'log') return answer(res, 200, state.log.slice(-Number(url.searchParams.get('n') ?? 200)));
    if (what === 'reset') {
      state.waiting.clear();
      state.calls.length = state.sent.length = state.links.length = state.log.length = 0;
      state.faults = noFaults();
      state.sos = null;
      const version = state.config.version + 1;
      state.config = sampleConfig();
      state.config.version = version;
      return answer(res, 200, { ok: true });
    }
    return answer(res, 404, { error: 'unknown' });
  }

  // ---------------------------------------------------------------- samples

  function sampleConfig() {
    const member = (memberId, name, colorIndex, more) => ({
      memberId, name, colorIndex, photoUrl: null, state: 'ok', placeName: null, since: null,
      off: false, lastSeenAt: iso(), battery: { pct: 80, charging: false }, phone: null, ...more,
    });
    return {
      version: 1,
      serverTime: iso(),
      off: false, //         the licence of the person has ended
      alarms: true, //       SOS and sirens work, also then
      lang: 'tr',
      owner: {
        userId: 'u-ayse',
        displayName: 'Ayşe',
        families: [{ familyId: 'f-1', familyName: 'Yılmaz ailesi', memberId: 'm-ayse', role: 'owner', simpleMode: false }],
      },
      tracking: { enabled: false, viewerCount: 3, movingIntervalSec: 45, movingDistanceM: 75, stillHeartbeatMin: 15, live: null },
      geofences: [{ placeId: 'p-home', lat: 41.0422, lng: 29.0083, radiusM: 150 }],
      inactivity: { enabled: false },
      crash: { enabled: false, sensitivity: 'normal', countdownSec: 30 },
      battery: { alertPct: 15 },
      sos: {
        activeId: null, holdMs: 2000, serverTimeoutMs: 8000,
        smsRecipients: [{ name: 'Mehmet', phone: '+90 555 000 00 01' }, { name: 'Zeynep', phone: '+90 555 000 00 02' }],
        silentSmsRecipients: [{ name: 'Zeynep', phone: '+90 555 000 00 02' }],
      },
      healthCard: {
        name: 'Ayşe', birthDate: '1984-05-17', bloodType: 'A Rh+', allergies: ['Penisilin'], conditions: ['Astım'], notes: null,
        medicines: [{ name: 'Ventolin', dose: '1 puf' }],
        contacts: [{ name: 'Mehmet', phone: '+90 555 000 00 01', relation: 'Eş' }],
      },
      reminders: [],
      summary: {
        updatedAt: iso(), familyId: 'f-1', familyName: 'Yılmaz ailesi', meId: 'm-ayse',
        members: [
          member('m-ayse', 'Ayşe', 0, { placeName: 'Ev', since: iso(Date.now() - 7200_000) }),
          member('m-mehmet', 'Mehmet', 5, { placeName: 'İş', phone: '+90 555 000 00 01', battery: { pct: 34, charging: false } }),
          member('m-zeynep', 'Zeynep', 3, { placeName: 'Okul', phone: '+90 555 000 00 02' }),
          member('m-can', 'Can', 7, { state: 'low_battery', battery: { pct: 9, charging: false }, phone: '+90 555 000 00 03' }),
          member('m-nermin', 'Nermin', 2, { state: 'unreachable', lastSeenAt: iso(Date.now() - 5400_000), phone: '+90 555 000 00 04' }),
        ],
        question: null, sos: [], nextDose: null,
      },
    };
  }

  /** A reminder some seconds from now, for `config reminder=30`; faster with `every=1 until=2` (minutes). */
  function sampleReminder(sec, { kind = 'dose', every = 10, until = 30 }) {
    const id = randomUUID();
    const texts = {
      dose: ['İlaç zamanı', 'Ventolin, 1 puf', 'meds'],
      event: ['Diş hekimi', 'Saat 14.30, Beşiktaş', 'calendar'],
      mood: ['Bugün nasılsın?', 'Bir dokunuşla yaz', 'mood'],
      timer: ['Güvenlik sayacı doldu', 'İyi olduğunu ailene bildir', 'safety'],
    }[kind];
    return {
      id, at: iso(Date.now() + sec * 1000), kind, title: texts[0], body: texts[1], channel: texts[2],
      link: kind === 'dose' ? `/meds/${id}` : '/today', tag: `${kind}:${id}`, sound: kind === 'timer' ? 'urgent' : 'soft',
      repeatEveryMin: kind === 'dose' ? every : null,
      repeatUntil: kind === 'dose' ? iso(Date.now() + sec * 1000 + until * 60_000) : null,
      expiresAt: iso(Date.now() + sec * 1000 + 240 * 60_000),
      actions: kind === 'dose'
        ? [
            { id: 'taken', label: 'Aldım', kind: 'server', token: `taken-${id}` },
            { id: 'snooze', label: 'Ertele', kind: 'snooze', minutes: 10 },
            { id: 'skip', label: 'Atla', kind: 'server', token: `skip-${id}` },
          ]
        : [],
    };
  }

  const face = (name, colorIndex, photo) => ({ name, colorIndex, photoUrl: photo ? `http://10.0.2.2:${PORT}/photo/${name}` : null });
  const base = (type, priority, o) => ({
    v: 1, id: randomUUID(), type, familyId: 'f-1', memberId: 'm-mehmet', at: iso(serverNow()),
    expiresAt: iso(serverNow() + (Number(o.ttlSec) || 600) * 1000), priority, notify: null, data: {},
  });
  const point = () => ({
    at: iso(serverNow()), lat: 41.0422, lng: 29.0083, accuracy: 12, speed: null, heading: null, altitude: null,
    motion: 'still', source: 'sos', mock: false,
  });
  const n = () => randomUUID().slice(0, 8);

  /** Ready-made envelopes. Any field can be overruled: `send chat notify.title=Can`. */
  const templates = {
    'siren.start': (o) => {
      const sirenId = o.sirenId ?? `siren-${n()}`;
      return {
        ...base('siren.start', 'critical', o),
        notify: {
          channel: 'siren', title: 'Mehmet seni arıyor', body: 'Telefonuna bakar mısın?', tag: `siren:${sirenId}`, link: '/home',
          sound: 'urgent', face: face('Mehmet', 5, true),
          actions: [{ id: 'here', label: 'Buradayım', kind: 'server', token: `siren-${sirenId}` }],
        },
        data: { sirenId, round: 1, fromName: 'Mehmet', message: 'Telefonuna bakar mısın?', ringSec: 60, answerToken: `siren-${sirenId}` },
      };
    },
    'siren.stop': (o) => ({ ...base('siren.stop', 'high', o), data: { sirenId: o.sirenId ?? '?' } }),
    'sos.start': (o) => {
      const sosId = o.sosId ?? `sos-${n()}`;
      const silent = o.kind === 'silent';
      const quiet = o.quiet === true || o.quiet === 'on';
      // For a helper so close by that the danger may stand next to them, too.
      const neutral = o.neutral === true || o.neutral === 'on';
      return {
        ...base('sos.start', 'critical', o), memberId: 'm-zeynep',
        notify: {
          channel: 'sos', title: silent ? 'Zeynep sessizce yardım istiyor' : 'Zeynep yardım istiyor',
          body: silent ? 'Arama, mesaj atma. Okul, 2 dakika önce' : 'Okul, 2 dakika önce', tag: `sos:${sosId}`, link: `/sos/${sosId}`,
          sound: quiet ? 'none' : 'urgent', face: face('Zeynep', 3, true),
          actions: [
            { id: 'coming', label: 'Geliyorum', kind: 'server', token: `coming-${sosId}` },
            ...(silent ? [] : [{ id: 'call', label: 'Ara', kind: 'dial', phone: '+90 555 000 00 02' }]),
          ],
        },
        data: {
          sosId, name: 'Zeynep', phone: silent ? null : '+90 555 000 00 02', kind: o.kind ?? 'sos', quiet, point: point(), place: 'Okul', startedAt: iso(serverNow()), alertedAt: iso(serverNow()),
          comingToken: `coming-${sosId}`, seenToken: `seen-${sosId}`,
          ...(neutral && { neutral: { title: 'Fambrella', body: 'Yeni bir mesajın var' } }),
        },
      };
    },
    'sos.update': (o) => ({ ...base('sos.update', 'high', o), data: { sosId: o.sosId ?? '?', point: point(), place: null } }),
    'sos.end': (o) => ({ ...base('sos.end', 'high', o), data: { sosId: o.sosId ?? '?', reason: 'safe', endedBy: 'm-zeynep' } }),
    'sos.reach': (o) => ({
      ...base('sos.reach', 'high', o),
      data: {
        sosId: o.sosId ?? state.sos?.id ?? '?', reached: ['m-mehmet', 'm-zeynep'], seen: ['m-zeynep'], coming: [], comingAt: {}, complete: true, quiet: [],
        unreached: [{ memberId: 'm-nermin', name: 'Nermin', phone: '+90 555 000 00 04' }],
      },
    }),
    'checkin.ask': (o) => {
      const level = Number(o.level) || 1;
      const checkinId = `checkin-${n()}`;
      return {
        ...base('checkin.ask', level === 2 ? 'critical' : 'high', o),
        notify: {
          channel: 'checkin', title: 'Mehmet soruyor', body: 'Nasılsın?', tag: `checkin:${checkinId}`, link: `/checkins/${checkinId}`,
          sound: level === 2 ? 'urgent' : 'default', face: face('Mehmet', 5),
          actions: [
            { id: 'ok', label: 'İyiyim', kind: 'server', token: `ok-${checkinId}` },
            { id: 'help', label: 'Yardım lazım', kind: 'server', token: `help-${checkinId}` },
          ],
        },
        data: { checkinId, level, okToken: `ok-${checkinId}`, helpToken: `help-${checkinId}` },
      };
    },
    'timer.due': (o) => {
      const timerId = `timer-${n()}`;
      return {
        ...base('timer.due', 'critical', o),
        notify: {
          channel: 'safety', title: 'Güvenlik sayacı doldu', body: 'İyi olduğunu bildir', tag: `timer:${timerId}`, link: `/timers/${timerId}`,
          sound: 'urgent', face: null, actions: [{ id: 'ok', label: 'İyiyim', kind: 'server', token: `ok-${timerId}` }],
        },
        data: { timerId, okToken: `ok-${timerId}`, graceSec: 120, people: ['m-mehmet', 'm-nermin'] },
      };
    },
    'timer.alert': (o) => {
      const timerId = `timer-${n()}`;
      return {
        ...base('timer.alert', 'critical', o), memberId: 'm-zeynep',
        notify: {
          channel: 'safety', title: 'Zeynep eve varmadı', body: 'Güvenlik sayacı doldu, yanıt vermiyor', tag: `timer:${timerId}`, link: `/timers/${timerId}`,
          sound: 'urgent', face: face('Zeynep', 3, true), actions: [{ id: 'call', label: 'Ara', kind: 'dial', phone: '+90 555 000 00 02' }],
        },
        data: { timerId, memberId: 'm-zeynep', name: 'Zeynep', phone: '+90 555 000 00 02', point: point(), place: null, startedAt: iso(serverNow() - 1800_000) },
      };
    },
    // Critical, but no type the phone knows in particular.
    help: (o) => ({
      ...base('checkin.help', 'critical', o), memberId: 'm-nermin',
      notify: {
        channel: 'checkin', title: 'Nermin yardım istiyor', body: 'Nasılsın sorusuna "Yardım lazım" dedi', tag: `help:${n()}`, link: '/member/m-nermin',
        sound: 'urgent', face: face('Nermin', 2), actions: [{ id: 'call', label: 'Ara', kind: 'dial', phone: '+90 555 000 00 04' }],
      },
      data: { checkinId: 'c-2', memberId: 'm-nermin' },
    }),
    arrival: (o) => ({
      ...base('place.event', 'normal', o), memberId: 'm-zeynep',
      notify: {
        channel: 'arrivals', title: 'Zeynep okula vardı', body: '08.52', tag: `arrival:${n()}`, link: '/member/m-zeynep',
        sound: 'arrive', face: face('Zeynep', 3, true), actions: [],
      },
      data: { placeId: 'p-school', memberId: 'm-zeynep', kind: 'arrive' },
    }),
    chat: (o) => ({
      ...base('chat.message', 'normal', o),
      notify: {
        channel: 'chat', title: 'Mehmet', body: 'Akşama ekmek alır mısın?', tag: 'chat:c-1', link: '/chat/c-1', sound: 'default',
        face: face('Mehmet', 5),
        actions: [{ id: 'reply', label: 'Yanıtla', kind: 'server', token: `silent-reply-${n()}`, input: 'text' }],
      },
      data: { conversationId: 'c-1', messageId: `m-${n()}`, unread: 1 },
    }),
    battery: (o) => ({
      ...base('safety.battery', 'high', o), memberId: 'm-can',
      notify: {
        channel: 'safety', title: 'Can: pil %9', body: 'Telefon yakında kapanabilir', tag: 'battery:m-can', link: '/member/m-can',
        sound: 'default', face: face('Can', 7), actions: [{ id: 'call', label: 'Ara', kind: 'dial', phone: '+90 555 000 00 03' }],
      },
      data: { memberId: 'm-can', pct: 9 },
    }),
    'config.changed': (o) => ({ ...base('config.changed', 'low', o), data: { version: state.config.version } }),
    'live.start': (o) => {
      const live = { until: iso(serverNow() + (Number(o.sec) || 120) * 1000), intervalSec: 5 };
      state.config.tracking.live = live;
      return { ...base('live.start', 'high', o), data: live };
    },
    'live.end': (o) => {
      state.config.tracking.live = null;
      return { ...base('live.end', 'low', o), data: {} };
    },
    cancel: (o) => ({ ...base('cancel', 'low', o), data: { tag: o.tag ?? 'chat:c-1' } }),
    unknown: (o) => ({
      ...base('something.new', 'normal', o),
      notify: { channel: 'notYetKnown', title: 'Yeni bir tür', body: 'Eski uygulama bunu da gösterir', sound: 'whoKnows', actions: [{ kind: 'teleport' }] },
      data: { nested: { deep: [1, 2, { x: null }] } },
    }),
  };

  /** Puts values from `more` into `target`; understands `notify.title` and the short cuts of the command line. */
  function merge(target, more) {
    for (const [key, value] of Object.entries(more)) {
      if (['ttlSec', 'level', 'quiet', 'sec', 'sirenId', 'sosId', 'tag'].includes(key)) continue;
      if (key === 'reminder') {
        target.reminders = [...target.reminders, sampleReminder(Number(value), more)];
        continue;
      }
      if (key === 'question') {
        target.summary.question = value
          ? { checkinId: 'c-1', fromMemberId: 'm-mehmet', fromName: 'Mehmet', askedAt: iso(), okToken: 'ok-c-1', helpToken: 'help-c-1' }
          : null;
        continue;
      }
      if (['kind', 'every', 'until'].includes(key)) continue;
      const path = key.split('.');
      let at = target;
      for (const part of path.slice(0, -1)) at = at[part] ??= {};
      const last = path.at(-1);
      if (value && typeof value === 'object' && !Array.isArray(value) && at[last] && typeof at[last] === 'object') merge(at[last], value);
      else at[last] = value;
    }
    return target;
  }

  function page() {
    const buttons = Object.keys(templates).map((t) => `<button data-t="${t}">${t}</button>`).join(' ');
    const toggles = ['silence', 'loseReceipts', 'dropResults', 'refuseLink', 'revoked']
      .map((f) => `<label><input type=checkbox data-f="${f}"> ${f}</label>`).join(' ');
    return `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Mock server</title>
<style>body{font:15px/1.5 system-ui;margin:24px auto;max-width:900px;padding:0 16px;color:#141E33;background:#F6F7FA}
h1{font-size:22px}h2{font-size:16px;margin:24px 0 8px}button{font:inherit;padding:6px 12px;margin:0 4px 8px 0;border:1px solid #cbd2df;border-radius:10px;background:#fff;cursor:pointer}
button:hover{border-color:#141E33}label{margin-right:16px;white-space:nowrap}textarea{width:100%;height:220px;font:13px/1.45 ui-monospace,monospace;box-sizing:border-box}
pre{background:#fff;border:1px solid #E3E7EF;border-radius:12px;padding:12px;font:12.5px/1.5 ui-monospace,monospace;overflow:auto;max-height:420px}#s{font-weight:600}</style>
<h1>Mock server</h1><p id=s></p>
<h2>Send an envelope</h2><p>${buttons}<br><small>Shift + click puts it into the box below instead, to change it first.</small></p>
<textarea id=e spellcheck=false placeholder="Any envelope as JSON"></textarea><p><button id=send>Send what is in the box</button></p>
<h2>Misbehave</h2><p>${toggles}</p>
<p>HTTP answers <select id=http><option value="">normally<option>500<option>503<option>429<option>404<option>hang</select>
&nbsp; keep-alive <input id=ka size=4 placeholder=auto> s</p>
<p><button data-b=restart>bye: restart</button><button data-b=replaced>bye: replaced</button><button data-b=revoked>bye: revoked</button><button id=drop>cut the connection</button><button id=none>behave again</button></p>
<h2>Configuration</h2><p><button data-c='{"tracking":{"enabled":true}}'>tracking on</button><button data-c='{"tracking":{"enabled":false}}'>tracking off</button>
<button data-c='{"reminder":30}'>dose in 30 s</button><button data-c='{"reminder":30,"kind":"timer"}'>timer in 30 s</button><button data-c='{"reminders":[]}'>no reminders</button></p>
<h2>What happened</h2><pre id=l></pre>
<script>
const $=q=>document.querySelector(q),post=(p,b)=>fetch('/mock/'+p,{method:'POST',body:JSON.stringify(b??{})}).then(r=>r.json());
document.body.onclick=async e=>{const d=e.target.dataset;if(d.t){if(e.shiftKey)$('#e').value=JSON.stringify(await(await fetch('/mock/template?name='+d.t)).json(),null,2);else post('send',{template:d.t})}
if(d.b)post('bye',{reason:d.b});if(d.c)post('config',JSON.parse(d.c));if(e.target.id=='drop')post('drop');if(e.target.id=='none')post('faults',{none:true});
if(e.target.id=='send')try{post('send',JSON.parse($('#e').value))}catch(x){alert(x)}};
document.body.onchange=e=>{const d=e.target.dataset;if(d.f)post('faults',{[d.f]:e.target.checked});if(e.target.id=='http')post('faults',{http:e.target.value||null});if(e.target.id=='ka')post('faults',{keepaliveSec:Number(e.target.value)||null})};
setInterval(async()=>{const s=await(await fetch('/mock/state')).json(),l=await(await fetch('/mock/log?n=120')).json();
$('#s').textContent=s.connected?'Phone connected for '+s.link.sinceSec+' s over '+s.link.network+', keep-alive '+s.link.keepaliveSec+' s':'No phone connected'+(s.waiting.length?', '+s.waiting.length+' envelope(s) waiting':'');
for(const c of document.querySelectorAll('[data-f]'))c.checked=s.faults[c.dataset.f];
$('#l').textContent=l.reverse().map(x=>x.at.slice(11,23)+'  '+x.what.padEnd(9)+' '+x.text).join('\\n')},1000)</script>`;
  }
}

// ------------------------------------------------------------------------------------------------ WebSocket frames

function encodeFrame(opcode, payload) {
  const n = payload.length;
  const head = n < 126 ? Buffer.alloc(2) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
  head[0] = 0x80 | opcode;
  if (n < 126) head[1] = n;
  else if (n < 65536) {
    head[1] = 126;
    head.writeUInt16BE(n, 2);
  } else {
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([head, payload]);
}

function frameDecoder(onMessage, onError) {
  let buffer = Buffer.alloc(0);
  let parts = [];
  let partOpcode = 0;
  return (data) => {
    buffer = Buffer.concat([buffer, data]);
    for (;;) {
      if (buffer.length < 2) return;
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let length = buffer[1] & 0x7f;
      let at = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        at = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        length = Number(buffer.readBigUInt64BE(2));
        at = 10;
      }
      if (!masked || length > 1 << 20) return onError();
      if (buffer.length < at + 4 + length) return;
      const mask = buffer.subarray(at, at + 4);
      const payload = Buffer.from(buffer.subarray(at + 4, at + 4 + length));
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      buffer = buffer.subarray(at + 4 + length);
      if (opcode >= 8) onMessage(opcode, payload);
      else {
        if (opcode !== 0) {
          parts = [];
          partOpcode = opcode;
        }
        parts.push(payload);
        if (fin) onMessage(partOpcode, Buffer.concat(parts));
      }
    }
  };
}

/** A small test picture (yellow disc on ink), so that loading photos can be seen. */
function samplePhoto() {
  const size = 96;
  const rows = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0, at = 0; y < size; y++) {
    rows[at++] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = Math.hypot(x - 48, y - 42) < 26 ? [0xff, 0xc4, 0x2e] : [0x14, 0x1e, 0x33];
      rows[at++] = r;
      rows[at++] = g;
      rows[at++] = b;
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------------------------------------ command line

async function client(command, args) {
  const values = {};
  const names = [];
  for (const a of args) {
    const at = a.indexOf('=');
    if (at < 0) names.push(a);
    else {
      const text = a.slice(at + 1);
      let value = text;
      if (/^(true|on)$/.test(text)) value = true;
      else if (/^(false|off)$/.test(text)) value = false;
      else if (text === 'null') value = null;
      else if (/^-?\d+(\.\d+)?$/.test(text)) value = Number(text);
      else if (/^[[{]/.test(text)) value = JSON.parse(text);
      values[a.slice(0, at)] = value;
    }
  }
  const call = (method, path, body) =>
    new Promise((resolve, reject) => {
      const req = request({ port: PORT, method, path: `/mock/${path}` }, (res) => {
        let text = '';
        res.on('data', (c) => (text += c));
        res.on('end', () => resolve(JSON.parse(text)));
      });
      req.on('error', () => reject(new Error(`no mock server on port ${PORT}`)));
      req.end(body ? JSON.stringify(body) : undefined);
    });
  const show = (x) => console.log(JSON.stringify(x, null, 2));
  try {
    if (command === 'send') show(await call('POST', 'send', { template: names[0], ...values }));
    else if (command === 'faults') {
      show(await call(names.length || Object.keys(values).length ? 'POST' : 'GET', 'faults',
        names[0] === 'none' ? { none: true } : Object.keys(values).length ? values : undefined));
    }
    else if (command === 'bye') show(await call('POST', 'bye', { reason: names[0] ?? 'restart' }));
    else if (command === 'drop' || command === 'dead') show(await call('POST', command, {}));
    else if (command === 'config') show(await call(Object.keys(values).length ? 'POST' : 'GET', 'config', Object.keys(values).length ? values : undefined));
    else if (command === 'calls') show(await call('GET', `calls?n=${values.n ?? 50}${names[0] ? `&path=${encodeURIComponent(names[0])}` : ''}`));
    else if (command === 'state') show(await call('GET', 'state'));
    else if (command === 'log') for (const l of await call('GET', `log?n=${names[0] ?? 60}`)) console.log(`${l.at.slice(11, 23)}  ${l.what.padEnd(9)} ${l.text}`);
    else if (command === 'reset') show(await call('POST', 'reset', {}));
    else {
      console.log(`Commands for the running mock server:
  send <template> [field=value …]   siren.start siren.stop sos.start sos.update sos.end sos.reach checkin.ask timer.due
                                    timer.alert help arrival chat battery config.changed live.start live.end cancel
                                    unknown
                                    for example: send checkin.ask level=2      send siren.start ttlSec=5 data.ringSec=10
                                                 send sos.start kind=silent quiet=on
                                                 send siren.stop sirenId=…     send chat notify.body="Merhaba"
  config [path=value …]             change the configuration and tell the phone: config tracking.enabled=on
                                    config reminder=30 [kind=dose|event|mood|timer] plans a reminder in 30 seconds
                                    config question=on|off    somebody waits for an answer
  faults [name=value …] | none      silence loseReceipts dropResults refuseLink revoked = on|off, http=500|hang|null,
                                    delayMs=3000, keepaliveSec=20, clockSkewSec=7200
  bye restart|replaced|revoked      end the link politely
  drop                              cut the connection without a word
  dead                              the connection hears nothing any more and nobody notices; a new one works
  state | calls [path] [n=50] | log [lines] | reset`);
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
