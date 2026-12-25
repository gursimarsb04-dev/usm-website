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
  String.raw`\b(\d{1,6})[ \t]+(?:[NSEW]\.?\s+)?(?:[A-Z][A-Za-z0-9'-]*\.?[ \t]+){1,4}` +
    String.raw`(St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Ct|Court|Way|Pl|Place|Cir|Circle|Pkwy|Parkway|Ter|Terrace|Hwy|Highway)\b\.?` +
    String.raw`(?:,?\s*(?:Apt|Apartment|Unit|Suite|Ste|#)\.?\s*[\w-]+)?`,
  "g",
);
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const PRECEDING_DATE = new RegExp(String.raw`\b(?:spring|fall|autumn|winter|summer|${MONTH})\s+$`, "i");
const BIRTH_DATE = new RegExp(
  String.raw`\b(?:birthday|birth date|date of birth|dob)\b[ \t:=-]*(?:(?:is|on|was)[ \t]+)?` +
    String.raw`(?:\d{1,4}[./-]\d{1,2}(?:[./-]\d{1,4})?|(?:${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}\s+${MONTH})(?:,?\s+\d{4})?)\b`,
  "gi",
);
const MONEY = /\$\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?(?:k|K|m|M|thousand|million))?\b/g;
const DONOR_WORDS = /\b(donor|donors|donat\w*|gave|giving|gift\w*|pledg\w*|contribut\w*|major gift|sponsor\w* gift|tithe|dasvandh)\b/i;

function passesLuhn(value: string): boolean {
  let sum = 0;
  for (let i = 0; i < value.length; i++) {
    const n = Number(value[i]) * ((value.length - i) % 2 ? 1 : 2);
    sum += n > 9 ? n - 9 : n;
  }
  return sum % 10 === 0;
}

function bump(kinds: Record<string, number>, k: string) {
  kinds[k] = (kinds[k] ?? 0) + 1;
}

export function redactPII(input: string): RedactionResult {
  const kinds: Record<string, number> = {};
  const privateValue = () => {
    bump(kinds, "private");
    return "[REDACTED-PRIVATE]";
  };
  let text = input
    .replace(/\b(?:https?:\/\/)?(?:www\.)?wa\.me\/(?:\+|%2b)?\d+[^\s<>|]*/gi, () => {
      bump(kinds, "phone");
      return "[REDACTED-PHONE]";
    })
    .replace(BIRTH_DATE, privateValue)
    .replace(/\b(?:home address|payment details?|bank account|routing number|credit card number|debit card number|card number|cvv|iban)\b[^\n]*/gi, privateValue)
    .replace(/\b(?:payment|(?:credit |debit )?card|visa|mastercard|amex)\b[ \t:#-]*(?:\d[ -]?){12,18}\d\b/gi, privateValue)
    .replace(/\+\d(?:[ .()-]*\d){8,14}\b/g, privateValue);

  // Validate unlabelled card candidates without treating adjacent dates or
  // school years as a single number. Keep opaque URL identifiers intact.
  text = text.replace(/\b(?:\d{13,19}|\d{4}(?:[ -]\d{4}){3}|\d{4}[ -]\d{6}[ -]\d{5})\b/g, (m, offset, whole) => {
    if (/https?:\/\/[^\s<>|]*$/i.test(whole.slice(0, offset))) return m;
    if (/^(?:(?:19|20)\d\d[ -]){3}(?:19|20)\d\d$/.test(m)) return m;
    return passesLuhn(m.replace(/\D/g, "")) ? privateValue() : m;
  });
  text = text.replace(EMAIL, () => {
    bump(kinds, "email");
    return "[REDACTED-EMAIL]";
  });
  text = text.replace(SSN, () => {
    bump(kinds, "ssn");
    return "[REDACTED-SSN]";
  });
  text = text.replace(PHONE, (m, offset: number, whole: string) => {
    // Sheet gids and other numeric URL components are identifiers.
    if (/https?:\/\/[^\s<>|]*$/i.test(whole.slice(0, offset))) return m;
    if ((m.match(/\d/g) ?? []).length < 10) return m;
    bump(kinds, "phone");
    return "[REDACTED-PHONE]";
  });
  text = text.replace(STREET, (m, house: string, suffix: string, offset: number, whole: string) => {
    const locality = /^(?:,\s*[A-Z][a-z]+|\s+[A-Z]{2}\b|\s+\d{5}\b)/.test(whole.slice(offset + m.length));
    if (!locality && /^(19|20)\d{2}$/.test(house)) return m;
    // A turnout headline can match the same title-case pattern as a street.
    if (!locality && /^\d+\s+(?:Students|Members|Volunteers|People)\s+(?:Joined\s+)?(?:Blood|Food|Clothing)\s+Drive$/.test(m)) return m;
    if (!locality && /^(Drive|Way|Place|Court)$/.test(suffix) &&
      (house.length < 3 || house.length > 5 || PRECEDING_DATE.test(whole.slice(0, offset)))) return m;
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
