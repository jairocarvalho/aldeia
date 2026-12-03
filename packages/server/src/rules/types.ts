import { z } from "zod";
import { BAZAAR_TYPES } from "../bazaar/types.js";

export const UnitKindSchema = z.enum([
  "per_total",
  "per_item",
  "per_1k",
  "per_100_bolts",
  "per_unit",
]);

export const RuleInputSchema = z
  .object({
    name: z.string().min(1).max(120),
    enabled: z.boolean().default(true),
    bazaarType: z.enum(BAZAAR_TYPES),
    matchPattern: z.string().min(1),
    useRegex: z.boolean().default(false),
    maxTotalPrice: z.number().positive().optional().nullable(),
    maxUnitPrice: z.number().positive().optional().nullable(),
    unit: UnitKindSchema.default("per_total"),
  })
  .refine(
    (r) =>
      (r.maxTotalPrice != null && r.maxTotalPrice > 0) ||
      (r.maxUnitPrice != null && r.maxUnitPrice > 0),
    { message: "Informe maxTotalPrice ou maxUnitPrice" },
  );

export type RuleInput = z.infer<typeof RuleInputSchema>;

export interface RuleRow extends RuleInput {
  id: number;
  createdAt: string;
  updatedAt: string;
}

export interface MatchResult {
  ruleId: number;
  ruleName: string;
  listingId: number;
  name: string;
  seller: string;
  totalPrice: number;
  perUnitText: string | null;
  comparedPrice: number;
  limitPrice: number;
  limitLabel: string;
  endsIn: string;
  url: string;
  imageUrl: string | null;
}