-- Sigma Dynamix · table de la liste d'attente (bouton « Join the waitlist »)
-- À lancer dans Supabase > SQL Editor. Le script est rejouable sans risque.

create table if not exists public.waitlist (
  id            bigserial primary key,
  created_at    timestamptz not null default now(),
  email         text not null,
  source        text,           -- page d'ou vient l'inscription
  ip            text,
  ua            text,
  email_status  text,           -- sent / failed
  email_error   text
);

-- v2 (13/12/2026) : double validation et dedoublonnage
alter table public.waitlist add column if not exists email_norm    text;        -- adresse normalisee, sert de cle unique
alter table public.waitlist add column if not exists confirm_token text;        -- jeton du lien de validation
alter table public.waitlist add column if not exists confirmed_at  timestamptz; -- date du clic sur le lien
alter table public.waitlist add column if not exists blocked_by    text;        -- rejet silencieux : honeypot / too_fast / ip_hour / ip_day

create index if not exists waitlist_email_idx   on public.waitlist (email, created_at desc);
create index if not exists waitlist_ip_idx      on public.waitlist (ip, created_at desc);
create index if not exists waitlist_token_idx   on public.waitlist (confirm_token);
-- une seule ligne active par adresse normalisee (les lignes rejetees ne comptent pas)
create unique index if not exists waitlist_norm_uq
  on public.waitlist (email_norm) where blocked_by is null;

-- reprise des lignes existantes : normalisation et validation retroactive
update public.waitlist
set email_norm = lower(trim(email))
where email_norm is null;

-- les inscriptions d'avant le double opt-in sont considerees comme validees,
-- sauf les doublons : on ne garde que la premiere ligne de chaque adresse.
update public.waitlist w
set confirmed_at = coalesce(confirmed_at, created_at)
where confirmed_at is null
  and w.id = (select min(x.id) from public.waitlist x where x.email_norm = w.email_norm);

update public.waitlist w
set blocked_by = 'doublon_historique'
where blocked_by is null
  and confirmed_at is null
  and exists (select 1 from public.waitlist x
              where x.email_norm = w.email_norm and x.id < w.id);

-- RLS activé sans règle : seule la fonction waitlist (clé service) peut lire et écrire.
alter table public.waitlist enable row level security;


-- ───────────────────────────── REQUÊTES UTILES ─────────────────────────────

-- Liste des adresses à inviter à la réouverture : validées uniquement, sans doublon
-- select email from public.waitlist
-- where confirmed_at is not null and blocked_by is null
-- order by created_at;

-- Suivi des dernières inscriptions, avec leur état
-- select to_char(created_at at time zone 'Europe/Paris','DD/MM HH24:MI') as inscrit,
--        email, source, email_status,
--        case when blocked_by is not null then 'rejete : ' || blocked_by
--             when confirmed_at is not null then 'valide'
--             else 'en attente de validation' end as etat
-- from public.waitlist order by created_at desc limit 50;

-- Rejets des dernières 24 h, par motif
-- select blocked_by, count(*) from public.waitlist
-- where blocked_by is not null and created_at > now() - interval '24 hours'
-- group by 1 order by 2 desc;

-- Purge des inscriptions jamais validées au bout de 48 h (à lancer à la main
-- ou via pg_cron, voir INSTALLATION_waitlist.txt)
-- delete from public.waitlist
-- where confirmed_at is null and blocked_by is null
--   and created_at < now() - interval '48 hours';
