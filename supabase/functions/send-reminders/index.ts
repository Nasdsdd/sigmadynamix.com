// Sigma Dynamix · fonction send-reminders
// Relance les candidats qui ont reçu leur lien d'assessment mais n'ont jamais passé le test.
// Deux rappels maximum : +4 h et +24 h après la candidature, puis plus rien.
// Un candidat qui a terminé son test (ligne dans public.result_mails) n'est jamais relancé.
//
// Secrets attendus : RESEND_API_KEY, CRON_SECRET, MAIL_FROM (facultatif).
// À déployer SANS vérification JWT. L'appel exige l'en-tête x-cron-secret.
// Appel horaire par pg_cron — voir INSTALLATION_send-reminders.txt
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/* Les deux relances. L'ordre compte : index 0 = premier rappel. */
const STEPS = [
  {
    subject: "Your Sigma Dynamix assessment link is ready",
    lead: "You applied to Sigma Dynamix and your assessment link is still open. It takes about 30 minutes, in one sitting, on a computer.",
    cta: "Open the assessment →",
    foot: "",
  },
  {
    subject: "Last reminder — your assessment link",
    lead: "Your link is still open. The assessment is a live market replay: you trade real NQ futures sessions with our signals, exactly as our operators do. About 30 minutes, on a computer. This is the last reminder we'll send.",
    cta: "Open the assessment →",
    foot: "If you'd rather not hear from us, just reply to this email and we'll remove you.",
  },
];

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
function mailHtml(first: string, link: string, s: typeof STEPS[number]) {
  const L = esc(link);
  return shell({
    kicker: "OPERATOR ASSESSMENT",
    title : `Hi ${esc(first) || "there"}, your link is still waiting`,
    lead  : esc(s.lead),
    cta   : { label: esc(s.cta), url: L },
    rows  : [
      "&#9201;&nbsp; About <b>30 minutes</b>, in one sitting",
      "&#128187;&nbsp; On a <b>desktop or laptop computer</b> (not a phone)",
    ],
    note  : `Button not working? Copy this link into your browser:<br><a class="sd-a" href="${L}" style="color:#0060F8;word-break:break-all">${L}</a>`,
    foot  : s.foot ? esc(s.foot) : "",
  });
}

const mailText = (first: string, link: string, s: typeof STEPS[number]) =>
  `Hi ${first || "there"},\n\n${s.lead}\n\n${link}\n\n` +
  `- About 30 minutes, in one sitting\n- On a desktop or laptop computer (not a phone)\n\n` +
  (s.foot ? s.foot + "\n\n" : "") +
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

/* Délais, en heures, depuis la candidature pour chaque rappel. */
const DUE_HOURS = [4, 24];
/* On ne relance jamais une candidature plus vieille que ça : évite de réveiller
   d'anciens contacts le jour où la fonction est installée. */
const MAX_AGE_DAYS = 14;

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET") || "";
  if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ ok: false, error: "forbidden" }, 403);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const key = Deno.env.get("RESEND_API_KEY") || "";
  const from = Deno.env.get("MAIL_FROM") || "Sigma Dynamix <recruitment@sigmadynamix.com>";
  if (!key) return json({ ok: false, error: "RESEND_API_KEY missing" }, 500);

  const dry = new URL(req.url).searchParams.get("dry") === "1";
  const floor = new Date(Date.now() - MAX_AGE_DAYS * 864e5).toISOString();

  const { data: leads, error } = await db.from("leads")
    .select("id, created_at, name, email, link, reminders_sent, last_reminder_at")
    .eq("email_status", "sent").eq("reminder_stop", false)
    .lt("reminders_sent", STEPS.length).gte("created_at", floor)
    .order("created_at", { ascending: false }).limit(500);
  if (error) return json({ ok: false, error: error.message }, 500);

  /* Qui a déjà terminé son test : une ligne dans result_mails suffit. */
  const { data: done } = await db.from("result_mails").select("email").gte("created_at", floor).limit(2000);
  const finished = new Set((done || []).map((r: any) => String(r.email || "").toLowerCase()));

  const seen = new Set<string>();       // une seule relance par adresse et par tour
  const out = { considered: leads?.length ?? 0, sent: 0, skipped: 0, failed: 0, dry, details: [] as any[] };

  for (const l of leads || []) {
    const mail = String(l.email || "").toLowerCase();
    if (!mail || seen.has(mail) || finished.has(mail)) { out.skipped++; continue; }

    const step = l.reminders_sent ?? 0;
    const dueAt = new Date(new Date(l.created_at).getTime() + DUE_HOURS[step] * 3600e3);
    if (dueAt > new Date()) { out.skipped++; continue; }
    /* jamais deux relances à moins de 3 h d'intervalle pour la même personne */
    if (l.last_reminder_at && Date.now() - new Date(l.last_reminder_at).getTime() < 3 * 3600e3) { out.skipped++; continue; }
    if (!String(l.link || "").startsWith("https://sigmadynamix.com/assessment/?k=")) { out.skipped++; continue; }

    seen.add(mail);
    const s = STEPS[step];
    const first = String(l.name || "").trim().split(/\s+/)[0] || "";

    if (dry) { out.details.push({ email: mail, step: step + 1, subject: s.subject }); out.sent++; continue; }

    const r = await sendMail(key, {
      from, to: [l.email], reply_to: "support@sigmadynamix.com",
      subject: s.subject, html: mailHtml(first, l.link, s), text: mailText(first, l.link, s),
    });
    if (r.ok) {
      await db.from("leads").update({ reminders_sent: step + 1, last_reminder_at: new Date().toISOString() }).eq("id", l.id);
      out.sent++;
    } else {
      console.error("reminder:", mail, r.err);
      out.failed++;
    }
  }
  return json({ ok: true, ...out });
});
