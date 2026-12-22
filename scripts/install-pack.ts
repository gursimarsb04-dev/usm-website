// Sets up a new organization from a template pack, through the 028 service-role functions:
// creates the org, installs the pack (everything draft or inactive), and optionally makes one
// existing profile the org's director. Nothing is published; the director reviews in the portal.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... deno run -A scripts/install-pack.ts \
//     --slug other-org --name "Other Org" [--director <profile uuid>] [--pack templates/nonprofit-ops/pack.json] [--dry-run]
import { createClient } from "npm:@supabase/supabase-js@2.49.8";

function arg(name: string): string | undefined {
  const i = Deno.args.indexOf(`--${name}`);
  return i >= 0 ? Deno.args[i + 1] : undefined;
}

export function checkPack(p: unknown): string | null {
  const pack = p as Record<string, unknown>;
  if (!pack || pack.pack !== "nonprofit-ops" || pack.version !== 1) return "not a nonprofit-ops v1 pack";
  for (const k of ["metrics", "dashboards", "playbooks", "alert_rules", "agent_policies", "source_topics", "source_templates"]) {
    if (pack[k] !== undefined && !Array.isArray(pack[k])) return `${k} must be a list`;
  }
  if (JSON.stringify(pack).includes('"external_id"')) return "a pack must not carry Sheet IDs";
  return null;
}

if (import.meta.main) {
  const slug = arg("slug");
  const name = arg("name");
  const director = arg("director");
  if (!slug || !name) throw new Error("--slug and --name are required");
  if (director && !/^[0-9a-f-]{36}$/i.test(director)) throw new Error("--director must be a profile uuid");
  const pack = JSON.parse(await Deno.readTextFile(arg("pack") ?? "templates/nonprofit-ops/pack.json"));
  const bad = checkPack(pack);
  if (bad) throw new Error(bad);
  if (Deno.args.includes("--dry-run")) {
    console.log(`would create ${slug} and install ${(pack.metrics ?? []).length} metrics, ${(pack.dashboards ?? []).length} dashboards, ${(pack.playbooks ?? []).length} playbooks`);
    Deno.exit(0);
  }
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  const db = createClient(url, key);
  const { data: org, error } = await db.rpc("create_org", { p_slug: slug, p_name: name });
  if (error) throw new Error(error.message);
  const { data: counts, error: e2 } = await db.rpc("install_pack", { p_org: org, p_pack: pack });
  if (e2) throw new Error(e2.message);
  console.log(`org ${slug} (${org}):`, counts);
  if (director) {
    const { error: e3 } = await db.from("profiles").update({ org_id: org, role: "director" }).eq("id", director);
    if (e3) throw new Error(e3.message);
    console.log(`profile ${director} is now a director of ${slug}`);
  }
  console.log("Next: that director opens /portal/setup to connect Sheets, then approves metrics and publishes dashboards.");
}
