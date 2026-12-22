// Writes approved skill changes (027 agent_skills, filled by approved skill_change approvals) into
// agent/skills/<name>/SKILL.md, so `ant apply` can push them to the agent. Review the diff and commit.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//     deno run --allow-env --allow-net --allow-read --allow-write scripts/sync-skills.ts [--dry-run]
import { createClient } from "npm:@supabase/supabase-js@2.49.8";

const url = Deno.env.get("SUPABASE_URL");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
const dry = Deno.args.includes("--dry-run");

const { data, error } = await createClient(url, key).from("agent_skills").select("name, description, body, version").order("name");
if (error) throw new Error(error.message);

const root = new URL("../agent/skills/", import.meta.url);
for (const s of data ?? []) {
  if (!/^[a-z][a-z0-9-]{2,40}$/.test(s.name)) continue;
  const file = new URL(`${s.name}/SKILL.md`, root);
  let description = s.description as string | null;
  try {
    const old = await Deno.readTextFile(file);
    description ??= old.match(/^description:\s*(.+)$/m)?.[1] ?? null;
  } catch { /* new skill */ }
  const text = `---\nname: ${s.name}\ndescription: ${(description ?? s.name).replace(/\n/g, " ")}\n---\n\n${String(s.body).trim()}\n`;
  console.log(`${dry ? "would write" : "write"} agent/skills/${s.name}/SKILL.md (v${s.version})`);
  if (!dry) {
    await Deno.mkdir(new URL(`${s.name}/`, root), { recursive: true });
    await Deno.writeTextFile(file, text);
  }
}
