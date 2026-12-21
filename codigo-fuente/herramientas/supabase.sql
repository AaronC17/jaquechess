-- JaqueChess en línea: Elo y clasificación en Supabase.
-- Pégalo una vez en Supabase › SQL Editor › New query y pulsa Run. Se puede volver a ejecutar sin perder datos.
-- Las tablas quedan cerradas al público (RLS sin políticas): la página solo llama a estas funciones.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.jc_jugadores (
  id text primary key,
  token_hash text unique not null,
  nombre text not null default 'Invitado',
  pais text not null default '',
  av int,
  col int,
  ratings jsonb not null default '{}'::jsonb,
  creado timestamptz not null default now(),
  visto timestamptz not null default now()
);
create table if not exists public.jc_partidas (
  id text primary key,
  variante text not null,
  ritmo text not null,
  clave text not null,
  con_elo boolean not null default false,
  blancas text not null references public.jc_jugadores(id),
  negras text not null references public.jc_jugadores(id),
  res_blancas text,
  res_negras text,
  motivo text,
  jugadas text,
  aplicada boolean not null default false,
  ratings jsonb,
  creada timestamptz not null default now()
);
alter table public.jc_jugadores enable row level security;
alter table public.jc_partidas enable row level security;
revoke all on public.jc_jugadores, public.jc_partidas from anon, authenticated;

-- El identificador público sale del token secreto que guarda cada navegador.
create or replace function public.jc_id(p_token text) returns text
language sql immutable set search_path = public, extensions as $$
  select 'j' || left(encode(extensions.digest('casilla:' || p_token, 'sha256'), 'hex'), 12)
$$;

create or replace function public.jc_categoria(p_ritmo text) returns text
language sql immutable as $$
  select case
    when d < 180 then 'bala' when d < 480 then 'blitz' when d < 1500 then 'rapida' else 'clasica' end
  from (select split_part(p_ritmo, '+', 1)::int * 60 + 40 * split_part(p_ritmo, '+', 2)::int as d) x
$$;

create or replace function public.jc_hola(p_token text, p_nombre text, p_pais text, p_av int, p_col int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_id text; v_hash text; r public.jc_jugadores;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{16,80}$' then raise exception 'token'; end if;
  v_id := public.jc_id(p_token);
  v_hash := encode(extensions.digest('casilla:' || p_token, 'sha256'), 'hex');
  insert into public.jc_jugadores (id, token_hash) values (v_id, v_hash) on conflict (id) do nothing;
  update public.jc_jugadores set
    nombre = coalesce(nullif(left(trim(regexp_replace(coalesce(p_nombre, ''), '[\x00-\x1f<>]', '', 'g')), 20), ''), 'Invitado'),
    pais = left(trim(regexp_replace(coalesce(p_pais, ''), '[\x00-\x1f<>]', '', 'g')), 28),
    av = case when p_av between 0 and 6 then p_av else av end,
    col = case when p_col between 0 and 5 then p_col else col end,
    visto = now()
  where id = v_id returning * into r;
  return jsonb_build_object('id', r.id, 'nombre', r.nombre, 'ratings', r.ratings);
end $$;

-- Cada jugador anuncia la partida al empezar; solo vale si es uno de los dos.
create or replace function public.jc_iniciar(p_token text, p_id text, p_variante text, p_ritmo text, p_con_elo boolean, p_blancas text, p_negras text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare v_id text := public.jc_id(p_token);
begin
  if p_id !~ '^p[a-f0-9]{10}$' or p_ritmo !~ '^[0-9]{1,2}\+[0-9]{1,2}$' or p_variante !~ '^[a-z0-9]{3,20}$' then return false; end if;
  if v_id not in (p_blancas, p_negras) or p_blancas = p_negras then return false; end if;
  if not exists (select 1 from public.jc_jugadores where id = p_blancas) or not exists (select 1 from public.jc_jugadores where id = p_negras) then return false; end if;
  insert into public.jc_partidas (id, variante, ritmo, clave, con_elo, blancas, negras)
  values (p_id, p_variante, p_ritmo, p_variante || ':' || public.jc_categoria(p_ritmo), coalesce(p_con_elo, false), p_blancas, p_negras)
  on conflict (id) do nothing;
  return true;
end $$;

-- Cada jugador informa el resultado. El Elo cambia cuando los dos dicen lo mismo, o con un solo aviso
-- si la partida terminó por abandono (quien se fue no puede avisar). Mismo cálculo que servidor.js.
create or replace function public.jc_resultado(p_token text, p_id text, p_resultado text, p_motivo text, p_jugadas text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id text := public.jc_id(p_token); p public.jc_partidas; w public.jc_jugadores; b public.jc_jugadores;
  rw jsonb; rb jsonb; ew float8; sw float8; kw int; kb int; dw int; db int; v_out jsonb;
begin
  if p_resultado not in ('1-0', '0-1', '1/2-1/2') then return null; end if;
  select * into p from public.jc_partidas where id = p_id for update;
  if not found or v_id not in (p.blancas, p.negras) then return null; end if;
  if v_id = p.blancas then update public.jc_partidas set res_blancas = p_resultado where id = p_id;
  else update public.jc_partidas set res_negras = p_resultado where id = p_id; end if;
  update public.jc_partidas set motivo = coalesce(motivo, left(p_motivo, 20)), jugadas = coalesce(jugadas, left(p_jugadas, 8000)) where id = p_id;
  select * into p from public.jc_partidas where id = p_id;
  if p.con_elo and not p.aplicada and (
       (p.res_blancas is not null and p.res_blancas = p.res_negras)
    or (p_motivo = 'abandon' and (p.res_blancas is null or p.res_negras is null))
  ) then
    select * into w from public.jc_jugadores where id = p.blancas for update;
    select * into b from public.jc_jugadores where id = p.negras for update;
    rw := coalesce(w.ratings -> p.clave, '{"r":1500,"n":0,"w":0,"l":0,"d":0}'::jsonb);
    rb := coalesce(b.ratings -> p.clave, '{"r":1500,"n":0,"w":0,"l":0,"d":0}'::jsonb);
    ew := 1 / (1 + power(10, ((rb->>'r')::float8 - (rw->>'r')::float8) / 400));
    sw := case p_resultado when '1-0' then 1 when '0-1' then 0 else 0.5 end;
    kw := case when (rw->>'n')::int < 20 then 40 else 20 end;
    kb := case when (rb->>'n')::int < 20 then 40 else 20 end;
    dw := round(kw * (sw - ew)); db := round(kb * ((1 - sw) - (1 - ew)));
    rw := jsonb_build_object('r', (rw->>'r')::int + dw, 'n', (rw->>'n')::int + 1,
      'w', coalesce((rw->>'w')::int, 0) + (sw = 1)::int, 'l', coalesce((rw->>'l')::int, 0) + (sw = 0)::int, 'd', coalesce((rw->>'d')::int, 0) + (sw = 0.5)::int);
    rb := jsonb_build_object('r', (rb->>'r')::int + db, 'n', (rb->>'n')::int + 1,
      'w', coalesce((rb->>'w')::int, 0) + (sw = 0)::int, 'l', coalesce((rb->>'l')::int, 0) + (sw = 1)::int, 'd', coalesce((rb->>'d')::int, 0) + (sw = 0.5)::int);
    update public.jc_jugadores set ratings = ratings || jsonb_build_object(p.clave, rw) where id = w.id;
    update public.jc_jugadores set ratings = ratings || jsonb_build_object(p.clave, rb) where id = b.id;
    update public.jc_partidas set aplicada = true, ratings = jsonb_build_object('w', jsonb_build_object('diff', dw), 'b', jsonb_build_object('diff', db)) where id = p_id;
  end if;
  select ratings into v_out from public.jc_jugadores where id = v_id;
  return jsonb_build_object('ratings', v_out);
end $$;

-- Clasificación: los 25 mejores de un ritmo y una variante («standard:blitz»).
create or replace function public.jc_top(p_clave text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.rating desc), '[]'::jsonb) from (
    select id, nombre as name, pais as country, av, col, (ratings -> p_clave ->> 'r')::int as rating, (ratings -> p_clave ->> 'n')::int as games
    from public.jc_jugadores
    where p_clave ~ '^[a-z0-9]{3,20}:(bala|blitz|rapida|clasica)$' and coalesce((ratings -> p_clave ->> 'n')::int, 0) > 0
    order by (ratings -> p_clave ->> 'r')::int desc limit 25
  ) x
$$;

revoke all on function public.jc_id(text), public.jc_categoria(text) from public, anon, authenticated;
grant execute on function public.jc_hola(text, text, text, int, int), public.jc_iniciar(text, text, text, text, boolean, text, text),
  public.jc_resultado(text, text, text, text, text), public.jc_top(text) to anon, authenticated;
