-- Sigma Dynamix · relances du lien d'assessment
-- À lancer une fois dans Supabase > SQL Editor.

alter table public.leads add column if not exists reminders_sent  int  not null default 0;
alter table public.leads add column if not exists last_reminder_at timestamptz;
alter table public.leads add column if not exists reminder_stop   boolean not null default false;

create index if not exists leads_reminder_idx
  on public.leads (reminder_stop, reminders_sent, created_at desc);

-- Suivi des relances
-- select to_char(l.created_at at time zone 'Europe/Paris','DD/MM HH24:MI') as candidature,
--        l.name, l.email, l.country, l.reminders_sent,
--        to_char(l.last_reminder_at at time zone 'Europe/Paris','DD/MM HH24:MI') as derniere_relance,
--        exists(select 1 from public.result_mails r where lower(r.email) = lower(l.email)) as test_termine
-- from public.leads l
-- where l.email_status = 'sent'
-- order by l.created_at desc;

-- Pour exclure quelqu'un des relances :
-- update public.leads set reminder_stop = true where lower(email) = lower('adresse@exemple.com');
