// Native form system (replaces Typeform). Shared types + validation used by
// BOTH the browser (FormRunner, FormBuilder) and the server (submit API), so
// the rules a respondent sees are exactly the rules the server enforces.
// Keep this file free of server-only imports.
import { SCHOOL_OPTIONS } from './schools';
import { MAJOR_OPTIONS } from './majors';

export const QUESTION_TYPES = [
  'short_text',
  'long_text',
  'email',
  'phone',
  'url',
  'number',
  'date',
  'single',
  'multi',
  'dropdown',
  'yes_no',
  'consent',
  'statement',
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  short_text: 'Short text',
  long_text: 'Long text',
  email: 'Email',
  phone: 'Phone',
  url: 'Website / link',
  number: 'Number',
  date: 'Date',
  single: 'Multiple choice (pick one)',
  multi: 'Checkboxes (pick many)',
  dropdown: 'Dropdown',
  yes_no: 'Yes / No',
  consent: 'Agreement checkbox',
  statement: 'Statement (no answer)',
};

// Long shared lists, so a form doesn't copy 80 schools into its JSON.
export const OPTION_PRESETS = {
  schools: SCHOOL_OPTIONS,
  majors: MAJOR_OPTIONS as readonly string[],
} as const;
export type OptionPreset = keyof typeof OPTION_PRESETS;

// Answers that also fill the matching column of the `registrations` table
// when a form is linked to a catalog event (so payment, the Stripe webhook
// and existing reports keep working unchanged).
export const REGISTRATION_FIELDS = {
  name: 'Full name',
  email: 'Email',
  phone: 'Phone',
  gender: 'Gender',
  birthday: 'Birthday',
  homeAddress: 'Home address',
  studentStatus: 'Student status (Undergrad/Grad/Alumni)',
  school: 'School',
  majorProfession: 'Major / profession',
  linkedinUrl: 'LinkedIn URL',
  attendedBefore: 'Attended before (yes/no)',
  dietary: 'Dietary restrictions',
  dietaryOther: 'Dietary (other)',
  emergencyContactName: 'Emergency contact name',
  emergencyContactRelation: 'Emergency contact relation',
  emergencyContactPhone: 'Emergency contact phone',
  needsHousing: 'Needs housing (yes/no)',
  roommateRequests: 'Roommate requests',
  mediaConsent: 'Media consent',
  photoConsent: 'Photo consent',
  liabilityAccepted: 'Liability waiver',
  promoCode: 'Discount code',
} as const;
export type RegistrationField = keyof typeof REGISTRATION_FIELDS;

export type ShowIf = {
  questionId: string;
  // Shown when the earlier answer equals (or, for checkboxes, includes) any of these.
  equals: string[];
};

export type Question = {
  id: string;
  type: QuestionType;
  label: string;
  help?: string;
  placeholder?: string;
  required?: boolean;
  options?: string[];
  optionsPreset?: OptionPreset;
  allowOther?: boolean;
  showIf?: ShowIf | null;
  mapTo?: RegistrationField | null;
};

export type FormSettings = {
  submitLabel?: string;
  thankYouTitle?: string;
  thankYouMessage?: string;
  notifyEmails?: string[];
  sendConfirmation?: boolean;
};

export type FormStatus = 'draft' | 'open' | 'closed';

export type FormDef = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  status: FormStatus;
  closes_at: string | null;
  event_slug: string | null;
  questions: Question[];
  settings: FormSettings;
  updated_at?: string;
};

export type AnswerValue = string | string[] | boolean;
export type Answers = Record<string, AnswerValue | undefined>;

export const OTHER_PREFIX = 'Other: ';

export function questionOptions(q: Question): string[] {
  const base = q.optionsPreset ? [...OPTION_PRESETS[q.optionsPreset]] : (q.options ?? []).map((o) => o.trim()).filter(Boolean);
  // Presets already end in "Other"; the free-text "Other" input replaces it.
  return q.allowOther ? base.filter((o) => o !== 'Other') : base;
}

export function isAnswerable(q: Question) {
  return q.type !== 'statement';
}

export function isEmpty(v: AnswerValue | undefined): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === 'boolean') return false;
  if (Array.isArray(v)) return v.length === 0;
  return v.trim() === '';
}

export function isVisible(q: Question, answers: Answers): boolean {
  if (!q.showIf || !q.showIf.questionId) return true;
  const v = answers[q.showIf.questionId];
  const want = q.showIf.equals ?? [];
  if (v === undefined) return false;
  if (Array.isArray(v)) return v.some((x) => want.includes(x));
  if (typeof v === 'boolean') return want.includes(v ? 'yes' : 'no');
  return want.includes(v);
}

/**
 * Questions currently shown, evaluated in order the same way the server does:
 * an answer to a hidden question never makes a later question visible.
 */
export function visibleQuestions(questions: Question[], answers: Answers): Question[] {
  const effective: Answers = {};
  const out: Question[] = [];
  for (const q of questions) {
    if (!isVisible(q, effective)) continue;
    out.push(q);
    if (isAnswerable(q) && answers[q.id] !== undefined) effective[q.id] = answers[q.id];
  }
  return out;
}

export function isFormOpen(form: Pick<FormDef, 'status' | 'closes_at'>, now = Date.now()): boolean {
  if (form.status !== 'open') return false;
  if (form.closes_at && new Date(form.closes_at).getTime() <= now) return false;
  return true;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Returns an error message, or null when the answer is acceptable. */
export function validateAnswer(q: Question, v: AnswerValue | undefined): string | null {
  if (!isAnswerable(q)) return null;
  if (q.type === 'consent') {
    if (q.required && v !== true) return 'Please check the box to continue.';
    return null;
  }
  if (isEmpty(v)) return q.required ? 'This one is required.' : null;

  const opts = questionOptions(q);
  const isOther = (s: string) => !!q.allowOther && s.startsWith(OTHER_PREFIX) && s.length > OTHER_PREFIX.length;

  switch (q.type) {
    case 'short_text':
    case 'phone':
      if (typeof v !== 'string') return 'Invalid answer.';
      if (v.length > 500) return 'Please keep this under 500 characters.';
      if (q.type === 'phone' && v.replace(/\D/g, '').length < 7) return 'Please enter a valid phone number.';
      return null;
    case 'long_text':
      if (typeof v !== 'string') return 'Invalid answer.';
      return v.length > 5000 ? 'Please keep this under 5,000 characters.' : null;
    case 'email':
      return typeof v === 'string' && EMAIL_RE.test(v.trim()) ? null : 'Please enter a valid email.';
    case 'url':
      if (typeof v !== 'string') return 'Invalid answer.';
      try {
        const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
        return u.hostname.includes('.') ? null : 'Please enter a valid link.';
      } catch {
        return 'Please enter a valid link.';
      }
    case 'number':
      return typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)) ? null : 'Please enter a number.';
    case 'date':
      return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
        ? null
        : 'Please enter a valid date.';
    case 'single':
    case 'dropdown':
      return typeof v === 'string' && (opts.includes(v) || isOther(v)) ? null : 'Please pick an option.';
    case 'yes_no':
      return v === 'yes' || v === 'no' ? null : 'Please pick yes or no.';
    case 'multi':
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !(opts.includes(x) || isOther(x)))) {
        return 'Please pick from the options.';
      }
      return null;
    default:
      return null;
  }
}

/**
 * Validate a whole submission. Hidden questions are dropped from the result
 * (so a stale answer to a question the respondent branched away from is
 * never stored) and unknown keys are ignored.
 */
export function validateSubmission(
  questions: Question[],
  raw: Answers
): { ok: true; answers: Answers } | { ok: false; errors: Record<string, string> } {
  const clean: Answers = {};
  const errors: Record<string, string> = {};
  // Visibility depends only on earlier answers, so evaluate in order.
  for (const q of questions) {
    if (!isAnswerable(q)) continue;
    if (!isVisible(q, clean)) continue;
    const v = normalize(raw[q.id]);
    const err = validateAnswer(q, v);
    if (err) errors[q.id] = err;
    else if (!isEmpty(v)) clean[q.id] = v;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, answers: clean };
}

function normalize(v: unknown): AnswerValue | undefined {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean);
  return undefined;
}

export function answerToText(v: AnswerValue | undefined): string {
  if (v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.join(', ');
  if (v === 'yes') return 'Yes';
  if (v === 'no') return 'No';
  return v;
}

/** Check a form definition saved from the builder. Returns problems, if any. */
export function validateFormDef(def: { slug: string; title: string; questions: Question[] }): string[] {
  const problems: string[] = [];
  if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(def.slug)) {
    problems.push('Link name must be 2–60 lowercase letters, numbers or dashes.');
  }
  if (!def.title.trim()) problems.push('Give the form a title.');
  const ids = new Set<string>();
  const mapped = new Set<string>();
  def.questions.forEach((q, i) => {
    const n = `Question ${i + 1}`;
    if (!q.id || ids.has(q.id)) problems.push(`${n}: duplicate or missing id.`);
    ids.add(q.id);
    if (!QUESTION_TYPES.includes(q.type)) problems.push(`${n}: unknown type.`);
    if (!q.label.trim()) problems.push(`${n}: needs a question.`);
    if (['single', 'multi', 'dropdown'].includes(q.type) && !q.optionsPreset && !(q.options ?? []).filter(Boolean).length) {
      problems.push(`${n}: add at least one option.`);
    }
    if (q.showIf?.questionId) {
      const earlier = def.questions.slice(0, i).some((p) => p.id === q.showIf!.questionId);
      if (!earlier) problems.push(`${n}: "only show if" must point to an earlier question.`);
    }
    if (q.mapTo) {
      if (mapped.has(q.mapTo)) problems.push(`${n}: "${REGISTRATION_FIELDS[q.mapTo]}" is already used by another question.`);
      mapped.add(q.mapTo);
    }
  });
  return problems;
}

export function newQuestionId() {
  return `q_${Math.random().toString(36).slice(2, 8)}`;
}

const cap = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');

/** Keep only known keys/values from builder input (server-side, before saving). */
export function sanitizeQuestions(input: unknown): Question[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 100).map((raw: any): Question => {
    const type: QuestionType = QUESTION_TYPES.includes(raw?.type) ? raw.type : 'short_text';
    const hasOptions = type === 'single' || type === 'multi' || type === 'dropdown';
    const preset = hasOptions && raw?.optionsPreset in OPTION_PRESETS ? (raw.optionsPreset as OptionPreset) : undefined;
    const q: Question = {
      id: cap(raw?.id, 40).replace(/[^a-zA-Z0-9_-]/g, '') || newQuestionId(),
      type,
      label: cap(raw?.label, 500).trim(),
      required: type === 'statement' ? false : !!raw?.required,
    };
    const help = cap(raw?.help, 1000).trim();
    if (help) q.help = help;
    const placeholder = cap(raw?.placeholder, 200).trim();
    if (placeholder) q.placeholder = placeholder;
    if (hasOptions) {
      if (preset) q.optionsPreset = preset;
      else q.options = Array.from(new Set((Array.isArray(raw?.options) ? raw.options : []).map((o: unknown) => cap(o, 200).trim()).filter(Boolean))).slice(0, 100) as string[];
      if (raw?.allowOther) q.allowOther = true;
    }
    if (raw?.showIf?.questionId && Array.isArray(raw.showIf.equals)) {
      q.showIf = {
        questionId: cap(raw.showIf.questionId, 40),
        equals: raw.showIf.equals.map((x: unknown) => cap(x, 200)).filter(Boolean).slice(0, 50),
      };
    }
    if (raw?.mapTo && raw.mapTo in REGISTRATION_FIELDS) q.mapTo = raw.mapTo as RegistrationField;
    return q;
  });
}

export function sanitizeSettings(input: any): FormSettings {
  const emails = Array.isArray(input?.notifyEmails) ? input.notifyEmails : [];
  return {
    submitLabel: cap(input?.submitLabel, 60).trim() || undefined,
    thankYouTitle: cap(input?.thankYouTitle, 200).trim() || undefined,
    thankYouMessage: cap(input?.thankYouMessage, 1000).trim() || undefined,
    notifyEmails: emails.map((e: unknown) => cap(e, 200).trim()).filter((e: string) => EMAIL_RE.test(e)).slice(0, 10),
    sendConfirmation: input?.sendConfirmation !== false,
  };
}
