import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BRAND, copyHints, limitOf } from "@/lib/draft-edit";
import type { DraftWords } from "@/lib/geekapi/runs/types";

interface GuardrailCase {
  id: string;
  field: keyof DraftWords;
  platform: string;
  text: string;
  repeatChar?: string;
  repeatCount?: number;
  expectedCodes: string[];
}

interface CopyGuardrailContract {
  version: number;
  schemaVersion: string;
  bannedDashCodePoints: number[];
  captionLimits: Record<string, number>;
  fieldLimits: Record<string, { characters: number; words?: number }>;
  operatorBrand: string;
  cases: GuardrailCase[];
}

const contractPath = join(process.cwd(), "contracts", "copy-guardrails", "v1.json");
const contract = JSON.parse(readFileSync(contractPath, "utf8")) as CopyGuardrailContract;

function classifyHint(hint: string): string {
  if (hint.includes("dash character")) return "DASH_CHARACTER";
  if (hint.includes("hyphen as a dash")) return "HYPHEN_AS_DASH";
  if (hint.includes("says SMB")) return "BANNED_REGEX";
  if (hint.includes("spells the company")) return "CANONICAL_SPELLING";
  if (hint.includes("does not name")) return "MISSING_BRAND_NAME";
  if (hint.includes("characters; at most")) return "PLATFORM_CHAR_LIMIT";
  if (hint.includes("words; at most")) return "FIELD_WORD_LIMIT";
  throw new Error(`Unrecognised copy hint: ${hint}`);
}

test("copy-guardrails v1 contract pins limits, operator brand, and every banned dash code point", () => {
  assert.equal(contract.version, 1);
  assert.equal(contract.schemaVersion, "copy-guardrail.v1");
  assert.equal(BRAND, contract.operatorBrand);

  for (const [platform, maxChars] of Object.entries(contract.captionLimits)) {
    assert.deepEqual(limitOf("bodyText", platform), { characters: maxChars }, platform);
  }

  for (const [field, expected] of Object.entries(contract.fieldLimits)) {
    assert.deepEqual(limitOf(field as keyof DraftWords, "facebook"), expected, field);
  }

  for (const codePoint of contract.bannedDashCodePoints) {
    const hints = copyHints("headline", `Test ${String.fromCharCode(codePoint)} case`, "facebook");
    assert.deepEqual(hints.map(classifyHint), ["DASH_CHARACTER"], `codePoint ${codePoint}`);
  }
});

test("copyHints matches every golden case in contracts/copy-guardrails/v1.json", () => {
  for (const entry of contract.cases) {
    const text = entry.repeatChar && entry.repeatCount ? entry.text + entry.repeatChar.repeat(entry.repeatCount) : entry.text;
    const actualCodes = [...new Set(copyHints(entry.field, text, entry.platform).map(classifyHint))].sort();
    const expectedCodes = [...entry.expectedCodes].sort();
    assert.deepEqual(actualCodes, expectedCodes, entry.id);
  }
});
