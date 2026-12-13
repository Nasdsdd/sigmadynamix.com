// Sigma Dynamix · fonction waitlist (v2, 13/12/2026)
// Reçoit une adresse depuis le bouton « Join the waitlist » du site (accueil et
// page d'assessment fermée) et, après validation par la personne elle-même,
// l'inscrit dans public.waitlist et prévient l'équipe.
//
// Protections contre les robots, dans l'ordre où elles s'appliquent :
//   1. champ piège « company_website » : rempli = robot ;
//   2. temps de remplissage : moins de MIN_FILL_MS = robot ;
//   3. limites par adresse IP : MAX_IP_HOUR par heure, MAX_IP_DAY par jour ;
//   4. dédoublonnage sur l'adresse normalisée (minuscules, points et +suffixe
//      retirés chez Gmail) : une adresse ne peut s'inscrire qu'une fois ;
//   5. double validation : le mail envoyé ne contient qu'un lien à cliquer.
//      Tant qu'il n'est pas cliqué, rien n'entre dans la liste et l'équipe
//      n'est pas prévenue. Une personne inscrite à son insu reçoit donc un
//      seul message et n'est jamais recontactée.
// Un rejet répond toujours « succès » au navigateur, pour ne rien apprendre au
// robot, et laisse une trace dans la colonne blocked_by.
//
// Secrets attendus : RESEND_API_KEY, MAIL_FROM (facultatif), NOTIFY_EMAIL (facultatif :
// adresse de l'équipe, support@sigmadynamix.com par défaut ; « off » pour ne rien recevoir).
// À déployer SANS vérification JWT (la page appelle avec la clé publique dans l'URL).
//
// Réglages : voir supabase/INSTALLATION_waitlist.txt pour désactiver une règle.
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

/* ── Gabarit commun des mails ─────────────────────────────────────────────
   Fond bleu nuit de la marque, textes clairs.
   Constat apres essais dans Outlook : selon le theme, il convertit le message,
   jette les fonds declares et garde sa propre surface grise. On ne peut pas
   l'en empecher. On choisit donc le pire cas le moins grave : des textes
   clairs restent lisibles sur son gris, alors que des textes sombres
   deviennent illisibles. D'ou le parti pris du fond sombre.
     · chaque fond est pose en bgcolor et en background-color, jamais en
       raccourci « background », qu'Outlook supprime plus volontiers ;
     · [data-ogsc] et [data-ogsb] remettent les couleurs dans Outlook web ;
     · le logo porte son propre fond fonce dans le fichier image, il ne
       depend donc d'aucune couleur declaree.                               */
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

/* ── Réglages des protections ──────────────────────────────────────────────
   Mettre une valeur à 0 désactive la règle correspondante.                 */
const MIN_FILL_MS  = 3000;   // temps minimum entre l'ouverture du formulaire et l'envoi
const MAX_IP_HOUR  = 3;      // soumissions maximum par adresse IP et par heure
const MAX_IP_DAY   = 10;     // soumissions maximum par adresse IP et par jour
const CONFIRM_H    = 48;     // durée de validité du lien de validation, en heures
/* Adresses de test : ni dédoublonnage ni limite par IP. Les variantes
   avec un +suffixe sont acceptées (nicolas.atp+3@outlook.fr).              */
const ALLOW = ["nicolas.atp@outlook.fr"];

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
  [data-ogsc] .sd-bg,   [data-ogsb] .sd-bg   { background-color:#080C17 !important; }
  [data-ogsc] .sd-card, [data-ogsb] .sd-card { background-color:#0F1728 !important; border-color:#22304A !important; }
  [data-ogsc] .sd-btn,  [data-ogsb] .sd-btn  { background-color:#0060F8 !important; }
  [data-ogsc] .sd-h1, [data-ogsc] .sd-li, [data-ogsc] .sd-name { color:#E9EEF8 !important; }
  [data-ogsc] .sd-tx   { color:#93A2BD !important; }
  [data-ogsc] .sd-ft   { color:#8E9CB5 !important; }
  [data-ogsc] .sd-a, [data-ogsc] .sd-kick { color:#4F8CFF !important; }
  [data-ogsc] .sd-rule { border-color:#22304A !important; }
  [data-ogsc] .sd-btn a { color:#ffffff !important; }
</style>
</head>
<body class="sd-bg" style="margin:0;padding:0;background-color:#080C17">
<table role="presentation" class="sd-bg" width="100%" cellpadding="0" cellspacing="0" bgcolor="#080C17" style="background-color:#080C17;padding:32px 12px">
<tr><td align="center">
<table role="presentation" class="sd-card" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0F1728" style="max-width:560px;background-color:#0F1728;border:1px solid #22304A;border-radius:14px">
<tr><td style="padding:28px 32px 0">
  <a href="${SITE}" style="text-decoration:none">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td width="38" style="width:38px">
        <img src="${LOGO}" width="38" height="38" alt="Sigma Dynamix" style="display:block;border:0;outline:none;border-radius:9px">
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
<p class="sd-tx" style="margin:0 0 22px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#B6C3D8">${m.lead}</p>
${m.cta ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td class="sd-btn" bgcolor="#0060F8" style="border-radius:10px;background-color:#0060F8">
<a href="${m.cta.url}" style="display:inline-block;padding:14px 26px;font:600 15px Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none">${m.cta.label}</a>
</td></tr></table>` : ""}
${rows ? `<table role="presentation" class="sd-rule" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 8px;border-top:1px solid #22304A">${rows}</table>` : ""}
${m.note ? `<p class="sd-tx" style="margin:0 0 8px;font:13px/1.6 Arial,Helvetica,sans-serif;color:#B6C3D8">${m.note}</p>` : ""}
${m.foot ? `<p class="sd-ft" style="margin:14px 0 0;font:13px/1.6 Arial,Helvetica,sans-serif;color:#8E9CB5">${m.foot}</p>` : ""}
</td></tr>
<tr><td class="sd-ft sd-rule" style="padding:18px 32px 28px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#8E9CB5;border-top:1px solid #22304A">
More about the desk, the Terminal and how we work: <a class="sd-a" href="${SITE}" style="color:#4F8CFF;text-decoration:none">sigmadynamix.com</a><br>
Sigma Dynamix &middot; Questions? Just reply to this email or write to support@sigmadynamix.com
</td></tr>
</table></td></tr></table></body></html>`;
}
function mailHtml(link: string) {
  const L = esc(link);
  return shell({
    kicker: "FUTURES OPERATOR",
    title : "One click to join the waiting list",
    lead  : "Someone entered this address on sigmadynamix.com to be told when we next hire operators. "
          + "If that was you, confirm below. If it was not, ignore this email: nothing has been recorded, "
          + "and you will not hear from us again.",
    cta   : { label: "Confirm my email &rarr;", url: L },
    note  : `Button not working? Copy this link into your browser:<br><a class="sd-a" href="${L}" style="color:#4F8CFF;word-break:break-all">${L}</a>`,
    foot  : "This link is valid for 48 hours.",
  });
}
const mailText = (link: string) =>
  `One click to join the waiting list.\n\n` +
  `Someone entered this address on sigmadynamix.com to be told when we next hire operators. ` +
  `If that was you, confirm with the link below. If it was not, ignore this email: nothing has been ` +
  `recorded, and you will not hear from us again.\n\n${link}\n\n` +
  `This link is valid for 48 hours.\n\n` +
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

/* Adresse normalisee : minuscules, espaces retires ; chez Gmail les points du
   nom sont ignores et tout ce qui suit un + aussi, car ce sont des alias de la
   meme boite. Ailleurs, le +suffixe est conserve : il designe parfois une vraie
   adresse distincte.                                                        */
function normalize(email: string) {
  const [user, domain] = email.split("@");
  if (!user || !domain) return email;
  if (domain === "gmail.com" || domain === "googlemail.com")
    return user.split("+")[0].replace(/\./g, "") + "@gmail.com";
  return user + "@" + domain;
}
const isAllowed = (email: string) => {
  const [user, domain] = email.split("@");
  return ALLOW.includes((user || "").split("+")[0] + "@" + (domain || ""));
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);

  let b: Record<string, any>;
  try { b = JSON.parse(await req.text()); } catch { return json({ ok: false, error: "bad_json" }, 400); }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const key    = Deno.env.get("RESEND_API_KEY") || "";
  const from   = Deno.env.get("MAIL_FROM") || "Sigma Dynamix <recruitment@sigmadynamix.com>";
  const notify = (Deno.env.get("NOTIFY_EMAIL") || "support@sigmadynamix.com").trim();

  /* ══ 2e temps : la personne a clique sur le lien de validation ══════════ */
  if (b.confirm) {
    const token = String(b.confirm).trim();
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return json({ ok: false, error: "invalid" }, 400);

    const { data: row } = await db.from("waitlist")
      .select("id, email, source, created_at, confirmed_at, blocked_by")
      .eq("confirm_token", token).maybeSingle();
    if (!row || row.blocked_by) return json({ ok: false, error: "invalid" }, 404);
    if (row.confirmed_at) return json({ ok: true, already: true, email: row.email });
    if (Date.now() - new Date(row.created_at).getTime() > CONFIRM_H * 3600e3)
      return json({ ok: false, error: "expired" }, 410);

    await db.from("waitlist").update({ confirmed_at: new Date().toISOString() }).eq("id", row.id);

    /* l'equipe n'est prevenue qu'ici : une adresse inscrite a son insu ne
       genere jamais de notification.                                        */
    if (key && notify && notify.toLowerCase() !== "off") {
      await sendMail(key, {
        from, to: [notify], reply_to: row.email,
        subject: `Waiting list: ${row.email}`,
        html: `<div style="font:14px/1.5 Arial,Helvetica,sans-serif;color:#111">`
          + `<p>New person on the waiting list: <b>${esc(row.email)}</b></p>`
          + `<p>From: ${esc(row.source) || "?"}</p>`
          + `<p>Confirmed by clicking the link in the email.</p></div>`,
        text: `New person on the waiting list: ${row.email}\nFrom: ${row.source}\nConfirmed by clicking the link in the email.`,
      }).catch((e) => { console.error("notify:", String(e)); return { ok: false, err: String(e) }; });
    }
    return json({ ok: true, confirmed: true, email: row.email });
  }

  /* ══ 1er temps : quelqu'un soumet le formulaire ════════════════════════ */
  const email  = String(b.email || "").trim().toLowerCase();
  const source = String(b.source || "").trim().slice(0, 200);
  const trap   = String(b.company_website || "").trim();          // champ piege
  const spent  = Number(b.elapsed);                               // ms depuis l'ouverture
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200)
    return json({ ok: false, error: "bad_email" }, 400);

  const ip   = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;
  const ua   = (req.headers.get("user-agent") || "").slice(0, 300);
  const norm = normalize(email);
  const allowed = isAllowed(email);

  /* trace d'un rejet, puis reponse « succes » : le robot n'apprend rien */
  const reject = async (why: string) => {
    await db.from("waitlist").insert({ email, email_norm: norm, source, ip, ua, blocked_by: why });
    console.log("waitlist rejet:", why, email, ip);
    return json({ ok: true, stored: false });
  };

  if (trap) return await reject("honeypot");
  if (MIN_FILL_MS > 0 && (!Number.isFinite(spent) || spent < MIN_FILL_MS)) return await reject("too_fast");

  if (!allowed && ip) {
    const sinceH = new Date(Date.now() - 3600e3).toISOString();
    const { count: perHour } = await db.from("waitlist").select("id", { count: "exact", head: true })
      .eq("ip", ip).gte("created_at", sinceH);
    if (MAX_IP_HOUR > 0 && (perHour ?? 0) >= MAX_IP_HOUR) return await reject("ip_hour");

    const sinceD = new Date(Date.now() - 24 * 3600e3).toISOString();
    const { count: perDay } = await db.from("waitlist").select("id", { count: "exact", head: true })
      .eq("ip", ip).gte("created_at", sinceD);
    if (MAX_IP_DAY > 0 && (perDay ?? 0) >= MAX_IP_DAY) return await reject("ip_day");
  }

  /* dedoublonnage : une adresse deja inscrite, validee ou non, ne declenche
     plus rien. Cela absorbe aussi les envois rejoues par l'infrastructure. */
  if (!allowed) {
    const { data: deja } = await db.from("waitlist")
      .select("id, confirmed_at").eq("email_norm", norm).is("blocked_by", null).maybeSingle();
    if (deja) return json({ ok: true, already: true, confirmed: !!deja.confirmed_at });
  }

  const token = crypto.randomUUID().replace(/-/g, "") + Math.random().toString(36).slice(2, 10);
  const { data: row, error: insErr } = await db.from("waitlist")
    .insert({ email, email_norm: allowed ? email : norm, source, ip, ua, confirm_token: token })
    .select("id").single();
  if (insErr) {
    /* collision sur l'index unique : quelqu'un vient de s'inscrire en parallele */
    if (String(insErr.code) === "23505") return json({ ok: true, already: true });
    console.error("waitlist insert:", insErr.message);
    return json({ ok: false, error: "store_failed" }, 500);
  }

  const link = `${SITE}/waitlist/?t=${token}`;
  let res = { ok: false, err: "RESEND_API_KEY missing" as string | null };
  if (key) {
    res = await sendMail(key, {
      from, to: [email], reply_to: "support@sigmadynamix.com",
      subject: "Confirm your email to join the Sigma Dynamix waiting list",
      html: mailHtml(link), text: mailText(link),
    });
  }
  if (row) await db.from("waitlist")
    .update({ email_status: res.ok ? "sent" : "failed", email_error: res.err }).eq("id", row.id);

  /* la personne est enregistree mais pas encore sur la liste : elle doit cliquer */
  return json({ ok: true, pending: true, sent: res.ok });
});
