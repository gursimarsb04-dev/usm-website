// Server-only helpers for native forms: loading definitions, turning answers
// into a `registrations` payload, and notification emails.
import { createClient } from '@supabase/supabase-js';
import { supabaseAdminConfigured, type RegistrationDetails } from './registration';
import { sendEmail } from './email';
import { SITE_URL } from './site';
import {
  answerToText,
  OTHER_PREFIX,
  type Answers,
  type AnswerValue,
  type FormDef,
  type FormSettings,
  type Question,
} from './forms';

// Service-role client that never uses Next's fetch cache: the page and the
// submit route must always see the same (current) questions, or a respondent
// could be validated against a version of the form they never saw.
function formsDb() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}

export function rowToForm(row: any): FormDef {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description ?? null,
    status: row.status,
    closes_at: row.closes_at ?? null,
    event_slug: row.event_slug ?? null,
    questions: Array.isArray(row.questions) ? (row.questions as Question[]) : [],
    settings: (row.settings ?? {}) as FormSettings,
    updated_at: row.updated_at,
  };
}

/**
 * Load a form for the public page/submit route. Uses the service role so a
 * closed form can still render a friendly "closed" state; drafts are hidden
 * unless `includeDraft` (director preview).
 */
export async function getFormBySlug(slug: string, opts: { includeDraft?: boolean } = {}): Promise<FormDef | null> {
  if (!supabaseAdminConfigured()) return null;
  try {
    const { data, error } = await formsDb().from('forms').select('*').eq('slug', slug).maybeSingle();
    if (error || !data) return null;
    const form = rowToForm(data);
    if (form.status === 'draft' && !opts.includeDraft) return null;
    return form;
  } catch {
    return null;
  }
}

function stripOther(v: string) {
  return v.startsWith(OTHER_PREFIX) ? v.slice(OTHER_PREFIX.length).trim() : v;
}

function asText(v: AnswerValue | undefined): string | null {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (Array.isArray(v)) return v.map(stripOther).join(', ') || null;
  return stripOther(v) || null;
}

function asBool(v: AnswerValue | undefined): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (v === 'yes') return true;
  if (v === 'no') return false;
  return undefined;
}

function asList(v: AnswerValue | undefined): string[] {
  if (Array.isArray(v)) return v.map(stripOther).filter(Boolean);
  if (typeof v === 'string') return v.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).slice(0, 10);
  return [];
}

export type MappedAnswers = {
  name: string | null;
  email: string | null;
  phone: string | null;
  promoCode: string | null;
  registration: RegistrationDetails;
};

/** Collect answers whose question is mapped to a registrations column. */
export function mapAnswers(questions: Question[], answers: Answers): MappedAnswers {
  const by = (field: string) => {
    const q = questions.find((x) => x.mapTo === field);
    return q ? answers[q.id] : undefined;
  };
  const firstOfType = (type: Question['type']) => {
    const q = questions.find((x) => x.type === type && answers[x.id] !== undefined);
    return q ? answers[q.id] : undefined;
  };

  // Dietary: checkbox answers go to the array; a free-text "Other" goes to dietary_other.
  const dietaryRaw = by('dietary');
  const dietaryList = Array.isArray(dietaryRaw) ? dietaryRaw : asList(dietaryRaw);
  const dietary = dietaryList.filter((d) => !d.startsWith(OTHER_PREFIX)).map(stripOther);
  const dietaryOtherFromList = dietaryList.filter((d) => d.startsWith(OTHER_PREFIX)).map(stripOther).join(', ');

  return {
    name: asText(by('name')),
    email: asText(by('email') ?? firstOfType('email')),
    phone: asText(by('phone')),
    promoCode: asText(by('promoCode')),
    registration: {
      gender: asText(by('gender')),
      birthday: asText(by('birthday')),
      homeAddress: asText(by('homeAddress')),
      studentStatus: asText(by('studentStatus')),
      school: asText(by('school')),
      majorProfession: asText(by('majorProfession')),
      linkedinUrl: asText(by('linkedinUrl')),
      attendedBefore: asBool(by('attendedBefore')) ?? null,
      dietary,
      dietaryOther: [asText(by('dietaryOther')), dietaryOtherFromList].filter(Boolean).join('; ') || null,
      emergencyContactName: asText(by('emergencyContactName')),
      emergencyContactRelation: asText(by('emergencyContactRelation')),
      emergencyContactPhone: asText(by('emergencyContactPhone')),
      needsHousing: asBool(by('needsHousing')),
      roommateRequests: asList(by('roommateRequests')).slice(0, 3),
      mediaConsent: asBool(by('mediaConsent')) ?? false,
      photoConsent: asBool(by('photoConsent')) ?? false,
      liabilityAccepted: asBool(by('liabilityAccepted')) ?? false,
    },
  };
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function answersTable(questions: Question[], answers: Answers) {
  const rows = questions
    .filter((q) => answers[q.id] !== undefined)
    .map(
      (q) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#4a6670;vertical-align:top">${esc(q.label)}</td>` +
        `<td style="padding:6px 0;color:#0f2e36"><strong>${esc(answerToText(answers[q.id]))}</strong></td></tr>`
    )
    .join('');
  return `<table style="border-collapse:collapse;font-size:14px">${rows}</table>`;
}

/** Confirmation to the respondent + notification to the team. Never throws. */
export async function sendFormEmails(opts: {
  form: FormDef;
  answers: Answers;
  name: string | null;
  email: string | null;
  responseId: string;
  paymentNote?: string | null;
}) {
  const { form, answers, name, email } = opts;
  const jobs: Promise<unknown>[] = [];
  const table = answersTable(form.questions, answers);

  if (email && form.settings.sendConfirmation !== false) {
    const title = form.settings.thankYouTitle || 'Thanks, we got your response.';
    const msg = form.settings.thankYouMessage || '';
    jobs.push(
      sendEmail({
        to: email,
        subject: `${form.title}: we got your response`,
        html:
          `<p>${name ? `Hi ${esc(name.split(' ')[0])},` : 'Hi,'}</p>` +
          `<p><strong>${esc(title)}</strong>${msg ? ` ${esc(msg)}` : ''}</p>` +
          (opts.paymentNote ? `<p>${esc(opts.paymentNote)}</p>` : '') +
          `<p>Here's a copy of what you sent:</p>${table}` +
          `<p style="color:#4a6670;font-size:12px">United Sikh Movement · ${esc(SITE_URL)}</p>`,
      })
    );
  }

  const notify = (form.settings.notifyEmails ?? []).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)).slice(0, 10);
  for (const to of notify) {
    jobs.push(
      sendEmail({
        to,
        subject: `New response: ${form.title}${name ? ` (${name})` : ''}`,
        replyTo: email ?? undefined,
        html:
          table +
          (opts.paymentNote ? `<p>${esc(opts.paymentNote)}</p>` : '') +
          `<p><a href="${esc(SITE_URL)}/portal/forms/${esc(form.id)}/responses">See all responses</a></p>`,
      })
    );
  }

  const results = await Promise.allSettled(jobs);
  results.forEach((r) => {
    if (r.status === 'rejected') console.error('[forms] email failed', r.reason);
  });
}
