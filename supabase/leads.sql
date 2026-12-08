-- Sigma Dynamix · table des contacts du formulaire « Send me the link »
-- À lancer une fois dans Supabase > SQL Editor.
create table if not exists public.leads (
  id            bigserial primary key,
  created_at    timestamptz not null default now(),
  name          text,
  email         text not null,
  country       text,
  score         int,
  answers       jsonb,
  link          text,
  ip            text,
  ua            text,
  email_status  text,          -- sent / failed
  email_error   text
);
create index if not exists leads_email_idx on public.leads (email, created_at desc);
-- RLS activé sans règle : seule la fonction send-link (clé service) peut lire et écrire.
alter table public.leads enable row level security;

-- Suivi : qui a reçu le lien, et où en est son test
-- select to_char(l.created_at at time zone 'Europe/Paris','DD/MM HH24:MI') as recu,
--        l.name, l.email, l.country, l.score, l.email_status,
--        (select i.status from public.invites i
--          where i.candidate_email = l.email and i.status <> 'void'
--          order by i.created_at desc limit 1) as test
-- from public.leads l order by l.created_at desc;
