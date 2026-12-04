import * as cheerio from "cheerio";

const LAST_LOGIN_RE =
  /Last\s+login[:\s]*(\d{1,2}\s+[A-Za-z]{3}\s+\d{4},\s*\d{1,2}:\d{2}:\d{2}\s*[AP]M)/i;

/** Converte "03 Dec 2026, 01:15:42 PM" (site Aldeia) para ISO UTC aproximado em local parse. */
export function parseAldeiaSiteDateTime(raw: string): string | null {
  const trimmed = raw.trim();
  const withComma = trimmed.replace(
    /^(\d{1,2}\s+\w+\s+\d{4}),\s*/i,
    "$1 ",
  );
  const ms = Date.parse(withComma);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function parseLastLoginFromProfileHtml(html: string): string | null {
  const $ = cheerio.load(html);
  const bodyText = $("body").text().replace(/\s+/g, " ");
  let m = bodyText.match(LAST_LOGIN_RE);
  if (m?.[1]) {
    return parseAldeiaSiteDateTime(m[1]);
  }

  const label = $("td, th").filter((_, el) =>
    /last\s+login/i.test($(el).text()),
  );
  if (label.length > 0) {
    const sibling = label.first().next().text().trim();
    if (sibling) {
      const iso = parseAldeiaSiteDateTime(sibling);
      if (iso) return iso;
    }
  }

  return null;
}

export function characterProfileUrl(name: string): string {
  return `https://aldeiaonline.com/characterprofile.php?name=${encodeURIComponent(name)}`;
}