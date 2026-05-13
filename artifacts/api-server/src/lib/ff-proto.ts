import { createCipheriv } from "crypto";

export const AES_KEY = Buffer.from([89, 103, 38, 116, 99, 37, 68, 69, 117, 104, 54, 37, 90, 99, 94, 56]);
export const AES_IV  = Buffer.from([54, 111, 121, 90, 68, 114, 50, 50, 69, 51, 121, 99, 104, 106, 77, 37]);

export function encodeVarint(v: number): Buffer {
  const bytes: number[] = [];
  v = v >>> 0;
  while (v > 0x7f) { bytes.push((v & 0x7f) | 0x80); v >>>= 7; }
  bytes.push(v & 0x7f);
  return Buffer.from(bytes);
}

export function encodeString(s: string): Buffer {
  const encoded = Buffer.from(s, "utf8");
  return Buffer.concat([encodeVarint(encoded.length), encoded]);
}

function pkcs7Pad(buf: Buffer, bs: number): Buffer {
  const p = bs - (buf.length % bs);
  const out = Buffer.alloc(buf.length + p);
  buf.copy(out);
  out.fill(p, buf.length);
  return out;
}

export function aesEncrypt(data: Buffer): Buffer {
  const c = createCipheriv("aes-128-cbc", AES_KEY, AES_IV);
  c.setAutoPadding(false);
  return Buffer.concat([c.update(pkcs7Pad(data, 16)), c.final()]);
}

export type ProtoField = number | string | Buffer | Record<string, unknown>;

function isPrintableUtf8(buf: Buffer): boolean {
  try {
    const str = buf.toString("utf8");
    // Must re-encode to same bytes (no lossy conversion)
    if (!Buffer.from(str, "utf8").equals(buf)) return false;
    // Allow printable ASCII + common Unicode, reject control chars except \n\t
    return /^[\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]*$/.test(str) && str.trim().length > 0;
  } catch { return false; }
}

function tryDecodeProto(buf: Buffer): { ok: boolean; fields: Record<number, ProtoField | ProtoField[]> } {
  const fields: Record<number, ProtoField | ProtoField[]> = {};
  let pos = 0;

  function readVarint(): number {
    let r = 0, shift = 0;
    while (pos < buf.length) {
      const b = buf[pos++]!;
      r |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
    }
    return r >>> 0;
  }

  function pushField(n: number, v: ProtoField) {
    if (n in fields) {
      const existing = fields[n];
      if (Array.isArray(existing)) existing.push(v);
      else fields[n] = [existing, v];
    } else {
      fields[n] = v;
    }
  }

  while (pos < buf.length) {
    if (pos >= buf.length) break;
    const tag = readVarint();
    const fieldNum = tag >>> 3;
    const wireType = tag & 0x07;

    if (fieldNum === 0) return { ok: false, fields: {} };

    if (wireType === 0) {
      pushField(fieldNum, readVarint());
    } else if (wireType === 2) {
      const len = readVarint();
      // Validate length — if it exceeds remaining buffer, this isn't a valid proto
      if (len > buf.length - pos) return { ok: false, fields: {} };
      const data = buf.slice(pos, pos + len);
      pos += len;

      if (len === 0) {
        pushField(fieldNum, "");
      } else if (isPrintableUtf8(data)) {
        // Prefer treating as string for short printable data
        // Only try nested decode for longer non-ASCII data
        const asStr = data.toString("utf8");
        if (len <= 32 || /^[\x20-\x7e]+$/.test(asStr)) {
          pushField(fieldNum, asStr);
        } else {
          const nested = tryDecodeProto(data);
          if (nested.ok && Object.keys(nested.fields).length > 0) {
            pushField(fieldNum, nested.fields as unknown as Record<string, unknown>);
          } else {
            pushField(fieldNum, asStr);
          }
        }
      } else {
        const nested = tryDecodeProto(data);
        if (nested.ok && Object.keys(nested.fields).length > 0) {
          pushField(fieldNum, nested.fields as unknown as Record<string, unknown>);
        } else {
          pushField(fieldNum, data);
        }
      }
    } else if (wireType === 5) {
      pos += 4;
    } else if (wireType === 1) {
      pos += 8;
    } else {
      return { ok: false, fields: {} };
    }
  }

  return { ok: true, fields };
}

export function decodeProto(buf: Buffer): Record<number, ProtoField | ProtoField[]> {
  return tryDecodeProto(buf).fields;
}

export function toTimestamp(val: unknown): string | null {
  if (!val || val === 0) return null;
  try {
    return new Date(Number(val) * 1000).toISOString().replace("T", " ").split(".")[0] ?? null;
  } catch { return null; }
}
