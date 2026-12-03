import { openDatabase } from "./db/index.js";
import { fetchAllListingsForType } from "./bazaar/fetch.js";
import {
  applyRules,
  maxTotalPriceForType,
  requiredBazaarTypes,
} from "./rules/engine.js";
import { listRules } from "./db/index.js";
import type { BazaarType } from "./bazaar/types.js";

openDatabase();

const rules = listRules();
const types = requiredBazaarTypes(rules);

if (types.length === 0) {
  console.log("Nenhuma regra ativa.");
  process.exit(0);
}

const all = [];
for (const type of types) {
  const maxTotal = maxTotalPriceForType(rules, type);
  const listings = await fetchAllListingsForType(
    type as BazaarType,
    maxTotal,
  );
  all.push(...listings);
}

const matches = applyRules(rules, all);
console.log(JSON.stringify({ count: matches.length, matches }, null, 2));