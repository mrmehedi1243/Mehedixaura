const JWT_API = "https://jwt-api-mehedi-4y6e.vercel.app/token";

const ACCOUNTS: Record<string, string> = {
  IND: "uid=4716584496&password=MEHEDI_X_AURARUJGSWGNQ",
  BD:  "uid=4716584496&password=MEHEDI_X_AURARUJGSWGNQ",
  BR:  "uid=4627778236&password=SEXTY_MODS_IND_O8ALMMBEF",
  US:  "uid=4716584496&password=MEHEDI_X_AURARUJGSWGNQ",
  NA:  "uid=4716584496&password=MEHEDI_X_AURARUJGSWGNQ",
  SAC: "uid=4716584496&password=MEHEDI_X_AURARUJGSWGNQ",
};

interface TokenEntry {
  token: string;
  fetchedAt: number;
}

const tokenCache: Record<string, TokenEntry> = {};
const TOKEN_TTL_MS = 6 * 60 * 60 * 1000;

export async function getToken(region: string): Promise<string | null> {
  const r = region.toUpperCase();
  const cached = tokenCache[r];
  if (cached && Date.now() - cached.fetchedAt < TOKEN_TTL_MS) {
    return cached.token;
  }

  const account = ACCOUNTS[r] ?? ACCOUNTS["BD"]!;
  const params = new URLSearchParams(account);
  const uid = params.get("uid");
  const password = params.get("password");

  try {
    const res = await fetch(`${JWT_API}?uid=${uid}&password=${password}`, {
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    const data = await res.json() as Record<string, unknown>;
    const tok = (data["token"] ?? data["jwt_token"]) as string | undefined;
    if (!tok) return null;
    tokenCache[r] = { token: `Bearer ${tok}`, fetchedAt: Date.now() };
    return tokenCache[r]!.token;
  } catch {
    return null;
  }
}

export function invalidateToken(region: string): void {
  delete tokenCache[region.toUpperCase()];
}
