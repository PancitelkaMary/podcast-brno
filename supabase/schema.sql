-- =====================================================================
-- Podcast z Brna – databáza Supabase
-- Vložte celý tento súbor do SQL Editora v Supabase a kliknite na Run.
-- Skript môžete spustiť aj opakovane, nič sa nezduplikuje.
-- =====================================================================

-- ---------- Tabuľky ----------
create table if not exists kody (
  kod   text primary key,
  rola  text not null check (rola in ('ziak','ucitel'))
);

create table if not exists prihlasenia (
  kod       text primary key references kody(kod) on delete cascade,
  tema      int check (tema between 1 and 12),
  prve      timestamptz not null default now(),
  posledna  timestamptz not null default now()
);

create table if not exists odpovede (
  tema     int  not null check (tema between 1 and 12),
  kluc     text not null,
  otazka   text not null default '',
  odpoved  text not null default '',
  kod      text not null references kody(kod) on delete cascade,
  cas      bigint not null,
  primary key (tema, kluc)
);

create table if not exists nahravky (
  id     uuid primary key default gen_random_uuid(),
  tema   int  not null check (tema between 1 and 12),
  kod    text not null references kody(kod) on delete cascade,
  nazov  text not null,
  cesta  text not null,
  cas    timestamptz not null default now()
);

-- Priamy prístup k tabuľkám je zakázaný. Aplikácia pracuje len cez funkcie nižšie,
-- ktoré vždy overia kód. Vy vidíte všetko v Supabase v časti Table Editor.
alter table kody        enable row level security;
alter table prihlasenia enable row level security;
alter table odpovede    enable row level security;
alter table nahravky    enable row level security;

-- ---------- Kódy ----------
-- Kódy žiakov a učiteľky NIE SÚ v tomto verejnom súbore.
-- Vložte ich samostatným súborom kody.sql, ktorý máte len vy.

-- ---------- Funkcie pre aplikáciu ----------
create or replace function prihlas(p_kod text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text; t int;
begin
  select rola into r from kody where kod = upper(trim(p_kod));
  if r is null then return jsonb_build_object('ok', false); end if;
  if r = 'ziak' then
    insert into prihlasenia(kod) values (upper(trim(p_kod)))
      on conflict (kod) do update set posledna = now()
      returning tema into t;
  end if;
  return jsonb_build_object('ok', true, 'rola', r, 'tema', t);
end $$;

create or replace function nastav_temu(p_kod text, p_tema int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from kody where kod = p_kod and rola = 'ziak') then raise exception 'Neznámy kód'; end if;
  insert into prihlasenia(kod, tema) values (p_kod, p_tema)
    on conflict (kod) do update set tema = p_tema, posledna = now();
end $$;

create or replace function uloz(p_kod text, p_polozky jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare it jsonb;
begin
  if not exists (select 1 from kody where kod = p_kod and rola = 'ziak') then raise exception 'Neznámy kód'; end if;
  for it in select * from jsonb_array_elements(p_polozky) loop
    if it->>'k' = '_topic' then
      perform nastav_temu(p_kod, (it->>'tp')::int);
    else
      insert into odpovede(tema, kluc, otazka, odpoved, kod, cas)
      values ((it->>'tp')::int, left(it->>'k', 80), left(coalesce(it->>'q',''), 500),
              left(coalesce(it->>'v',''), 20000), p_kod, (it->>'t')::bigint)
      on conflict (tema, kluc) do update
        set odpoved = excluded.odpoved, otazka = excluded.otazka, kod = excluded.kod, cas = excluded.cas
        where odpovede.cas <= excluded.cas;
    end if;
  end loop;
  update prihlasenia set posledna = now() where kod = p_kod;
end $$;

create or replace function nacitaj(p_kod text, p_tema int) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from kody where kod = p_kod and rola = 'ziak') then raise exception 'Neznámy kód'; end if;
  return coalesce((select jsonb_object_agg(kluc, jsonb_build_object('v', odpoved, 't', cas, 'by', kod))
                   from odpovede where tema = p_tema), '{}'::jsonb);
end $$;

create or replace function pridaj_nahravku(p_kod text, p_tema int, p_nazov text, p_cesta text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from kody where kod = p_kod and rola = 'ziak') then raise exception 'Neznámy kód'; end if;
  insert into nahravky(tema, kod, nazov, cesta) values (p_tema, p_kod, left(p_nazov, 200), p_cesta);
end $$;

create or replace function prehlad(p_kod text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from kody where kod = p_kod and rola = 'ucitel') then raise exception 'Nesprávny kód'; end if;
  return jsonb_build_object(
    'answers', coalesce((select jsonb_agg(jsonb_build_object('topic',tema,'k',kluc,'q',otazka,'v',odpoved,'by',kod,'t',cas)) from odpovede), '[]'),
    'logins',  coalesce((select jsonb_agg(jsonb_build_object('code',kod,'topic',tema)) from prihlasenia), '[]'),
    'audio',   coalesce((select jsonb_agg(jsonb_build_object('topic',tema,'code',kod,'name',nazov,'path',cesta) order by cas) from nahravky), '[]'));
end $$;

revoke all on function prihlas(text), nastav_temu(text,int), uloz(text,jsonb), nacitaj(text,int),
  pridaj_nahravku(text,int,text,text), prehlad(text) from public;
grant execute on function prihlas(text), nastav_temu(text,int), uloz(text,jsonb), nacitaj(text,int),
  pridaj_nahravku(text,int,text,text), prehlad(text) to anon, authenticated;

-- ---------- Úložisko nahrávok ----------
-- Žiaci môžu nahrávky len pridávať. Názvy súborov sú náhodné,
-- odkazy na ne vidíte len vy v učiteľskom prehľade.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nahravky', 'nahravky', true, 26214400, array['audio/webm','audio/mp4','audio/mpeg','audio/ogg','audio/aac','audio/x-m4a'])
on conflict (id) do nothing;

drop policy if exists "ziaci pridavaju nahravky" on storage.objects;
create policy "ziaci pridavaju nahravky" on storage.objects
  for insert to anon with check (bucket_id = 'nahravky');
