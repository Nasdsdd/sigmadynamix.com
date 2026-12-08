-- Sigma Dynamix · journal des mails de résultats (fonction send-results)
-- À lancer une fois dans Supabase > SQL Editor.
create table if not exists public.result_mails (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  email       text not null,
  name        text,
  build       text,
  usd         numeric,
  token       text,
  ip          text,
  status      text,          -- sent / failed
  error       text
);
create index if not exists result_mails_email_idx on public.result_mails (email, created_at desc);
-- RLS activé sans règle : seule la fonction send-results (clé service) peut lire et écrire.
alter table public.result_mails enable row level security;

-- Suivi des derniers envois
-- select to_char(created_at at time zone 'Europe/Paris','DD/MM HH24:MI') as envoye,
--        name, email, build, usd, status, error
-- from public.result_mails order by created_at desc limit 20;
