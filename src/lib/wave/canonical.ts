/**
 * Canonical JSON for DWP/1 (see docs/wireless-gateway/NETWORK-PROTOCOL.md, "Canonical JSON").
 *
 * - Object keys are sorted and limited to [A-Za-z0-9_.-] (1–64 characters), so every implementation sorts
 *   them the same way.
 * - Numbers are integers in the safe range (±(2^53 − 1)); fractions are refused.
 * - Strings are escaped exactly like JSON.stringify: \" \\ \b \f \n \r \t, other control characters as
 *   \u00xx (lower-case hex), everything else as UTF-8. Lone surrogates are refused.
 * - No whitespace.
 *
 * A receiver re-encodes what it parsed and refuses the message unless the bytes are identical, so one
 * message has exactly one valid encoding.
 */

export type WaveJson = null | boolean | number | string | WaveJson[] | { [key: string]: WaveJson | undefined };

export class CanonicalError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = 'CanonicalError';
  }
}

const KEY_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const MAX_DEPTH = 16;

export function canonicalize(value: WaveJson, depth = 0): string {
  if (depth > MAX_DEPTH) throw new CanonicalError('too_deep');
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isSafeInteger(value)) throw new CanonicalError('bad_number');
      return value === 0 ? '0' : String(value);
    case 'string':
      if (LONE_SURROGATE.test(value)) throw new CanonicalError('bad_string');
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) {
        return '[' + value.map((item) => canonicalize(item, depth + 1)).join(',') + ']';
      }
      const keys = Object.keys(value)
        .filter((k) => value[k] !== undefined)
        .sort();
      const parts: string[] = [];
      for (const key of keys) {
        if (!KEY_PATTERN.test(key)) throw new CanonicalError('bad_key');
        parts.push(JSON.stringify(key) + ':' + canonicalize(value[key] as WaveJson, depth + 1));
      }
      return '{' + parts.join(',') + '}';
    }
    default:
      throw new CanonicalError('bad_type');
  }
}

/** Parses canonical JSON; throws unless `text` is exactly the canonical encoding of the result. */
export function parseCanonical(text: string): WaveJson {
  let parsed: WaveJson;
  try {
    parsed = JSON.parse(text) as WaveJson;
  } catch {
    throw new CanonicalError('bad_json');
  }
  if (canonicalize(parsed) !== text) throw new CanonicalError('not_canonical');
  return parsed;
}

export function isObject(value: WaveJson | undefined): value is { [key: string]: WaveJson | undefined } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
