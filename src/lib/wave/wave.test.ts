import { describe, expect, it } from 'vitest';
import { canonicalize, parseCanonical } from './canonical';
import { hmac, importHmacKey, messageMacInput, sdpFingerprint, sha256 } from './crypto';
import { fromBase64Url, randomBytes, toBase64Url, toHex, utf8 } from './encoding';
import { openFrame, sealFrame } from './frames';
import { checkOffer, sanitizeFileName } from './policy';
import { Direction, open, ProtocolError, seal, WAVE_LIMITS } from './protocol';
import { connectPair, fakePdf, memorySinks, memorySource } from './testkit';
import { TransferStore } from './transfer';
import type { WaveEvent } from './session';

const ready = (e: { type: string }) => e.type === 'ready';
const closed = (e: { type: string }) => e.type === 'closed';

describe('canonical JSON', () => {
  it('sorts keys, keeps integers and escapes like JSON.stringify', () => {
    expect(canonicalize({ b: 1, a: [true, null, 'x'], c: { z: -5, y: 'é"\\\n\u0001/' } })).toBe(
      '{"a":[true,null,"x"],"b":1,"c":{"y":"é\\"\\\\\\n\\u0001/","z":-5}}'
    );
  });

  it('refuses fractions, unsafe integers, odd keys and lone surrogates', () => {
    expect(() => canonicalize({ a: 1.5 })).toThrow();
    expect(() => canonicalize({ a: 2 ** 53 })).toThrow();
    expect(() => canonicalize({ 'a b': 1 })).toThrow();
    expect(() => canonicalize({ a: '\ud800' })).toThrow();
  });

  it('accepts only the canonical form when parsing', () => {
    expect(parseCanonical('{"a":1,"b":[]}')).toEqual({ a: 1, b: [] });
    expect(() => parseCanonical('{"b":[],"a":1}')).toThrow();
    expect(() => parseCanonical('{"a": 1}')).toThrow();
    expect(() => parseCanonical('{"a":1.0}')).toThrow();
    expect(() => parseCanonical('{"a":1,"a":2}')).toThrow();
  });
});

describe('encodings', () => {
  it('round-trips base64url and refuses padding or stray bits', () => {
    for (const n of [0, 1, 2, 3, 16, 65]) {
      const bytes = randomBytes(n);
      expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
    }
    expect(() => fromBase64Url('AA==')).toThrow();
    expect(() => fromBase64Url('AB')).toThrow();
  });

  it('reads the DTLS fingerprint from an SDP', () => {
    const sdp = 'v=0\r\na=group:BUNDLE 0\r\na=fingerprint:SHA-256 ab:cd:ef\r\n';
    expect(sdpFingerprint(sdp)).toBe('sha-256 AB:CD:EF');
    expect(() => sdpFingerprint('v=0\r\n')).toThrow();
  });
});

describe('control messages', () => {
  it('rejects tampering, replays, other sessions, stale clocks and non-canonical bytes', async () => {
    const key = randomBytes(32);
    const sender = await Direction.create(key);
    const receiver = await Direction.create(key);
    const sid = 'gp_testpairing01';
    const first = await seal(sender, { sid, type: 'status', body: { internet: true } });
    expect((await open(receiver, sid, first)).body).toEqual({ internet: true });

    await expect(open(receiver, sid, first)).rejects.toMatchObject({ code: 'replay' });

    const second = await seal(sender, { sid, type: 'ping', body: { n: 1 } });
    const tampered = second.replace('"n":1', '"n":2');
    await expect(open(receiver, sid, tampered)).rejects.toMatchObject({ code: 'bad_mac' });

    const otherReceiver = await Direction.create(key);
    await expect(open(otherReceiver, 'gp_otherpairing1', await seal(await Direction.create(key), { sid, type: 'ping', body: { n: 1 } }))).rejects.toMatchObject({
      code: 'wrong_session'
    });

    const late = await seal(await Direction.create(key), { sid, type: 'ping', body: {}, now: Date.now() - 11 * 60 * 1000 });
    await expect(open(await Direction.create(key), sid, late)).rejects.toMatchObject({ code: 'expired' });

    // A correctly MAC'd but non-canonical encoding is still refused.
    const json = `{"body":{},"corr":"","id":"${toBase64Url(randomBytes(16))}","seq":1, "sid":"${sid}","ts":${Date.now()},"type":"ping","v":1}`;
    const mac = toBase64Url(await hmac(await importHmacKey(key), messageMacInput(json)));
    await expect(open(await Direction.create(key), sid, `${mac}.${json}`)).rejects.toMatchObject({ code: 'malformed' });
  });

  it('frames carry the sequence number and refuse changed bytes', async () => {
    const key = randomBytes(32);
    const tx = await Direction.create(key);
    const rx = await Direction.create(key);
    const tid = toBase64Url(randomBytes(16));
    const frame = await sealFrame(tx, { tid, index: 3, last: true, payload: utf8('hello') });
    const copy = frame.slice();
    copy[40] ^= 1;
    await expect(openFrame(await Direction.create(key), copy)).rejects.toBeInstanceOf(ProtocolError);
    const opened = await openFrame(rx, frame);
    expect(opened).toMatchObject({ tid, index: 3, last: true, seq: 1 });
    await expect(openFrame(rx, frame)).rejects.toMatchObject({ code: 'replay' });
  });
});

describe('file policy', () => {
  it('keeps safe names and refuses other types, empty and oversized files', () => {
    expect(sanitizeFileName('../../etc/..statement.pdf')).toBe('statement.pdf');
    expect(sanitizeFileName('a‮gnp.pdf')).toBe('agnp.pdf');
    expect(checkOffer({ name: 'x.exe', size: 10, mime: 'application/octet-stream' }, 1e9)).toMatchObject({ ok: false, problem: 'type' });
    expect(checkOffer({ name: 'x.pdf', size: 10, mime: 'image/png' }, 1e9)).toMatchObject({ ok: false, problem: 'type' });
    expect(checkOffer({ name: 'x.pdf', size: 0, mime: 'application/pdf' }, 1e9)).toMatchObject({ ok: false, problem: 'empty' });
    expect(checkOffer({ name: 'x.pdf', size: WAVE_LIMITS.maxFileBytes + 1, mime: 'application/pdf' }, 1e10)).toMatchObject({
      ok: false,
      problem: 'too_large'
    });
    expect(checkOffer({ name: 'x.pdf', size: 100, mime: 'application/pdf' }, 99)).toMatchObject({ ok: false, problem: 'quota' });
    expect(checkOffer({ name: 'x.pdf', size: 100, mime: 'application/pdf' }, 1e9)).toMatchObject({ ok: true, name: 'x.pdf' });
  });
});

describe('sessions', () => {
  it('agree on the code and channel binding', async () => {
    const pair = connectPair({});
    const [g, b] = await Promise.all([pair.waitFor('gateway', ready), pair.waitFor('browser', ready)]);
    expect(g.type === 'ready' && b.type === 'ready').toBe(true);
    if (g.type !== 'ready' || b.type !== 'ready') return;
    expect(g.sas).toMatch(/^\d{6}$/);
    expect(g.sas).toBe(b.sas);
    expect(g.channelBinding).toBe(b.channelBinding);
    expect(g.peerName).toBe('Test browser');
    pair.gateway.end();
  });

  it('detect a man in the middle through the DTLS fingerprints', async () => {
    const pair = connectPair({ gatewaySeesBrowserFp: 'sha-256 66:66:66' });
    const [g, b] = await Promise.all([pair.waitFor('gateway', closed), pair.waitFor('browser', closed)]);
    expect(g).toMatchObject({ reason: 'key_mismatch', security: true });
    expect(b).toMatchObject({ reason: 'key_mismatch', security: true });
  });

  it('close on a replayed or forged message after the handshake', async () => {
    let captured: string | null = null;
    let replay = false;
    const pair = connectPair({
      tap: (m) => {
        if (m.from === 'browser' && m.kind === 'text' && (m.data as string).includes('"type":"status"')) {
          captured = m.data as string;
          if (replay) return [m, { kind: 'text', data: captured }];
        }
        return [m];
      }
    });
    await Promise.all([pair.waitFor('gateway', ready), pair.waitFor('browser', ready)]);
    replay = true;
    pair.browser.sendStatus({ online: true });
    const g = await pair.waitFor('gateway', closed);
    expect(g).toMatchObject({ reason: 'replay', security: true });
  });

  it('send files both ways and verify SHA-256', async () => {
    const sinks = { gateway: memorySinks(), browser: memorySinks() };
    const pair = connectPair({ sinks: { gateway: sinks.gateway.factory, browser: sinks.browser.factory } });
    await Promise.all([pair.waitFor('gateway', ready), pair.waitFor('browser', ready)]);

    const toBrowser = fakePdf(300_000, 1);
    const toPhone = fakePdf(5 * 1024 * 1024 + 123, 2); // larger than the 4 MiB window
    const t1 = await pair.gateway.sendFile(memorySource(toBrowser), 'Statement Nov 2026.pdf');
    const t2 = await pair.browser.sendFile(memorySource(toPhone), 'contract.pdf');

    const done = (tid: string) => (e: { type: string; transfer?: { tid: string; state: string } }) =>
      e.type === 'transfer' && e.transfer?.tid === tid && e.transfer.state === 'done';
    await Promise.all([pair.waitFor('gateway', done(t1), 10000), pair.waitFor('browser', done(t1), 10000)]);
    await Promise.all([pair.waitFor('browser', done(t2), 20000), pair.waitFor('gateway', done(t2), 20000)]);

    expect(toHex(sinks.browser.files.get(t1)!)).toBe(toHex(toBrowser));
    expect(toHex(sinks.gateway.files.get(t2)!)).toBe(toHex(toPhone));
    const info = pair.transfers('browser').get(t1)!;
    expect(info.sha256).toBe(toHex(await sha256(toBrowser)));
    expect(info.name).toBe('Statement Nov 2026.pdf');

    // The same file again is refused as a duplicate.
    const t3 = await pair.gateway.sendFile(memorySource(toBrowser), 'again.pdf');
    await pair.waitFor('gateway', (e) => e.type === 'transfer' && e.transfer.tid === t3 && e.transfer.state === 'rejected');
    expect(pair.transfers('gateway').get(t3)?.reason).toBe('duplicate');
    pair.gateway.end();
  }, 30000);

  it('refuses a file whose content does not match its type', async () => {
    const pair = connectPair({});
    await Promise.all([pair.waitFor('gateway', ready), pair.waitFor('browser', ready)]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    await expect(pair.gateway.sendFile(memorySource(png), 'fake.pdf')).rejects.toThrow('type');
    pair.gateway.end();
  });

  it('fails the transfer when the data changes after hashing', async () => {
    const pair = connectPair({});
    await Promise.all([pair.waitFor('gateway', ready), pair.waitFor('browser', ready)]);
    const data = fakePdf(200_000, 3);
    let reads = 0;
    const source = {
      size: data.length,
      read: async (o: number, l: number) => {
        reads++;
        const slice = data.slice(o, o + l);
        if (reads > 2 && o === 0) slice[100] ^= 0xff; // changed after the hash pass
        return slice;
      }
    };
    const tid = await pair.gateway.sendFile(source, 'x.pdf');
    const failed = await pair.waitFor('browser', (e) => e.type === 'transfer' && e.transfer.tid === tid && e.transfer.state === 'failed');
    expect(failed).toMatchObject({ transfer: { reason: 'integrity' } });
    await pair.waitFor('gateway', (e) => e.type === 'transfer' && e.transfer.tid === tid && e.transfer.state === 'failed');
    pair.gateway.end();
  });

  it('resume an interrupted file on the next connection', async () => {
    const stores = { gateway: new TransferStore(), browser: new TransferStore() };
    const sinks = memorySinks();
    const data = fakePdf(3 * 1024 * 1024, 4);
    let frames = 0;
    let first: ReturnType<typeof connectPair> | null = null;
    first = connectPair({
      stores,
      sinks: { gateway: memorySinks().factory, browser: sinks.factory },
      tap: (m) => {
        if (m.kind === 'binary' && ++frames === 20) queueMicrotask(() => first?.cut());
        return [m];
      }
    });
    await Promise.all([first.waitFor('gateway', ready), first.waitFor('browser', ready)]);
    const tid = await first.gateway.sendFile(memorySource(data), 'big.pdf');
    await new Promise((r) => setTimeout(r, 200));
    first.gateway.channelClosed();
    first.browser.channelClosed();
    const partial = stores.browser.incoming.get(tid)!;
    expect(partial.info.state).toBe('interrupted');
    expect(partial.info.bytes).toBeGreaterThan(0);
    expect(partial.info.bytes).toBeLessThan(data.length);
    const resumedFrom = partial.info.bytes;

    const second = connectPair({ stores, sinks: { gateway: memorySinks().factory, browser: sinks.factory } });
    await second.waitFor('browser', (e) => e.type === 'transfer' && e.transfer.tid === tid && e.transfer.state === 'done', 15000);
    expect(toHex(sinks.files.get(tid)!)).toBe(toHex(data));
    expect(resumedFrom % WAVE_LIMITS.chunkBytes).toBe(0);
    second.gateway.end();
  }, 30000);

  it('cancel stops both sides', async () => {
    const pair = connectPair({});
    await Promise.all([pair.waitFor('gateway', ready), pair.waitFor('browser', ready)]);
    const tid = await pair.browser.sendFile(memorySource(fakePdf(8 * 1024 * 1024, 5)), 'large.pdf');
    await pair.waitFor('gateway', (e) => e.type === 'transfer' && e.transfer.tid === tid && e.transfer.bytes > 0);
    pair.gateway.cancel(tid);
    await pair.waitFor('browser', (e) => e.type === 'transfer' && e.transfer.tid === tid && e.transfer.state === 'cancelled');
    pair.gateway.end();
  }, 20000);

  it('ignore a late accept for a cancelled file and send the next one', async () => {
    let holding = false;
    const held: Array<{ kind: 'text' | 'binary'; data: string | Uint8Array }> = [];
    const pair = connectPair({
      options: { maxParallelSends: 1 },
      tap: (m) => {
        if (m.from === 'gateway' && holding) {
          held.push({ kind: m.kind, data: m.data });
          return [];
        }
        return [m];
      }
    });
    await Promise.all([pair.waitFor('gateway', ready), pair.waitFor('browser', ready)]);
    holding = true; // the gateway's answers wait, so the accept arrives after the cancel
    const big = await pair.browser.sendFile(memorySource(fakePdf(2 * 1024 * 1024, 6)), 'big.pdf');
    await pair.waitFor('gateway', (e) => e.type === 'transfer' && e.transfer.tid === big && e.transfer.state === 'receiving');
    const small = await pair.browser.sendFile(memorySource(utf8('a,b\n1,2\n')), 'small.csv');
    pair.browser.cancel(big);
    await pair.waitFor('gateway', (e) => e.type === 'transfer' && e.transfer.tid === big && e.transfer.state === 'cancelled');
    holding = false;
    for (const m of held) {
      if (m.kind === 'text') pair.browser.receiveText(m.data as string);
      else pair.browser.receiveBinary(m.data as Uint8Array);
    }
    const done = (e: WaveEvent) => e.type === 'transfer' && e.transfer.tid === small && e.transfer.state === 'done';
    await Promise.all([pair.waitFor('browser', done), pair.waitFor('gateway', done)]);
    expect(pair.events.browser.some(closed)).toBe(false);
    expect(pair.events.gateway.some(closed)).toBe(false);
    pair.gateway.end();
  });

  it('never offers a file cancelled while it was being hashed', async () => {
    const pair = connectPair({});
    await Promise.all([pair.waitFor('gateway', ready), pair.waitFor('browser', ready)]);
    const data = fakePdf(3 * 1024 * 1024, 7);
    const slow = {
      size: data.length,
      read: async (o: number, l: number) => {
        await new Promise((r) => setTimeout(r, 15));
        return data.slice(o, o + l);
      }
    };
    const hashing = pair.waitFor('browser', (e) => e.type === 'transfer' && e.transfer.state === 'hashing');
    const sending = pair.browser.sendFile(slow, 'slow.pdf');
    const e = await hashing;
    if (e.type !== 'transfer') throw new Error('expected a transfer event');
    pair.browser.cancel(e.transfer.tid);
    const tid = await sending;
    expect(pair.transfers('browser').get(tid)?.state).toBe('cancelled');
    await new Promise((r) => setTimeout(r, 50));
    expect(pair.transfers('gateway').has(tid)).toBe(false);
    pair.gateway.end();
  });

  it('time out when the other side goes silent', async () => {
    const pair = connectPair({ options: { pingIntervalMs: 30, timeoutMs: 150 } });
    await Promise.all([pair.waitFor('gateway', ready), pair.waitFor('browser', ready)]);
    pair.cut();
    const g = await pair.waitFor('gateway', closed, 3000);
    expect(g).toMatchObject({ reason: 'timeout', security: false });
  });
});
