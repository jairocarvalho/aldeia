import type { Listing } from "../bazaar/types.js";
import type { MatchResult, RuleRow } from "./types.js";

function matchesName(rule: RuleRow, name: string): boolean {
  if (rule.useRegex) {
    try {
      return new RegExp(rule.matchPattern, "i").test(name);
    } catch {
      return name.toLowerCase().includes(rule.matchPattern.toLowerCase());
    }
  }
  return name.toLowerCase().includes(rule.matchPattern.toLowerCase());
}

function unitMatches(ruleUnit: string, perUnitKind: string | null): boolean {
  if (!perUnitKind) return ruleUnit === "per_item" || ruleUnit === "per_unit";
  const k = perUnitKind.toLowerCase();
  switch (ruleUnit) {
    case "per_1k":
      return k.includes("1k");
    case "per_100_bolts":
      return k.includes("100 bolts") || k.includes("bolt");
    case "per_item":
      return (
        k.includes("rune") ||
        k.includes("vial") ||
        k === "1" ||
        /^1\s/.test(k)
      );
    case "per_unit":
      return true;
    default:
      return true;
  }
}

function compareListing(rule: RuleRow, listing: Listing): MatchResult | null {
  if (!matchesName(rule, listing.name)) return null;

  if (rule.maxTotalPrice != null && rule.maxTotalPrice > 0) {
    if (rule.unit === "per_total" || rule.maxUnitPrice == null) {
      if (listing.totalPrice <= rule.maxTotalPrice) {
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          listingId: listing.listingId,
          name: listing.name,
          seller: listing.seller,
          totalPrice: listing.totalPrice,
          perUnitText: listing.perUnitText,
          comparedPrice: listing.totalPrice,
          limitPrice: rule.maxTotalPrice,
          limitLabel: `máx. total R$ ${rule.maxTotalPrice.toFixed(2)}`,
          endsIn: listing.endsIn,
          url: listing.url,
          imageUrl: listing.imageUrl,
        };
      }
    }
  }

  if (rule.maxUnitPrice != null && rule.maxUnitPrice > 0) {
    if (listing.perUnitPrice == null) {
      return null;
    }
    if (!unitMatches(rule.unit, listing.perUnitKind)) {
      return null;
    }
    if (listing.perUnitPrice <= rule.maxUnitPrice) {
      return {
        ruleId: rule.id,
        ruleName: rule.name,
        listingId: listing.listingId,
        name: listing.name,
        seller: listing.seller,
        totalPrice: listing.totalPrice,
        perUnitText: listing.perUnitText,
        comparedPrice: listing.perUnitPrice,
        limitPrice: rule.maxUnitPrice,
        limitLabel: `máx. unit. R$ ${rule.maxUnitPrice.toFixed(2)} (${rule.unit})`,
        endsIn: listing.endsIn,
        url: listing.url,
        imageUrl: listing.imageUrl,
      };
    }
  }

  return null;
}

export function applyRules(
  rules: RuleRow[],
  listings: Listing[],
): MatchResult[] {
  const enabled = rules.filter((r) => r.enabled);
  const matches: MatchResult[] = [];
  const seen = new Set<string>();

  for (const rule of enabled) {
    for (const listing of listings) {
      const m = compareListing(rule, listing);
      if (!m) continue;
      const key = `${m.ruleId}:${m.listingId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push(m);
    }
  }

  matches.sort((a, b) => a.comparedPrice - b.comparedPrice);
  return matches;
}

export function maxTotalPriceForType(
  rules: RuleRow[],
  bazaarType: string,
): number | null {
  const relevant = rules.filter(
    (r) => r.enabled && r.bazaarType === bazaarType && r.maxTotalPrice != null,
  );
  if (relevant.length === 0) return null;
  return Math.max(...relevant.map((r) => r.maxTotalPrice!));
}

export function requiredBazaarTypes(rules: RuleRow[]): string[] {
  const types = new Set<string>();
  for (const r of rules.filter((x) => x.enabled)) {
    types.add(r.bazaarType);
  }
  return [...types];
}