#!/usr/bin/env node
// Generates the seed section of supabase/migrations/018_cms_events_blog_announcements.sql
// from the hardcoded TypeScript sources, so the database starts as an exact
// copy of what the site shows today.
//
//   node scripts/gen-cms-seed.mjs            rewrite the seed block in the migration
//   node scripts/gen-cms-seed.mjs --check    exit 1 if the migration is out of date
//   node scripts/gen-cms-seed.mjs --json     print the seeded data as JSON (for tests)
//
// What is seeded:
//   * every event in src/lib/events-catalog.ts, in catalog order
//   * every blog post production shows today from the repo: published imports
//     from src/lib/blog-drafts.ts (draft: false) plus the posts in
//     src/lib/news-fallbacks.ts (blog-articles + seed posts) whose slug no
//     published import replaces. Posts with draft: true are NOT seeded.
//   * the homepage hero caption as one announcements row
//
// Text is copied byte for byte (dollar-quoted, so no escaping changes it),
// including any "[NEEDS GURSIMAR REVIEW]" markers.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require(path.join(root, 'node_modules', 'typescript'));

const MIGRATION = path.join(root, 'supabase/migrations/018_cms_events_blog_announcements.sql');
const BEGIN = '-- BEGIN GENERATED SEED';
const END = '-- END GENERATED SEED';

// ── Load the TS data modules (transpile to CommonJS, resolve the @/ alias) ──
function loadModules(names) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-seed-'));
  for (const name of names) {
    const src = fs.readFileSync(path.join(root, 'src/lib', `${name}.ts`), 'utf8');
    let js = ts.transpileModule(src, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    js = js.replace(/require\("@\/lib\/([^"]+)"\)/g, 'require("./$1.js")');
    fs.writeFileSync(path.join(out, `${name}.js`), js);
  }
  const mods = Object.fromEntries(names.map((n) => [n, require(path.join(out, `${n}.js`))]));
  fs.rmSync(out, { recursive: true, force: true });
  return mods;
}

const m = loadModules(['events-catalog', 'blog-articles', 'news-fallbacks', 'blog-drafts']);
const eventsCatalog = m['events-catalog'].eventsCatalog;
const newsFallbacks = m['news-fallbacks'].newsFallbacks;
const blogDrafts = m['blog-drafts'].blogDrafts;

// The repo posts production shows today (mirrors repoPosts() in src/lib/blog.ts
// with drafts hidden).
const publishedImports = blogDrafts.filter((p) => !p.draft);
const importedSlugs = new Set(publishedImports.map((p) => p.slug));
const posts = [...publishedImports, ...newsFallbacks.filter((p) => !importedSlugs.has(p.slug))];
const skippedDrafts = blogDrafts.filter((p) => p.draft).map((p) => p.slug);
const replacedFallbacks = newsFallbacks.filter((p) => importedSlugs.has(p.slug)).map((p) => p.slug);

const announcement = {
  slug: 'home-hero-caption',
  title: '13Hacks · Jan 2027',
  placement: 'home_hero_caption',
  audience: 'public',
  published: true,
  is_current: true,
};

// ── SQL literals ──
const TAG = '$cms$';
function lit(v) {
  if (v === undefined || v === null) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`bad number ${v}`);
    return String(v);
  }
  const s = String(v);
  if (s.includes(TAG)) throw new Error(`text contains the quote tag ${TAG}`);
  return `${TAG}${s}${TAG}`;
}
const json = (v) => (v === undefined || v === null ? 'null' : `${lit(JSON.stringify(v))}::jsonb`);
const textArray = (v) => (v === undefined || v === null ? 'null' : `array[${v.map(lit).join(', ')}]::text[]`);
const ts_ = (v) => (v === undefined || v === null ? 'null' : `${lit(v)}::timestamptz`);

function insert(table, row, conflict) {
  const cols = Object.keys(row);
  return `insert into public.${table} (${cols.join(', ')})\nvalues (${cols.map((c) => row[c]).join(', ')})\non conflict ${conflict} do nothing;`;
}

// ── Rows ──
const eventRows = eventsCatalog.map((e, i) => ({
  slug: lit(e.slug),
  title: lit(e.title),
  display_date: lit(e.date),
  location: lit(e.location),
  blurb: lit(e.blurb),
  price_cents: lit(e.priceCents),
  currency: lit(e.currency),
  tiers: json(e.tiers),
  discounts: json(e.discounts),
  register_path: lit(e.registerPath),
  sold_out: lit(!!e.soldOut),
  archived: lit(!!e.archived),
  not_open_yet: lit(!!e.notOpenYet),
  flagship: lit(!!e.flagship),
  show_in_catalog: 'true',
  sort_order: lit((i + 1) * 10),
  starts_at: ts_(e.startsAt),
  ends_at: ts_(e.endsAt),
  ssa_id: 'null',            // USM national event
  status: lit('approved'),   // visible to the existing public read policy
  is_current: 'true',
}));

const postRows = posts.map((p) => {
  if (!p.author || !String(p.author).trim()) throw new Error(`post ${p.slug} has no author`);
  return {
    slug: lit(p.slug),
    title: lit(p.title),
    seo_title: lit(p.seoTitle),
    author: lit(p.author),
    category: lit(p.category),
    // Date-only values ('2026-12-19') are stored as midnight UTC; the app maps
    // midnight UTC back to the date-only string, so pages render identically.
    published_at: ts_(p.publishedAt),
    excerpt: lit(p.excerpt),
    markdown: lit(p.markdown),
    body: textArray(p.body),
    cover_image_url: lit(p.coverImageUrl),
    cta: json(p.cta),
    faq: json(p.faq),
    sources: json(p.sources),
    internal_links: json(p.internalLinks),
    keywords: json(p.keywords),
    cluster: lit(p.cluster),
    is_humans_of_usm: lit(!!p.isHumansOfUSM),
    status: lit('published'),
    is_current: 'true',
  };
});

const annRow = Object.fromEntries(Object.entries(announcement).map(([k, v]) => [k, lit(v)]));

const reviewMarked = posts
  .filter((p) => JSON.stringify(p).includes('[NEEDS GURSIMAR REVIEW]'))
  .map((p) => ({ slug: p.slug, count: (JSON.stringify(p).match(/\[NEEDS GURSIMAR REVIEW\]/g) || []).length }));

if (process.argv.includes('--json')) {
  // No process.exit() here: it can cut off a large write to a pipe.
  process.stdout.write(JSON.stringify({ eventsCatalog, posts, announcement, skippedDrafts, replacedFallbacks, reviewMarked }));
} else {
  writeMigration();
}

function writeMigration() {
const block = [
  BEGIN,
  `-- ${eventsCatalog.length} catalog events, ${posts.length} published posts, 1 announcement.`,
  `-- Not seeded (draft: true): ${skippedDrafts.join(', ') || 'none'}.`,
  replacedFallbacks.length
    ? `-- Replaced at their URL by a published import, so seeded once (import version): ${replacedFallbacks.join(', ')}.`
    : '-- No repo post is replaced by an import.',
  '',
  '-- Events (src/lib/events-catalog.ts)',
  ...eventRows.map((r) => insert('events', r, '(slug) where slug is not null')),
  '',
  '-- Blog posts (src/lib/blog-drafts.ts published imports, src/lib/blog-articles.ts, src/lib/news-fallbacks.ts)',
  ...postRows.map((r) => insert('blog_posts', r, '(slug)')),
  '',
  '-- Homepage hero caption (src/app/(site)/page.tsx, first photo)',
  insert('announcements', annRow, '(slug)'),
  END,
].join('\n\n');

const sql = fs.readFileSync(MIGRATION, 'utf8');
const a = sql.indexOf(BEGIN);
const b = sql.indexOf(END);
if (a < 0 || b < a) throw new Error('seed markers not found in the migration');
const next = sql.slice(0, a) + block + sql.slice(b + END.length);

if (process.argv.includes('--check')) {
  if (next !== sql) {
    console.error('Migration seed is out of date. Run: node scripts/gen-cms-seed.mjs');
    process.exit(1);
  }
  console.log('Migration seed is up to date.');
} else {
  fs.writeFileSync(MIGRATION, next);
  console.log(
    `Seeded ${eventsCatalog.length} events, ${posts.length} posts, 1 announcement. ` +
      `Skipped drafts: ${skippedDrafts.join(', ') || 'none'}. Replaced fallbacks: ${replacedFallbacks.join(', ') || 'none'}.`
  );
  for (const r of reviewMarked) console.log(`  [NEEDS GURSIMAR REVIEW] x${r.count}: ${r.slug}`);
}
}
