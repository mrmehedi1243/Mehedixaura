import { Router, type IRouter } from "express";
import { aesEncrypt, encodeVarint, decodeProto, toTimestamp } from "../lib/ff-proto";
import { getToken, invalidateToken } from "../lib/ff-token";

const router: IRouter = Router();

const REGION_MAP: Record<string, { url: string; host: string }> = {
  IND: { url: "https://client.ind.freefiremobile.com/GetClanInfoByClanID", host: "client.ind.freefiremobile.com" },
  BD:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      host: "clientbp.ggpolarbear.com" },
  ME:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      host: "clientbp.ggpolarbear.com" },
  VN:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      host: "clientbp.ggpolarbear.com" },
  TH:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      host: "clientbp.ggpolarbear.com" },
  ID:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      host: "clientbp.ggpolarbear.com" },
  SG:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      host: "clientbp.ggpolarbear.com" },
  CIS: { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      host: "clientbp.ggpolarbear.com" },
  PK:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      host: "clientbp.ggpolarbear.com" },
  TW:  { url: "https://clientbp.ggpolarbear.com/GetClanInfoByClanID",      host: "clientbp.ggpolarbear.com" },
  BR:  { url: "https://client.us.freefiremobile.com/GetClanInfoByClanID",  host: "client.us.freefiremobile.com" },
  SAC: { url: "https://client.us.freefiremobile.com/GetClanInfoByClanID",  host: "client.us.freefiremobile.com" },
  US:  { url: "https://client.na.freefiremobile.com/GetClanInfoByClanID",  host: "client.na.freefiremobile.com" },
  NA:  { url: "https://client.na.freefiremobile.com/GetClanInfoByClanID",  host: "client.na.freefiremobile.com" },
};

router.get("/guild", async (req, res) => {
  const clanId = req.query["clan_id"] as string | undefined;
  const region = ((req.query["region"] as string) || "BD").toUpperCase();

  if (!clanId) { res.status(400).json({ error: "clan_id is required" }); return; }

  const regionInfo = REGION_MAP[region] ?? REGION_MAP["BD"]!;
  const token = await getToken(region);
  if (!token) { res.status(503).json({ error: "Could not get JWT token" }); return; }

  try {
    const proto = Buffer.concat([Buffer.from([0x08]), encodeVarint(parseInt(clanId, 10)), Buffer.from([0x10, 0x01])]);
    const encrypted = aesEncrypt(proto);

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
      if (response.status === 401 || response.status === 403) invalidateToken(region);
      res.status(502).json({ error: `FreeFire API returned HTTP ${response.status}` });
      return;
    }

    const raw = Buffer.from(await response.arrayBuffer());
    const d = decodeProto(raw);

    const guildDetails = d[47] as Record<number, unknown> | undefined;

    res.json({
      status: "success",
      clan_id:         d[1]  ?? clanId,
      clan_name:       d[2]  ?? null,
      created_at:      toTimestamp(d[3]),
      updated_at:      toTimestamp(d[40]),
      last_active:     toTimestamp(d[44]),
      level:           d[38] ?? null,
      region:          d[13] ?? region,
      welcome_message: d[12] ?? null,
      score:           d[22] ?? 0,
      xp:              d[39] ?? 0,
      members_online:  guildDetails?.[3] ?? 0,
      total_members:   guildDetails?.[4] ?? 0,
      requested_region: region,
      "Api Owner":   "@STAR_GMR",
      "TG Channel":  "@STAR_METHODE",
    });
  } catch (err) {
    req.log.error({ err }, "Guild info error");
    res.status(500).json({ error: "Internal server error", details: String(err) });
  }
});

export default router;
