-- Sigma Dynamix · table de la liste d'attente (bouton « Join the waitlist »)
-- À lancer une fois dans Supabase > SQL Editor.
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
create index if not exists waitlist_email_idx on public.waitlist (email, created_at desc);
-- RLS activé sans règle : seule la fonction waitlist (clé service) peut lire et écrire.
alter table public.waitlist enable row level security;

-- Suivi : qui attend la prochaine campagne
-- select to_char(created_at at time zone 'Europe/Paris','DD/MM HH24:MI') as inscrit,
--        email, source, email_status, email_error
-- from public.waitlist order by created_at desc;

-- Liste des adresses a inviter a la reouverture, sans doublon
-- select distinct email from public.waitlist order by email;
