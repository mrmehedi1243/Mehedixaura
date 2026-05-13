import { Router, type IRouter } from "express";
import { createCipheriv } from "crypto";

const router: IRouter = Router();

const AES_KEY = Buffer.from([89, 103, 38, 116, 99, 37, 68, 69, 117, 104, 54, 37, 90, 99, 94, 56]);
const AES_IV = Buffer.from([54, 111, 121, 90, 68, 114, 50, 50, 69, 51, 121, 99, 104, 106, 77, 37]);

const REGION_MAP: Record<string, { url: string; host: string }> = {
  IND: { url: "https://client.ind.freefiremobile.com/GetClanInfoByClanID", host: "client.ind.freefiremobile.com" },
  BD:  { url: "https://clientbp.ggblueshark.com/GetClanInfoByClanID", host: "clientbp.ggblueshark.com" },
  BR:  { url: "https://client.us.freefiremobile.com/GetClanInfoByClanID", host: "client.us.freefiremobile.com" },
  SAC: { url: "https://client.us.freefiremobile.com/GetClanInfoByClanID", host: "client.us.freefiremobile.com" },
  US:  { url: "https://client.us.freefiremobile.com/GetClanInfoByClanID", host: "client.us.freefiremobile.com" },
  NA:  { url: "https://client.us.freefiremobile.com/GetClanInfoByClanID", host: "client.us.freefiremobile.com" },
};

const ACCOUNTS: Record<string, string> = {
  IND: "uid=4716584496&password=MEHEDI_X_AURARUJGSWGNQ",
  BD:  "uid=4716584496&password=MEHEDI_X_AURARUJGSWGNQ",
  BR:  "uid=4627778236&password=SEXTY_MODS_IND_O8ALMMBEF",
  US:  "uid=3333333333&password=xxx",
};

const jwtTokens: Record<string, string> = {};

function encodeVarint(value: number): Buffer {
  const bytes: number[] = [];
  let v = value >>> 0;
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v = v >>> 7;
  }
  bytes.push(v & 0x7f);
  return Buffer.from(bytes);
}

function encodeMyData(field1: number, field2: number): Buffer {
  const tag1 = Buffer.from([0x08]);
  const val1 = encodeVarint(field1);
  const tag2 = Buffer.from([0x10]);
  const val2 = encodeVarint(field2);
  return Buffer.concat([tag1, val1, tag2, val2]);
}

function pkcs7Pad(buf: Buffer, blockSize: number): Buffer {
  const padLen = blockSize - (buf.length % blockSize);
  const padded = Buffer.alloc(buf.length + padLen);
  buf.copy(padded);
  padded.fill(padLen, buf.length);
  return padded;
}

function aesEncrypt(data: Buffer): Buffer {
  const padded = pkcs7Pad(data, 16);
  const cipher = createCipheriv("aes-128-cbc", AES_KEY, AES_IV);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(padded), cipher.final()]);
}

function decodeVarint(buf: Buffer, offset: number): { value: number; offset: number } {
  let result = 0;
  let shift = 0;
  while (offset < buf.length) {
    const byte = buf[offset++]!;
    result |= (byte & 0x7f) << shift;
    if (!(byte & 0x80)) break;
    shift += 7;
  }
  return { value: result >>> 0, offset };
}

function decodeProtoResponse(buf: Buffer): Record<string, unknown> {
  const fields: Record<number, unknown> = {};
  let pos = 0;

  while (pos < buf.length) {
    const tagResult = decodeVarint(buf, pos);
    pos = tagResult.offset;
    const tag = tagResult.value;
    const fieldNumber = tag >>> 3;
    const wireType = tag & 0x07;

    if (wireType === 0) {
      const vr = decodeVarint(buf, pos);
      pos = vr.offset;
      fields[fieldNumber] = vr.value;
    } else if (wireType === 2) {
      const lenResult = decodeVarint(buf, pos);
      pos = lenResult.offset;
      const len = lenResult.value;
      const data = buf.slice(pos, pos + len);
      pos += len;
      if (fieldNumber === 47) {
        fields[fieldNumber] = decodeGuildInfo(data);
      } else {
        try {
          fields[fieldNumber] = data.toString("utf8");
        } catch {
          fields[fieldNumber] = data.toString("hex");
        }
      }
    } else if (wireType === 5) {
      pos += 4;
    } else if (wireType === 1) {
      pos += 8;
    } else {
      break;
    }
  }

  return fields;
}

function decodeGuildInfo(buf: Buffer): Record<string, unknown> {
  const fields: Record<number, unknown> = {};
  let pos = 0;

  while (pos < buf.length) {
    const tagResult = decodeVarint(buf, pos);
    pos = tagResult.offset;
    const tag = tagResult.value;
    const fieldNumber = tag >>> 3;
    const wireType = tag & 0x07;

    if (wireType === 0) {
      const vr = decodeVarint(buf, pos);
      pos = vr.offset;
      fields[fieldNumber] = vr.value;
    } else if (wireType === 2) {
      const lenResult = decodeVarint(buf, pos);
      pos = lenResult.offset;
      const len = lenResult.value;
      const data = buf.slice(pos, pos + len);
      pos += len;
      fields[fieldNumber] = data.toString("utf8");
    } else if (wireType === 5) {
      pos += 4;
    } else if (wireType === 1) {
      pos += 8;
    } else {
      break;
    }
  }

  return {
    region: fields[1] ?? null,
    clan_id: fields[2] ?? null,
    members_online: fields[3] ?? 0,
    total_members: fields[4] ?? 0,
    regional: fields[5] ?? null,
    reward_time: fields[6] ?? null,
    expire_time: fields[7] ?? null,
  };
}

function toTimestamp(val: unknown): string | null {
  if (!val || val === 0) return null;
  try {
    return new Date(Number(val) * 1000).toISOString().replace("T", " ").split(".")[0] ?? null;
  } catch {
    return null;
  }
}

async function fetchJwt(region: string): Promise<string | null> {
  const account = ACCOUNTS[region] ?? ACCOUNTS["IND"]!;
  const params = new URLSearchParams(account);
  const uid = params.get("uid");
  const password = params.get("password");

  try {
    const res = await fetch(
      `https://jwt-api-mehedi-4y6e.vercel.app/token?uid=${uid}&password=${password}`,
      { signal: AbortSignal.timeout(20000) }
    );
    if (!res.ok) return null;
    const data = await res.json() as Record<string, unknown>;
    const token = (data["token"] ?? data["jwt_token"] ?? data["access_token"]) as string | undefined;
    return token ? `Bearer ${token}` : null;
  } catch {
    return null;
  }
}

async function ensureToken(region: string): Promise<string | null> {
  if (jwtTokens[region]) return jwtTokens[region]!;
  const token = await fetchJwt(region);
  if (token) jwtTokens[region] = token;
  return token ?? null;
}

router.get("/guild", async (req, res) => {
  const clanId = req.query["clan_id"] as string | undefined;
  const region = ((req.query["region"] as string) || "IND").toUpperCase();

  if (!clanId) {
    res.status(400).json({ error: "clan_id is required" });
    return;
  }

  const token = await ensureToken(region);
  if (!token) {
    delete jwtTokens[region];
    res.status(503).json({ error: "JWT token unavailable", hint: "Try again in a moment" });
    return;
  }

  const regionInfo = REGION_MAP[region] ?? REGION_MAP["IND"]!;

  try {
    const protoData = encodeMyData(parseInt(clanId, 10), 1);
    const encrypted = aesEncrypt(protoData);

    const response = await fetch(regionInfo.url, {
      method: "POST",
      headers: {
        "Authorization": token,
        "X-Unity-Version": "2018.4.11f1",
        "X-GA": "v1 1",
        "ReleaseVersion": "OB53",
        "Content-Type": "application/octet-stream",
        "User-Agent": "Dalvik/2.1.0 (Linux; Android 11)",
        "Host": regionInfo.host,
        "Connection": "Keep-Alive",
        "Accept-Encoding": "gzip",
      },
      body: encrypted,
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        delete jwtTokens[region];
      }
      res.status(502).json({ error: `FreeFire API returned HTTP ${response.status}` });
      return;
    }

    const raw = Buffer.from(await response.arrayBuffer());
    const decoded = decodeProtoResponse(raw);

    const guildInfo = decoded[47] as Record<string, unknown> | undefined;

    res.json({
      status: "success",
      clan_id: decoded[1] ?? clanId,
      clan_name: decoded[2] ?? null,
      created_at: toTimestamp(decoded[3]),
      updated_at: toTimestamp(decoded[40]),
      last_active: toTimestamp(decoded[44]),
      level: decoded[38] ?? null,
      region: decoded[13] ?? region,
      welcome_message: decoded[12] ?? null,
      score: decoded[22] ?? 0,
      xp: decoded[39] ?? 0,
      guild_details: guildInfo ?? null,
      requested_region: region,
      "Api Owner": "@STAR_GMR",
      "TG Channel": "@STAR_METHODE",
    });
  } catch (err) {
    req.log.error({ err }, "Guild info error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
