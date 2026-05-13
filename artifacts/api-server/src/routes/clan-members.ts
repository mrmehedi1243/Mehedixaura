import { Router, type IRouter } from "express";
import { aesEncrypt, encodeVarint, decodeProto } from "../lib/ff-proto";
import { getToken, invalidateToken } from "../lib/ff-token";

const router: IRouter = Router();

const REGION_URLS: Record<string, { base: string; host: string }> = {
  IND: { base: "https://client.ind.freefiremobile.com/",  host: "client.ind.freefiremobile.com" },
  BD:  { base: "https://clientbp.ggpolarbear.com/",       host: "clientbp.ggpolarbear.com" },
  ME:  { base: "https://clientbp.ggpolarbear.com/",       host: "clientbp.ggpolarbear.com" },
  VN:  { base: "https://clientbp.ggpolarbear.com/",       host: "clientbp.ggpolarbear.com" },
  TH:  { base: "https://clientbp.ggpolarbear.com/",       host: "clientbp.ggpolarbear.com" },
  ID:  { base: "https://clientbp.ggpolarbear.com/",       host: "clientbp.ggpolarbear.com" },
  SG:  { base: "https://clientbp.ggpolarbear.com/",       host: "clientbp.ggpolarbear.com" },
  CIS: { base: "https://clientbp.ggpolarbear.com/",       host: "clientbp.ggpolarbear.com" },
  PK:  { base: "https://clientbp.ggpolarbear.com/",       host: "clientbp.ggpolarbear.com" },
  TW:  { base: "https://clientbp.ggpolarbear.com/",       host: "clientbp.ggpolarbear.com" },
  BR:  { base: "https://client.us.freefiremobile.com/",   host: "client.us.freefiremobile.com" },
  SAC: { base: "https://client.us.freefiremobile.com/",   host: "client.us.freefiremobile.com" },
  US:  { base: "https://client.na.freefiremobile.com/",   host: "client.na.freefiremobile.com" },
  NA:  { base: "https://client.na.freefiremobile.com/",   host: "client.na.freefiremobile.com" },
};

function buildClanMembersRequest(clanId: number): Buffer {
  return Buffer.concat([Buffer.from([0x08]), encodeVarint(clanId)]);
}

function parseMemberEntry(entry: Record<number, unknown>) {
  const info = (entry[1] ?? {}) as Record<number, unknown>;
  return {
    uid:          String(info[1] ?? ""),
    name:         String(info[2] ?? ""),
    level:        info[3] ?? 0,
    total_glory:  entry[3] ?? 0,
    weekly_glory: entry[4] ?? 0,
    role:         entry[2] ?? 0,
  };
}

router.get("/clan-members", async (req, res) => {
  const clanId = req.query["clan_id"] as string | undefined;
  const region = ((req.query["region"] as string) || "BD").toUpperCase();

  if (!clanId) { res.status(400).json({ error: "clan_id is required" }); return; }

  const ep = REGION_URLS[region] ?? REGION_URLS["BD"]!;
  const token = await getToken(region);
  if (!token) { res.status(503).json({ error: "Could not get JWT token" }); return; }

  try {
    const reqBytes = buildClanMembersRequest(parseInt(clanId, 10));
    const encrypted = aesEncrypt(reqBytes);

    const response = await fetch(`${ep.base}GetClanMembers`, {
      method: "POST",
      headers: {
        "Authorization": token,
        "X-Unity-Version": "2022.3.47f1",
        "X-GA": "v1 1",
        "ReleaseVersion": "OB53",
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "UnityPlayer/2022.3.47f1 (UnityWebRequest)",
        "Host": ep.host,
        "Accept-Encoding": "gzip, deflate",
        "Connection": "Keep-Alive",
      },
      body: encrypted,
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) invalidateToken(region);
      const text = await response.text().catch(() => "");
      res.status(502).json({ error: `FreeFire API returned HTTP ${response.status}`, detail: text.slice(0, 200) });
      return;
    }

    const raw = Buffer.from(await response.arrayBuffer());
    const decoded = decodeProto(raw);

    const leader: unknown[] = [];
    const actingLeader: unknown[] = [];
    const officers: unknown[] = [];
    const members: unknown[] = [];

    const entries = decoded[1];
    const entryList = Array.isArray(entries) ? entries : entries !== undefined ? [entries] : [];

    for (const entry of entryList) {
      if (typeof entry !== "object" || entry === null || Buffer.isBuffer(entry)) continue;
      const e = entry as Record<number, unknown>;
      const roleCode = Number(e[2] ?? 0);
      const member = parseMemberEntry(e);

      if (roleCode === 3)      leader.push(member);
      else if (roleCode === 4) actingLeader.push(member);
      else if (roleCode === 2) officers.push(member);
      else                     members.push(member);
    }

    res.json({
      status: "success",
      clan_id: parseInt(clanId, 10),
      total_members: entryList.length,
      leader:        leader[0] ?? null,
      acting_leader: actingLeader[0] ?? null,
      officers,
      members,
      "Api Owner":  "@STAR_GMR",
      "TG Channel": "@STAR_METHODE",
    });
  } catch (err) {
    req.log.error({ err }, "Clan members error");
    res.status(500).json({ error: "Internal server error", details: String(err) });
  }
});

export default router;
