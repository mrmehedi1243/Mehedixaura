import { Router, type IRouter } from "express";
import { aesEncrypt, encodeVarint, decodeProto, toTimestamp } from "../lib/ff-proto";
import { getToken, invalidateToken } from "../lib/ff-token";

const router: IRouter = Router();

const REGION_MAP: Record<string, { url: string; members: string; host: string }> = {
  IND: { url: "https://client.ind.freefiremobile.com/GetClanInfoByClanID", members: "https://client.ind.freefiremobile.com/GetClanMembers", host: "client.ind.freefiremobile.com" },
  BD:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      members: "https://clientbp.ggpolarbear.com/GetClanMembers",      host: "clientbp.ggpolarbear.com" },
  ME:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      members: "https://clientbp.ggpolarbear.com/GetClanMembers",      host: "clientbp.ggpolarbear.com" },
  VN:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      members: "https://clientbp.ggpolarbear.com/GetClanMembers",      host: "clientbp.ggpolarbear.com" },
  TH:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      members: "https://clientbp.ggpolarbear.com/GetClanMembers",      host: "clientbp.ggpolarbear.com" },
  ID:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      members: "https://clientbp.ggpolarbear.com/GetClanMembers",      host: "clientbp.ggpolarbear.com" },
  SG:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      members: "https://clientbp.ggpolarbear.com/GetClanMembers",      host: "clientbp.ggpolarbear.com" },
  CIS: { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      members: "https://clientbp.ggpolarbear.com/GetClanMembers",      host: "clientbp.ggpolarbear.com" },
  PK:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      members: "https://clientbp.ggpolarbear.com/GetClanMembers",      host: "clientbp.ggpolarbear.com" },
  TW:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      members: "https://clientbp.ggpolarbear.com/GetClanMembers",      host: "clientbp.ggpolarbear.com" },
  BR:  { url: "https://client.us.freefiremobile.com/GetClanInfoByClanID",  members: "https://client.us.freefiremobile.com/GetClanMembers",  host: "client.us.freefiremobile.com" },
  SAC: { url: "https://client.us.freefiremobile.com/GetClanInfoByClanID",  members: "https://client.us.freefiremobile.com/GetClanMembers",  host: "client.us.freefiremobile.com" },
  US:  { url: "https://client.na.freefiremobile.com/GetClanInfoByClanID",  members: "https://client.na.freefiremobile.com/GetClanMembers",  host: "client.na.freefiremobile.com" },
  NA:  { url: "https://client.na.freefiremobile.com/GetClanInfoByClanID",  members: "https://client.na.freefiremobile.com/GetClanMembers",  host: "client.na.freefiremobile.com" },
};

async function fetchGuildInfo(clanId: number, region: string, token: string) {
  const ep = REGION_MAP[region] ?? REGION_MAP["BD"]!;
  const proto = Buffer.concat([Buffer.from([0x08]), encodeVarint(clanId), Buffer.from([0x10, 0x01])]);
  const r = await fetch(ep.url, {
    method: "POST",
    headers: {
      "Authorization": token, "X-Unity-Version": "2018.4.11f1", "X-GA": "v1 1",
      "ReleaseVersion": "OB53", "Content-Type": "application/octet-stream",
      "User-Agent": "Dalvik/2.1.0 (Linux; Android 11)", "Host": ep.host,
      "Connection": "Keep-Alive", "Accept-Encoding": "identity",
    },
    body: aesEncrypt(proto),
    signal: AbortSignal.timeout(20000),
  });
  return r;
}

async function fetchClanMembers(clanId: number, region: string, token: string) {
  const ep = REGION_MAP[region] ?? REGION_MAP["BD"]!;
  const proto = Buffer.concat([Buffer.from([0x08]), encodeVarint(clanId)]);
  const r = await fetch(ep.members, {
    method: "POST",
    headers: {
      "Authorization": token, "X-Unity-Version": "2022.3.47f1", "X-GA": "v1 1",
      "ReleaseVersion": "OB53", "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "UnityPlayer/2022.3.47f1 (UnityWebRequest)", "Host": ep.host,
      "Accept-Encoding": "identity", "Connection": "Keep-Alive",
    },
    body: aesEncrypt(proto),
    signal: AbortSignal.timeout(15000),
  });
  return r;
}

function extractLeaderFromMembers(decoded: Record<number, unknown>): { uid: string; name: string } | null {
  const entries = decoded[1];
  const list = Array.isArray(entries) ? entries : entries !== undefined ? [entries] : [];
  for (const entry of list) {
    if (typeof entry !== "object" || entry === null || Buffer.isBuffer(entry)) continue;
    const e = entry as Record<number, unknown>;
    const role = Number(e[2] ?? 0);
    if (role === 3 || role === 4) {
      const info = (e[1] ?? {}) as Record<number, unknown>;
      return { uid: String(info[1] ?? ""), name: String(info[2] ?? "Unknown") };
    }
  }
  return null;
}

router.get("/guild", async (req, res) => {
  const clanId = req.query["clan_id"] as string | undefined;
  const region = ((req.query["region"] as string) || "BD").toUpperCase();

  if (!clanId) { res.status(400).json({ error: "clan_id is required" }); return; }

  const token = await getToken(region);
  if (!token) { res.status(503).json({ error: "Could not get JWT token" }); return; }

  try {
    const clanIdNum = parseInt(clanId, 10);

    // Fetch both in parallel
    const [infoResp, membersResp] = await Promise.all([
      fetchGuildInfo(clanIdNum, region, token),
      fetchClanMembers(clanIdNum, region, token),
    ]);

    if (!infoResp.ok) {
      if (infoResp.status === 401 || infoResp.status === 403) invalidateToken(region);
      res.status(502).json({ error: `FreeFire API returned HTTP ${infoResp.status}` });
      return;
    }

    const rawInfo    = Buffer.from(await infoResp.arrayBuffer());
    const d          = decodeProto(rawInfo);
    const guildExtra = d[47] as Record<number, unknown> | undefined;

    // Parse members for leader
    let leader: { uid: string; name: string } | null = null;
    let totalMembersFromList = 0;
    let officers: { uid: string; name: string; glory: unknown }[] = [];
    let membersList: { uid: string; name: string; glory: unknown }[] = [];

    if (membersResp.ok) {
      const rawMembers = Buffer.from(await membersResp.arrayBuffer());
      if (rawMembers.length > 0) {
        const md = decodeProto(rawMembers);
        const entries = md[1];
        const list = Array.isArray(entries) ? entries : entries !== undefined ? [entries] : [];
        totalMembersFromList = list.length;

        for (const entry of list) {
          if (typeof entry !== "object" || entry === null || Buffer.isBuffer(entry)) continue;
          const e = entry as Record<number, unknown>;
          const role = Number(e[2] ?? 0);
          const info = (e[1] ?? {}) as Record<number, unknown>;
          const member = {
            uid:   String(info[1] ?? ""),
            name:  String(info[2] ?? "Unknown"),
            glory: e[3] ?? 0,
          };
          if (role === 3)      leader = member;
          else if (role === 4 && !leader) leader = member;
          else if (role === 2) officers.push(member);
          else                 membersList.push(member);
        }

        leader ??= extractLeaderFromMembers(md);
      }
    }

    const totalMembers = totalMembersFromList || Number(guildExtra?.[4] ?? 0);

    res.json({
      status:          "success",
      clan_id:         d[1]  ?? clanId,
      clan_name:       d[2]  ?? null,
      region:          d[13] ?? region,
      level:           d[38] ?? d[8] ?? null,
      xp:              d[39] ?? 0,
      score:           d[22] ?? 0,
      welcome_message: d[12] ?? null,
      created_at:      toTimestamp(d[3]),
      last_active:     toTimestamp(d[44]),
      total_members:   totalMembers,
      members_online:  guildExtra?.[3] ?? 0,
      leader,
      officers,
      members:         membersList,
      "Api Owner":     "@STAR_GMR",
      "TG Channel":    "@STAR_METHODE",
    });
  } catch (err) {
    req.log.error({ err }, "Guild info error");
    res.status(500).json({ error: "Internal server error", details: String(err) });
  }
});

export default router;
