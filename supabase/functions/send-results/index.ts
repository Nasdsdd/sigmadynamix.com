// Sigma Dynamix · fonction send-results
// Appelée par la page d'évaluation à la fin du test : envoie à l'équipe (Resend) le mail
// « Assessment results » avec le résumé du candidat et le rapport complet en pièce jointe.
// Chaque envoi est tracé dans public.result_mails (statut et erreur éventuelle).
// Remplace FormSubmit, qui reste dans la page en secours si cette fonction échoue.
// Secrets : RESEND_API_KEY (déjà là), MAIL_FROM (facultatif),
//           RESULTS_EMAIL (facultatif, support@sigmadynamix.com par défaut),
//           RESULTS_CC (facultatif, nicolas.a@sigmadynamix.com par défaut ; « off » pour aucune copie).
// À déployer SANS vérification JWT, comme send-link.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const usd = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? (n < 0 ? "-$" : "$") + Math.abs(n).toFixed(2) : "—";
};
const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

function mailHtml(r: any) {
  const c = r.candidate || {}, t = r.totals || {};
  const td = "padding:6px 10px;border-bottom:1px solid #e5e7eb";
  const kv = (k: string, v: string) => `<tr><td style="${td};color:#555">${k}</td><td style="${td}"><b>${v}</b></td></tr>`;
  const sess = (r.sessions || []).map((s: any, i: number) =>
    `<tr><td style="${td}">S${i + 1} · ${esc(s.packId)}</td><td style="${td}">${usd(s.usd)}</td>`
    + `<td style="${td}">${esc(s.buys)} buy / ${esc(s.sells)} sell</td><td style="${td}">${esc(s.winRate)} %</td>`
    + `<td style="${td}">${esc(s.missed)} missed · ${esc(s.skipped)} skipped</td><td style="${td}">${esc(s.avgReaction)} s</td></tr>`).join("");
  const answers = (c.answers || []).map((a: any) =>
    `<tr><td style="${td};color:#555">${esc(a.q)}</td><td style="${td}">${esc(a.answer)}${a.points !== undefined ? " (" + esc(a.points) + " pts)" : ""}</td></tr>`).join("");
  return `<div style="font:14px/1.5 Arial,Helvetica,sans-serif;color:#111;max-width:760px">
<h2 style="margin:0 0 6px">${esc(c.first)} ${esc(c.last)} · ${usd(t.usd)}</h2>
<p style="margin:0 0 14px;color:#555">${esc(c.email)} · ${esc(c.country) || "?"} · build ${esc(r.build)} · ${esc(r.environment)}${r.retakeCode ? " · RETAKE " + esc(r.retakeCode) : ""}${r.demoSkipped ? " · demo skipped" : ""}</p>
<table style="border-collapse:collapse;font-size:13px;margin-bottom:16px">
${kv("Net result", usd(t.usd))}${kv("PnL per contract", esc(t.pnl) + " pts")}${kv("Win rate", esc(t.winRate) + " %")}
${kv("Trades", esc((t.buys ?? 0) + (t.sells ?? 0)) + " (" + esc(t.buys) + " buy / " + esc(t.sells) + " sell)")}
${kv("Missed signals", esc(t.missed) + " (" + esc(((t.missRate ?? 0) * 100).toFixed(1)) + " %)")}${kv("Avg reaction", esc(t.avgReaction) + " s")}
${kv("Screening score", esc(r.screeningScore ?? c.score))}${kv("Internal pass", esc(t.internalPass))}
</table>
<table style="border-collapse:collapse;font-size:13px;margin-bottom:16px">${sess}</table>
<table style="border-collapse:collapse;font-size:13px">${answers}</table>
<p style="color:#555;font-size:12px;margin-top:16px">The full report (every trade) is attached as JSON: open it in the trade visualiser.</p></div>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);
  const raw = await req.text();
  if (raw.length > 500_000) return json({ ok: false, error: "too_large" }, 413);
  let b: any;
  try { b = JSON.parse(raw); } catch { return json({ ok: false, error: "bad_json" }, 400); }
  const r = b && b.report;
  const c = r && r.candidate;
  const email = String((c && c.email) || "").trim().toLowerCase();
  if (!r || !String(r.platform || "").startsWith("sigma-assessment") || !Array.isArray(r.sessions)
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return json({ ok: false, error: "bad_report" }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;
  // anti-abus : 3 mails par candidat sur 24 h, 10 par adresse IP sur 1 h
  const { count } = await db.from("result_mails").select("id", { count: "exact", head: true })
    .eq("email", email).gte("created_at", new Date(Date.now() - 24 * 3600e3).toISOString());
  if ((count ?? 0) >= 3) return json({ ok: false, error: "rate_limited" }, 429);
  if (ip) {
    const { count: byIp } = await db.from("result_mails").select("id", { count: "exact", head: true })
      .eq("ip", ip).gte("created_at", new Date(Date.now() - 3600e3).toISOString());
    if ((byIp ?? 0) >= 10) return json({ ok: false, error: "rate_limited" }, 429);
  }
  const name = `${String(c.first || "").slice(0, 60)} ${String(c.last || "").slice(0, 60)}`.trim();
  const total = Number(r.totals && r.totals.usd);
  const { data: row, error: insErr } = await db.from("result_mails").insert({
    email, name, build: String(r.build || "").slice(0, 20), usd: Number.isFinite(total) ? total : null,
    token: b.token ? String(b.token).slice(0, 120) : (r.token ? String(r.token).slice(0, 120) : null), ip,
  }).select("id").single();
  if (insErr) console.error("result_mails insert:", insErr.message);

  const key = Deno.env.get("RESEND_API_KEY") || "";
  const from = Deno.env.get("MAIL_FROM") || "Sigma Dynamix <recruitment@sigmadynamix.com>";
  const to = (Deno.env.get("RESULTS_EMAIL") || "support@sigmadynamix.com").trim();
  const ccEnv = (Deno.env.get("RESULTS_CC") || "nicolas.a@sigmadynamix.com").trim();
  let ok = false, err: string | null = "RESEND_API_KEY missing";
  if (key) {
    const file = `Assessment results - ${name || email} - ${usd(total)}.json`.replace(/[^\w.$ -]+/g, "_");
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: [to], ...(ccEnv && ccEnv.toLowerCase() !== "off" ? { cc: [ccEnv] } : {}),
        reply_to: email,
        subject: `Assessment results · ${usd(total)} · ${name || email}`,
        html: mailHtml(r),
        attachments: [{ filename: file, content: b64(JSON.stringify(r, null, 1)) }],
      }),
    }).catch((e) => null);
    ok = !!resp && resp.ok;
    err = ok ? null : (resp ? (await resp.text()).slice(0, 500) : "network error");
  }
  if (row) await db.from("result_mails").update({ status: ok ? "sent" : "failed", error: err }).eq("id", row.id);
  return ok ? json({ ok: true, sent: true }) : json({ ok: false, error: "send_failed" }, 502);
});
