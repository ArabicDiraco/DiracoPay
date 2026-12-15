import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { VERSION, decodeBits, encode, parseLoginLink } from '@authic/dotcode';
import { renderLoginDotCodeSvg } from './dotCodeSvg';

function makeValidLoginLink() {
  const id = randomUUID();
  const token = randomBytes(32).toString('base64url');
  const code = 'K7Q4M2';
  const hash = createHash('sha256').update(`${id}:${token}:${code}`).digest('base64url').slice(0, 16);
  return {
    id,
    token,
    code,
    link: `https://id.authic.org/${hash}/${id}/${token}/${code}`
  };
}

describe('AUTHENTIC Dot Code v3 SVG renderer', () => {
  it('encodes a valid AUTHENTIC login link into a Dot Code v3 SVG without leaking raw token text', () => {
    expect(VERSION).toBe(3);
    const sample = makeValidLoginLink();
    const parsed = parseLoginLink(sample.link);
    expect(parsed).toEqual({ id: sample.id, token: sample.token, code: sample.code });

    const encoded = encode(parsed!);
    expect(encoded.cells).toHaveLength(943);
    const decoded = decodeBits(Uint8Array.from(encoded.cells, (c) => (c.dark ? 1 : 0)));
    expect(decoded).toEqual(parsed);

    const svg = renderLoginDotCodeSvg(sample.link);
    expect(svg).not.toBeNull();
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('aria-label="AUTHENTIC Dot Code"');
    expect(svg).toContain('#1A34C8');
    expect(svg).toContain('#00C985');
    // Raw scan token or link must never appear as plaintext in the SVG markup.
    expect(svg).not.toContain(sample.token);
    expect(svg).not.toContain(sample.link);
  });

  it('returns null for missing or malformed login links', () => {
    expect(renderLoginDotCodeSvg(null)).toBeNull();
    expect(renderLoginDotCodeSvg('')).toBeNull();
    expect(renderLoginDotCodeSvg('https://example.com/not-a-login-link')).toBeNull();
  });
});
