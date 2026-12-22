// Writes templates/nonprofit-ops/pack.json: USM's reusable setup (metrics, dashboards, playbooks,
// alert rules, agent policies and skills, source templates) without people, records, Sheet IDs,
// channels or history. Review the diff before committing; the pack must name no real people.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... deno run -A --sloppy-imports scripts/export-pack.ts
//   deno run -A --sloppy-imports scripts/export-pack.ts --from export.json     # output of: select export_pack();
import { createClient } from "npm:@supabase/supabase-js@2.49.8";
import { BUILTIN_DASHBOARDS } from "../src/lib/dashboards/index.ts";

// Skills that are about USM itself stay out of a pack for other organizations.
const ORG_SPECIFIC_SKILLS = new Set(["usm-voice", "sikhi-gate"]);

/** Make org-specific wording generic. Anything it cannot fix is reported, not shipped silently. */
export function neutralize(s: string): string {
  return s
    .replace(/\(Sikh, faith-based, youth, college, leadership, civic engagement, California\)/g, "(the organization's mission areas and region)")
    .replace(/; Sikhi content also needs a Sikhi reviewer/g, "; content that needs a named reviewer waits for them too")
    .replace(/\bsevadaars\b/g, "staff")
    .replace(/\bSSA NETWORK YoY\b/g, "Chapter roster")
    .replace(/\bssa_network_yoy\b/g, "chapter_roster")
    .replace(/\busm_events\b/g, "events_sheet")
    .replace(/\bor USM event\b/g, "or organization-wide event")
    .replace(/\bthe USM\b/g, "the")
    .replace(/\bUSM (Events|Grants)\b/g, "$1")
    .replace(/\bUSM's\b/g, "the organization's")
    .replace(/\bUnited Sikh Movement\b/g, "the organization")
    .replace(/\bUSM\b/g, "the organization")
    .replace(/\bSSAs\b/g, "chapters")
    .replace(/\bSSA\b/g, "chapter")
    .replace(/\s*See docs\/[A-Z_]+\.md\.?/g, "");
}

export const LEFTOVER = /\b(USM|SSA|Sikh|Sikhi|Gurbani|Gurdwara)\b/;

async function dbExport(): Promise<Record<string, unknown>> {
  const i = Deno.args.indexOf("--from");
  if (i >= 0) return JSON.parse(await Deno.readTextFile(Deno.args[i + 1]));
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or pass --from <file>");
  const { data, error } = await createClient(url, key).rpc("export_pack");
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

async function skills() {
  const out: { name: string; description: string; body: string }[] = [];
  const dir = new URL("../agent/skills/", import.meta.url);
  for await (const e of Deno.readDir(dir)) {
    if (!e.isDirectory || ORG_SPECIFIC_SKILLS.has(e.name)) continue;
    const text = await Deno.readTextFile(new URL(`${e.name}/SKILL.md`, dir));
    const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    out.push({
      name: e.name,
      description: neutralize(m?.[1].match(/^description:\s*(.+)$/m)?.[1] ?? e.name),
      body: neutralize((m?.[2] ?? text).trim()),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

if (import.meta.main) {
  const pack = JSON.parse(neutralize(JSON.stringify(await dbExport()))) as Record<string, unknown[]>;
  const dashboards = (pack.dashboards ?? []) as { slug: string }[];
  if (!dashboards.some((d) => d.slug === "operations")) {
    const ops = BUILTIN_DASHBOARDS.ops;
    dashboards.push({ slug: "operations", title: ops.title, description: ops.description, audience: "director", spec: JSON.parse(neutralize(JSON.stringify(ops))) } as never);
  }
  pack.dashboards = dashboards;
  pack.skills = await skills();
  const text = JSON.stringify(pack, null, 2) + "\n";
  const left = text.split("\n").filter((l) => LEFTOVER.test(l));
  if (left.length) console.warn(`Review these ${left.length} line(s) before committing:\n` + left.join("\n"));
  await Deno.writeTextFile(new URL("../templates/nonprofit-ops/pack.json", import.meta.url), text);
  console.log("wrote templates/nonprofit-ops/pack.json");
}
