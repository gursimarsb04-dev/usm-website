// PII redaction pass for anything the bot ingests into the Second Brain or posts to Slack.
export interface RedactionResult {
  text: string;
  count: number;
  kinds: Record<string, number>;
}

const EMAIL = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})\b/g;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
// 10-digit North American numbers in common formats, optional +1. Will not match an EIN (2-7 digits).
const PHONE = /(?<![\w-])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?![\w-])/g;
const STREET = new RegExp(
  String.raw`\b\d{1,6}\s+(?:[NSEW]\.?\s+)?(?:[A-Z][A-Za-z0-9'-]*\.?\s+){1,4}` +
    String.raw`(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Ct|Court|Way|Pl|Place|Cir|Circle|Pkwy|Parkway|Ter|Terrace|Hwy|Highway)\b\.?` +
    String.raw`(?:,?\s*(?:Apt|Apartment|Unit|Suite|Ste|#)\.?\s*[\w-]+)?`,
  "gi",
);
const MONEY = /\$\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?(?:k|K|m|M|thousand|million))?\b/g;
const DONOR_WORDS = /\b(donor|donors|donat\w*|gave|giving|gift\w*|pledg\w*|contribut\w*|major gift|sponsor\w* gift|tithe|dasvandh)\b/i;

function bump(kinds: Record<string, number>, k: string) {
  kinds[k] = (kinds[k] ?? 0) + 1;
}

export function redactPII(input: string): RedactionResult {
  const kinds: Record<string, number> = {};
  let text = input.replace(/\b(?:birthday|birth date|date of birth|dob|home address|payment details?|bank account|routing number|credit card|debit card|card number|cvv|iban)\b[^\n]*/gi, () => {
    bump(kinds, "private");
    return "[REDACTED-PRIVATE]";
  }).replace(/(?<!\w)(?:\d[ -]?){13,19}(?!\w)|\+\d(?:[ .()-]*\d){8,14}\b/g, () => {
    bump(kinds, "private");
    return "[REDACTED-PRIVATE]";
  });

  text = text.replace(EMAIL, () => {
    bump(kinds, "email");
    return "[REDACTED-EMAIL]";
  });
  text = text.replace(SSN, () => {
    bump(kinds, "ssn");
    return "[REDACTED-SSN]";
  });
  text = text.replace(PHONE, (m) => {
    if ((m.match(/\d/g) ?? []).length < 10) return m;
    bump(kinds, "phone");
    return "[REDACTED-PHONE]";
  });
  text = text.replace(STREET, () => {
    bump(kinds, "address");
    return "[REDACTED-ADDRESS]";
  });
  // Dollar amounts only when donor/gift language is in the same sentence (grant budgets and prices stay).
  text = text.replace(MONEY, (m, offset: number, whole: string) => {
    const before = whole.slice(Math.max(0, offset - 160), offset);
    const after = whole.slice(offset + m.length, offset + m.length + 160);
    const sentenceStart = Math.max(before.lastIndexOf(". "), before.lastIndexOf("\n"), before.lastIndexOf("! "), before.lastIndexOf("? "));
    const endMatch = after.search(/[.!?](\s|$)|\n/);
    const sentence = before.slice(sentenceStart + 1) + m + (endMatch >= 0 ? after.slice(0, endMatch) : after);
    if (!DONOR_WORDS.test(sentence)) return m;
    bump(kinds, "donor_amount");
    return "[REDACTED-AMOUNT]";
  });

  const count = Object.values(kinds).reduce((a, b) => a + b, 0);
  return { text, count, kinds };
}

export function describeRedactions(r: RedactionResult): string {
  if (!r.count) return "none found";
  return Object.entries(r.kinds).map(([k, n]) => n + " " + k.replace("_", " ")).join(", ");
}
