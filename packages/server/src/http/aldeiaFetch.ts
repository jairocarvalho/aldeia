const DEFAULT_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
};

export class AldeiaFetchError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "AldeiaFetchError";
  }
}

/** @deprecated use AldeiaFetchError */
export const BazaarFetchError = AldeiaFetchError;

function cookieHeader(): string | undefined {
  const raw = process.env.BAZAAR_COOKIE?.trim();
  return raw || undefined;
}

export async function fetchAldeiaPage(url: string | URL): Promise<string> {
  const target = typeof url === "string" ? url : url.toString();
  const headers = { ...DEFAULT_HEADERS };
  const cookie = cookieHeader();
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(target, { headers });
  if (!res.ok) {
    throw new AldeiaFetchError(
      `HTTP ${res.status} ao buscar ${new URL(target).pathname}`,
      res.status,
    );
  }
  const text = await res.text();
  if (
    text.includes("cf-challenge") ||
    text.includes("Just a moment") ||
    text.includes("challenge-platform")
  ) {
    throw new AldeiaFetchError(
      "Possível desafio Cloudflare — configure BAZAAR_COOKIE no .env",
      403,
    );
  }
  return text;
}