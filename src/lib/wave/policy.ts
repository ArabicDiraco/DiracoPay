/**
 * Which files DWP/1 transfers. Both ends apply the same rules: a sender refuses to offer anything else
 * and a receiver refuses offers and contents that break them.
 */
import { WAVE_LIMITS } from './protocol';

export interface FileKind {
  ext: string[];
  mime: string;
  label: string;
  /** Checks the first bytes of the file (up to 4 KiB). */
  sniff: (head: Uint8Array) => boolean;
}

const startsWith = (head: Uint8Array, bytes: number[], offset = 0) =>
  head.length >= offset + bytes.length && bytes.every((b, i) => head[offset + i] === b);

const HEIF_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'];

export const FILE_KINDS: FileKind[] = [
  { ext: ['pdf'], mime: 'application/pdf', label: 'PDF', sniff: (h) => startsWith(h, [0x25, 0x50, 0x44, 0x46, 0x2d]) },
  {
    ext: ['png'],
    mime: 'image/png',
    label: 'PNG image',
    sniff: (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  },
  { ext: ['jpg', 'jpeg'], mime: 'image/jpeg', label: 'JPEG image', sniff: (h) => startsWith(h, [0xff, 0xd8, 0xff]) },
  {
    ext: ['heic', 'heif'],
    mime: 'image/heic',
    label: 'HEIC image',
    sniff: (h) => {
      if (!startsWith(h, [0x66, 0x74, 0x79, 0x70], 4) || h.length < 12) return false;
      const brand = String.fromCharCode(h[8], h[9], h[10], h[11]);
      return HEIF_BRANDS.includes(brand);
    }
  },
  {
    ext: ['csv'],
    mime: 'text/csv',
    label: 'CSV',
    // Text without NUL bytes or other binary control characters (tab, CR, LF are fine).
    sniff: (h) => h.every((b) => b === 0x09 || b === 0x0a || b === 0x0d || b >= 0x20)
  }
];

export function kindForName(name: string): FileKind | null {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = name.slice(dot + 1).toLowerCase();
  return FILE_KINDS.find((k) => k.ext.includes(ext)) ?? null;
}

/**
 * Keeps only a safe base name: no folders, control characters or leading dots, at most 120 characters,
 * extension kept. Returns null when nothing usable is left.
 */
export function sanitizeFileName(raw: string): string | null {
  let name = raw.split(/[\\/]/).pop() ?? '';
  name = name
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  if (!name) return null;
  if (name.length > WAVE_LIMITS.maxNameLength) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.slice(dot) : '';
    name = name.slice(0, WAVE_LIMITS.maxNameLength - ext.length) + ext;
  }
  return name;
}

export type OfferProblem = 'name' | 'type' | 'too_large' | 'empty' | 'quota';

export interface OfferCheck {
  ok: boolean;
  problem?: OfferProblem;
  name?: string;
  kind?: FileKind;
}

export function checkOffer(input: { name: string; size: number; mime: string }, quotaLeft: number): OfferCheck {
  const name = sanitizeFileName(input.name);
  if (!name) return { ok: false, problem: 'name' };
  const kind = kindForName(name);
  if (!kind || kind.mime !== input.mime) return { ok: false, problem: 'type' };
  if (!Number.isSafeInteger(input.size) || input.size <= 0) return { ok: false, problem: 'empty' };
  if (input.size > WAVE_LIMITS.maxFileBytes) return { ok: false, problem: 'too_large' };
  if (input.size > quotaLeft) return { ok: false, problem: 'quota' };
  return { ok: true, name, kind };
}

export const OFFER_PROBLEM_TEXT: Record<OfferProblem | 'duplicate' | 'busy' | 'declined', string> = {
  name: 'The file name is not usable.',
  type: 'Only PDF, PNG, JPEG, HEIC and CSV files can be sent.',
  too_large: 'Files can be at most 100 MB.',
  empty: 'The file is empty.',
  quota: 'There is not enough space left for this file.',
  duplicate: 'This file was already received.',
  busy: 'Another file is being received. Try again in a moment.',
  declined: 'The other device declined the file.'
};
