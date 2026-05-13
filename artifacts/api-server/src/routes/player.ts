import { Router, type IRouter } from "express";
import { aesEncrypt, encodeVarint, encodeString, decodeProto, toTimestamp } from "../lib/ff-proto";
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

function buildPlayerRequest(uid: number): Buffer {
  const field1Tag = Buffer.from([0x08]);
  const field1Val = encodeVarint(uid);
  const field2Tag = Buffer.from([0x12]);
  const field2Val = encodeString("7");
  return Buffer.concat([field1Tag, field1Val, field2Tag, field2Val]);
}

function parsePlayerInfo(d: Record<number, unknown>) {
  const basicInfo  = (d[1]  ?? {}) as Record<number, unknown>;
  const socialInfo = (d[3]  ?? {}) as Record<number, unknown>;
  const petInfo    = (d[8]  ?? {}) as Record<number, unknown>;
  const clanInfo   = (d[11] ?? {}) as Record<number, unknown>;
  const creditInfo = (d[14] ?? {}) as Record<number, unknown>;

  return {
    basicInfo: {
      accountId:    basicInfo[1]  ?? null,
      nickname:     basicInfo[2]  ?? null,
      region:       basicInfo[3]  ?? null,
      level:        basicInfo[4]  ?? null,
      exp:          basicInfo[5]  ?? null,
      liked:        basicInfo[6]  ?? null,
      headpic:      basicInfo[7]  ?? null,
      maxRank:      basicInfo[8]  ?? null,
      csMaxRank:    basicInfo[9]  ?? null,
      season:       basicInfo[10] ?? null,
      accountType:  basicInfo[13] ?? null,
      createAt:     toTimestamp(basicInfo[14]),
      lastLogin:    toTimestamp(basicInfo[16]),
      badgeCount:   basicInfo[28] ?? null,
      showRank:     basicInfo[29] ?? null,
    },
    socialInfo: {
      signature:         socialInfo[3]  ?? null,
      language:          socialInfo[9]  ?? null,
      modePreference:    socialInfo[10] ?? null,
    },
    petInfo: {
      petId:   petInfo[1] ?? null,
      petName: petInfo[2] ?? null,
      petLevel:petInfo[3] ?? null,
      petExp:  petInfo[4] ?? null,
      petStar: petInfo[7] ?? null,
    },
    clanInfo: {
      clanId:    clanInfo[1] ?? null,
      clanName:  clanInfo[2] ?? null,
      clanLevel: clanInfo[3] ?? null,
      memberRole:clanInfo[5] ?? null,
    },
    creditInfo: {
      creditScore:   creditInfo[1] ?? null,
      periodicSummary: creditInfo[5] ?? null,
    },
  };
}

router.get("/player", async (req, res) => {
  const uid = req.query["uid"] as string | undefined;
  const region = ((req.query["region"] as string) || "BD").toUpperCase();

  if (!uid) { res.status(400).json({ error: "uid is required" }); return; }

  const ep = REGION_URLS[region] ?? REGION_URLS["BD"]!;
  const token = await getToken(region);
  if (!token) { res.status(503).json({ error: "Could not get JWT token" }); return; }

  try {
    const reqBytes  = buildPlayerRequest(parseInt(uid, 10));
    const encrypted = aesEncrypt(reqBytes);

    const response = await fetch(`${ep.base}GetPlayerPersonalShow`, {
      method: "POST",
      headers: {
        "Authorization": token,
        "X-Unity-Version": "2018.4.11f1",
        "X-GA": "v1 1",
        "ReleaseVersion": "OB53",
        "Content-Type": "application/octet-stream",
        "User-Agent": "Dalvik/2.1.0 (Linux; U; Android 13; CPH2095 Build/RKQ1.211119.001)",
        "Host": ep.host,
        "Accept-Encoding": "gzip",
        "Connection": "Keep-Alive",
      },
      body: encrypted,
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) invalidateToken(region);
      res.status(502).json({ error: `FreeFire API returned HTTP ${response.status}` });
      return;
    }

    const raw  = Buffer.from(await response.arrayBuffer());
    const d    = decodeProto(raw);
    const info = parsePlayerInfo(d);

    res.json({
      status: "success",
      uid,
      requested_region: region,
      ...info,
      "Api Owner":  "@STAR_GMR",
      "TG Channel": "@STAR_METHODE",
    });
  } catch (err) {
    req.log.error({ err }, "Player info error");
    res.status(500).json({ error: "Internal server error", details: String(err) });
  }
});

export default router;
