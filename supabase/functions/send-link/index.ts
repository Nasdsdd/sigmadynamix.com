// Sigma Dynamix · fonction send-link
// Reçoit le formulaire de l'assessment, enregistre le contact dans public.leads,
// envoie au candidat son lien personnel par mail (Resend), et prévient l'équipe (un seul mail).
// En ouvrant le lien, le candidat arrive directement sur la suite du parcours (FAQ, démo, test).
// Secrets attendus : RESEND_API_KEY, MAIL_FROM (facultatif), NOTIFY_EMAIL (facultatif :
// adresse de l'équipe, support@sigmadynamix.com par défaut ; « off » pour ne rien recevoir).
// v2 (04/11) : la copie à l'équipe part par défaut. La page n'envoie plus sa copie FormSubmit
// que si celle-ci a échoué (réponse notified:false), il n'y a donc jamais de doublon.
// À déployer SANS vérification JWT (la page appelle avec la clé publique dans l'URL).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Seuls les liens personnels vers la page d'évaluation du site sont acceptés (pas de relais de spam).
const LINK_PREFIXES = [
  "https://sigmadynamix.com/assessment/?k=",
  "https://www.sigmadynamix.com/assessment/?k=",
];
function decodeK(link: string): Record<string, unknown> | null {
  try {
    const k = new URL(link).searchParams.get("k") || "";
    const p = k.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(p + "===".slice((p.length + 3) % 4));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/* ── Gabarit commun des mails ─────────────────────────────────────────────
   Un seul rendu, le bleu nuit de la marque, en theme clair comme en sombre.
   Trois verrous pour que les clients ne repeignent pas les couleurs :
     · color-scheme dark : Apple Mail, iOS et Gmail savent que le mail est
       deja sombre et n'inversent rien ;
     · chaque fond est pose deux fois, en attribut bgcolor et en style, ce
       qui survit aux reecritures les plus agressives ;
     · les selecteurs [data-ogsc] et [data-ogsb] remettent les couleurs
       d'origine dans Outlook en mode sombre, qui ignore le reste.
   Le logo est pose sur une pastille foncee et renvoie vers le site.        */
type Mail = {
  kicker: string;                       // ligne sous SIGMA DYNAMIX
  title: string;                        // deja echappe
  lead: string;                         // deja echappe
  cta?: { label: string; url: string }; // bouton principal
  rows?: string[];                      // lignes de la liste
  note?: string;                        // texte sous le bouton
  foot?: string;                        // mention finale avant le pied
};

const SITE = "https://sigmadynamix.com";
const LOGO = SITE + "/assets/logo-email.png";
/* Fonds poses aussi en image : les clients qui repeignent les couleurs
   (nouvel Outlook en mode sombre) ne touchent pas aux images de fond.  */
const BG_VOID  = SITE + "/assets/mail-bg-void.png";
const BG_PANEL = SITE + "/assets/mail-bg-panel.png";
const BG_CHIP  = SITE + "/assets/mail-bg-chip.png";

function shell(m: Mail) {
  const rows = (m.rows || []).map((r, i, a) =>
    `<tr><td class="sd-li" style="padding:${i === 0 ? "14px" : "4px"} 0 ${i === a.length - 1 ? "14px" : "4px"};font:14px/1.6 Arial,Helvetica,sans-serif;color:#E9EEF8">${r}</td></tr>`).join("");
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<style>
  :root { color-scheme: dark; supported-color-schemes: dark; }
  /* Outlook en mode sombre : on remet le bleu nuit et les textes clairs */
  [data-ogsc] .sd-bg,   [data-ogsb] .sd-bg   { background:#080C17 !important; }
  [data-ogsc] .sd-card, [data-ogsb] .sd-card { background:#0F1728 !important; border-color:#22304A !important; }
  [data-ogsc] .sd-chip, [data-ogsb] .sd-chip { background:#0B1223 !important; }
  [data-ogsc] .sd-btn,  [data-ogsb] .sd-btn  { background:#0060F8 !important; }
  [data-ogsc] .sd-h1, [data-ogsc] .sd-li, [data-ogsc] .sd-name { color:#E9EEF8 !important; }
  [data-ogsc] .sd-tx   { color:#93A2BD !important; }
  [data-ogsc] .sd-ft   { color:#6B7A95 !important; }
  [data-ogsc] .sd-a    { color:#4F8CFF !important; }
  [data-ogsc] .sd-kick { color:#4F8CFF !important; }
  [data-ogsc] .sd-rule { border-color:#22304A !important; }
  [data-ogsc] .sd-btn a { color:#ffffff !important; }
</style>
</head>
<body class="sd-bg" style="margin:0;padding:0;background:#080C17">
<table role="presentation" class="sd-bg" width="100%" cellpadding="0" cellspacing="0" bgcolor="#080C17" background="${BG_VOID}" style="background:#080C17 url('${BG_VOID}') repeat;padding:32px 12px">
<tr><td align="center">
<table role="presentation" class="sd-card" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0F1728" background="${BG_PANEL}" style="max-width:560px;background:#0F1728 url('${BG_PANEL}') repeat;border:1px solid #22304A;border-radius:14px">
<tr><td style="padding:28px 32px 0">
  <a href="${SITE}" style="text-decoration:none">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td class="sd-chip" width="44" height="44" align="center" valign="middle" bgcolor="#0B1223" background="${BG_CHIP}" style="width:44px;height:44px;background:#0B1223 url('${BG_CHIP}') repeat;border-radius:10px">
        <img src="${LOGO}" width="21" height="23" alt="Sigma Dynamix" style="display:block;border:0;outline:none">
      </td>
      <td style="padding-left:13px">
        <div class="sd-name" style="font:700 15px/1.15 Arial,Helvetica,sans-serif;letter-spacing:.07em;color:#E9EEF8">SIGMA DYNAMIX</div>
        <div class="sd-kick" style="margin-top:5px;font:600 10.5px/1 'Courier New',Courier,monospace;letter-spacing:.2em;color:#4F8CFF">${m.kicker}</div>
      </td>
    </tr></table>
  </a>
</td></tr>
<tr><td style="padding:26px 32px 8px;font-family:Arial,Helvetica,sans-serif">
<h1 class="sd-h1" style="margin:0 0 14px;font:600 23px/1.3 Arial,Helvetica,sans-serif;color:#E9EEF8">${m.title}</h1>
<p class="sd-tx" style="margin:0 0 22px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#93A2BD">${m.lead}</p>
${m.cta ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td class="sd-btn" bgcolor="#0060F8" style="border-radius:10px;background:#0060F8">
<a href="${m.cta.url}" style="display:inline-block;padding:14px 26px;font:600 15px Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none">${m.cta.label}</a>
</td></tr></table>` : ""}
${rows ? `<table role="presentation" class="sd-rule" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 8px;border-top:1px solid #22304A">${rows}</table>` : ""}
${m.note ? `<p class="sd-tx" style="margin:0 0 8px;font:13px/1.6 Arial,Helvetica,sans-serif;color:#93A2BD">${m.note}</p>` : ""}
${m.foot ? `<p class="sd-ft" style="margin:14px 0 0;font:13px/1.6 Arial,Helvetica,sans-serif;color:#6B7A95">${m.foot}</p>` : ""}
</td></tr>
<tr><td class="sd-ft sd-rule" style="padding:18px 32px 28px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#6B7A95;border-top:1px solid #22304A">
More about the desk, the Terminal and how we work: <a class="sd-a" href="${SITE}" style="color:#4F8CFF;text-decoration:none">sigmadynamix.com</a><br>
Sigma Dynamix &middot; Questions? Just reply to this email or write to support@sigmadynamix.com
</td></tr>
</table></td></tr></table></body></html>`;
}
function mailHtml(first: string, link: string) {
  const L = esc(link);
  return shell({
    kicker: "OPERATOR ASSESSMENT",
    title : `Hi ${esc(first) || "there"}, here is your assessment link`,
    lead  : "Thanks for applying. The next step is a live market simulation: you trade real NQ futures replays with our signals, exactly as our operators do. Open it on your computer: your answers are saved in the link, you go straight to the next step.",
    cta   : { label: "Start the assessment &rarr;", url: L },
    rows  : [
      "&#9201;&nbsp; About <b>30 minutes</b>, in one sitting",
      "&#128187;&nbsp; On a <b>desktop or laptop computer</b> (not a phone)",
      "&#128176;&nbsp; Free: you never pay anything, now or later",
    ],
    note  : `Button not working? Copy this link into your browser:<br><a class="sd-a" href="${L}" style="color:#0060F8;word-break:break-all">${L}</a>`,
  });
}

const mailText = (first: string, link: string, email: string) =>
  `Hi ${first || "there"},\n\nThanks for applying to Sigma Dynamix. Here is your personal link to the live trading simulation:\n\n${link}\n\n` +
  `Open it on your computer: your answers are saved in the link, you go straight to the next step.\n\n` +
  `- About 30 minutes, in one sitting\n- On a desktop or laptop computer (not a phone)\n- Free: you never pay anything\n\n` +
  `More about the desk, the Terminal and how we work: https://sigmadynamix.com\n\n` +
  `Questions? Reply to this email or write to support@sigmadynamix.com\n\nSigma Dynamix`;

async function sendMail(key: string, msg: Record<string, unknown>) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(msg),
  });
  return { ok: r.ok, err: r.ok ? null : (await r.text()).slice(0, 500) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);

  let b: Record<string, any>;
  try { b = JSON.parse(await req.text()); } catch { return json({ ok: false, error: "bad_json" }, 400); }

  const email = String(b.email || "").trim().toLowerCase();
  const first = String(b.first || "").trim().slice(0, 60);
  const name = String(b.name || "").trim().slice(0, 120);
  const country = String(b.country || "").trim().slice(0, 80);
  const link = String(b.link || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json({ ok: false, error: "bad_email" }, 400);
  if (link.length > 2000 || !LINK_PREFIXES.some((p) => link.startsWith(p))) return json({ ok: false, error: "bad_link" }, 400);
  const k = decodeK(link);
  if (!k || String(k.e || "").toLowerCase() !== email) return json({ ok: false, error: "bad_link" }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;

  // anti-abus : 3 envois par adresse sur 24 h, 20 par adresse IP sur 1 h
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const { count } = await db.from("leads").select("id", { count: "exact", head: true })
    .eq("email", email).gte("created_at", since).in("email_status", ["sent", "failed"]);
  if ((count ?? 0) >= 3) return json({ ok: false, error: "rate_limited" }, 429);
  if (ip) {
    const { count: byIp } = await db.from("leads").select("id", { count: "exact", head: true })
      .eq("ip", ip).gte("created_at", new Date(Date.now() - 3600e3).toISOString());
    if ((byIp ?? 0) >= 20) return json({ ok: false, error: "rate_limited" }, 429);
  }

  const score = Number.isFinite(+b.score) ? Math.round(+b.score) : null;
  const { data: lead, error: insErr } = await db.from("leads").insert({
    name, email, country, score,
    answers: Array.isArray(b.answers) ? b.answers.slice(0, 30) : null,
    link,
    ip,
    ua: (req.headers.get("user-agent") || "").slice(0, 300),
  }).select("id").single();
  if (insErr) console.error("leads insert:", insErr.message);

  const key = Deno.env.get("RESEND_API_KEY") || "";
  const from = Deno.env.get("MAIL_FROM") || "Sigma Dynamix <recruitment@sigmadynamix.com>";
  let res = { ok: false, err: "RESEND_API_KEY missing" as string | null };
  if (key) {
    res = await sendMail(key, {
      from, to: [email], reply_to: "support@sigmadynamix.com",
      subject: "Your Sigma Dynamix assessment link",
      html: mailHtml(first, link), text: mailText(first, link, email),
    });
  }
  if (lead) await db.from("leads").update({ email_status: res.ok ? "sent" : "failed", email_error: res.err }).eq("id", lead.id);

  // copie à l'équipe : un seul mail par contact, avec ses réponses et son lien
  const notify = (Deno.env.get("NOTIFY_EMAIL") || "support@sigmadynamix.com").trim();
  let notified = false;
  if (key && notify && notify.toLowerCase() !== "off") {
    const rows = Array.isArray(b.answers)
      ? b.answers.map((a: any) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee;color:#555">${esc(a.q)}</td>`
          + `<td style="padding:6px 10px;border-bottom:1px solid #eee"><b>${esc(a.answer)}</b>${a.points !== undefined ? " (" + esc(a.points) + " pts)" : ""}</td></tr>`).join("")
      : "";
    const r = await sendMail(key, {
      from, to: [notify], reply_to: email,
      subject: `New lead: ${name || email} (${country || "?"}) · score ${score ?? "?"}`,
      html: `<div style="font:14px/1.5 Arial,Helvetica,sans-serif;color:#111">`
        + `<p><b>${esc(name)}</b> &lt;${esc(email)}&gt; · ${esc(country) || "?"} · screening score <b>${esc(score ?? "?")}</b></p>`
        + `<p>Link email to the candidate: <b>${res.ok ? "sent" : "FAILED " + esc(res.err)}</b></p>`
        + `<p>Personal link: <a href="${esc(link)}">${esc(link)}</a></p>`
        + `<table style="border-collapse:collapse;font-size:13px">${rows}</table></div>`,
      text: `${name} <${email}>\nCountry: ${country}\nScore: ${score}\nLink email: ${res.ok ? "sent" : "FAILED " + res.err}\nLink: ${link}\n\n` +
        (Array.isArray(b.answers) ? b.answers.map((a: any) => `${a.q} => ${a.answer}`).join("\n") : ""),
    }).catch((e) => ({ ok: false, err: String(e) }));
    notified = r.ok;
    if (!r.ok) console.error("notify:", r.err);
  }

  return res.ok ? json({ ok: true, sent: true, notified }) : json({ ok: false, error: "send_failed", notified }, 502);
});
