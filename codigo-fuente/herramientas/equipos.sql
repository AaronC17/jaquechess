-- JaqueChess: equipos, clasificación de equipos y torneos entre equipos.
-- Requiere herramientas/supabase.sql. Pégalo en Supabase › SQL Editor › New query y pulsa Run.
-- Se puede volver a ejecutar sin perder datos. No cambia jc_iniciar ni jc_resultado: las partidas
-- de torneo usan el mismo Elo que el resto y aquí solo se marcan y se cuentan.
-- Igual que el resto, las tablas quedan cerradas (RLS sin políticas) y la página solo llama a funciones
-- que reciben el token secreto del navegador (el mismo de jc_hola).
-- Las funciones responden un objeto JSON; si algo no se puede hacer, {"error": "<código>"}.

create table if not exists public.jc_equipos (
  id text primary key,
  nombre text not null,
  tipo text not null default 'amigos',
  pais text not null default '',
  lema text not null default '',
  color int not null default 0,
  emblema int not null default 2,
  codigo text unique not null,
  creador text not null references public.jc_jugadores(id),
  creado timestamptz not null default now(),
  borrado timestamptz
);
create table if not exists public.jc_miembros (
  equipo text not null references public.jc_equipos(id) on delete cascade,
  jugador text not null references public.jc_jugadores(id) on delete cascade,
  rol text not null default 'miembro',
  unido timestamptz not null default now(),
  primary key (equipo, jugador)
);
create index if not exists jc_miembros_jugador on public.jc_miembros (jugador);

create table if not exists public.jc_torneos (
  id text primary key,
  nombre text not null,
  organizador text not null references public.jc_jugadores(id),
  equipo_org text not null references public.jc_equipos(id),
  inicio timestamptz not null,
  fin timestamptz not null,
  ritmo text not null,
  variante text not null default 'standard',
  lideres int not null default 5,
  max_equipos int not null default 8,
  publico boolean not null default true,
  codigo text not null,
  cancelado boolean not null default false,
  ganador text references public.jc_equipos(id),
  cerrado boolean not null default false,
  creado timestamptz not null default now()
);
create index if not exists jc_torneos_fin on public.jc_torneos (fin);
create table if not exists public.jc_torneo_equipos (
  torneo text not null references public.jc_torneos(id) on delete cascade,
  equipo text not null references public.jc_equipos(id) on delete cascade,
  inscrito timestamptz not null default now(),
  primary key (torneo, equipo)
);
create table if not exists public.jc_torneo_jugadores (
  torneo text not null references public.jc_torneos(id) on delete cascade,
  jugador text not null references public.jc_jugadores(id) on delete cascade,
  equipo text not null references public.jc_equipos(id) on delete cascade,
  unido timestamptz not null default now(),
  primary key (torneo, jugador)
);

alter table public.jc_partidas add column if not exists torneo text references public.jc_torneos(id) on delete set null;
alter table public.jc_partidas add column if not exists resultado text;
alter table public.jc_partidas add column if not exists aplicada_en timestamptz;
create index if not exists jc_partidas_torneo on public.jc_partidas (torneo) where torneo is not null;

alter table public.jc_equipos enable row level security;
alter table public.jc_miembros enable row level security;
alter table public.jc_torneos enable row level security;
alter table public.jc_torneo_equipos enable row level security;
alter table public.jc_torneo_jugadores enable row level security;
revoke all on public.jc_equipos, public.jc_miembros, public.jc_torneos, public.jc_torneo_equipos, public.jc_torneo_jugadores from anon, authenticated;

-- Límites: registro de acciones recientes (unirse, editar, nuevo enlace, quitar jugadores…) para frenar abusos.
-- Se guarda solo quién, qué, sobre qué equipo y cuándo, y se borra a los 60 días.
create table if not exists public.jc_acciones (
  jugador text not null,
  accion text not null,
  clave text not null default '',
  momento timestamptz not null default now()
);
create index if not exists jc_acciones_buscar on public.jc_acciones (accion, jugador, momento);
create index if not exists jc_acciones_clave on public.jc_acciones (accion, clave, momento);
alter table public.jc_acciones enable row level security;
revoke all on public.jc_acciones from anon, authenticated;

-- El resultado que cuenta es el que tenía la partida cuando se aplicó el Elo (jc_resultado).
create or replace function public.jc_partida_aplicada() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.aplicada and not coalesce(old.aplicada, false) then
    new.resultado := coalesce(new.res_blancas, new.res_negras);
    new.aplicada_en := now();
  end if;
  return new;
end $$;
drop trigger if exists jc_partida_aplicada on public.jc_partidas;
create trigger jc_partida_aplicada before update on public.jc_partidas
  for each row execute function public.jc_partida_aplicada();

-- ───── Utilidades (no se exponen)
create or replace function public.jc_texto(p text, n int) returns text
language sql immutable as $$
  select left(trim(regexp_replace(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'), '[\x00-\x1f<>]', '', 'g')), n)
$$;
create or replace function public.jc_azar(n int) returns text
language sql volatile set search_path = public, extensions as $$
  select encode(extensions.gen_random_bytes(n), 'hex')
$$;
-- Quién llama: el jugador del token, si ya pasó por jc_hola.
create or replace function public.jc_yo(p_token text) returns text
language plpgsql stable set search_path = public, extensions as $$
declare v text;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{16,80}$' then return null; end if;
  v := public.jc_id(p_token);
  if not exists (select 1 from public.jc_jugadores where id = v) then return null; end if;
  return v;
end $$;
create or replace function public.jc_clave_ok(p text) returns boolean
language sql immutable as $$ select coalesce(p ~ '^[a-z0-9]{3,20}:(bala|blitz|rapida|clasica)$', false) $$;
create or replace function public.jc_rol(p_equipo text, p_jugador text) returns text
language sql stable set search_path = public as $$
  select m.rol from public.jc_miembros m join public.jc_equipos e on e.id = m.equipo
  where m.equipo = p_equipo and m.jugador = p_jugador and e.borrado is null
$$;
-- Textos de equipos y torneos: sin enlaces ni correos, sin insultos y sin letras repetidas sin fin.
-- Devuelve el código de error o null si el texto está bien.
create or replace function public.jc_texto_mal(p text) returns text
language plpgsql immutable as $$
declare v text := translate(lower(coalesce(p, '')), 'áéíóúüñàèìòùâêîôû0134578@$', 'aeiouunaeiouaeiouoieastbas');
begin
  if p is null or p = '' then return null; end if;
  if p ~* '(https?:|www\.|\.(com|net|org|io|gg|ly|me|xyz|ru|tk|co|cr|es|mx)(\M|/)|[a-z0-9._-]+@[a-z0-9-]+\.)' or p like '%://%' then return 'texto_enlace'; end if;
  if p ~ '(.)\1{5,}' then return 'texto_raro'; end if;
  v := regexp_replace(v, '[^a-z ]', '', 'g');
  if v ~ ('\m(' || 'puta|puto|putas|putos|putita|hijueputa|hijeputa|hijodeputa|hdp|mierda|verga|vergas|pija|picha|mamaguevo|mamahuevo|' ||
      'pendejo|pendeja|culero|culera|malparido|malparida|cabron|cabrona|maricon|marica|playo|zorra|chinga|chingada|' ||
      'fuck|fucker|fucking|shit|bitch|cunt|pussy|nigger|nigga|faggot|fag|whore|slut|porn|porno|nazi|hitler|' ||
      'sexo|xxx|onlyfans)s?\M') then return 'texto_feo'; end if;
  return null;
end $$;
-- Cuántas veces hizo algo alguien (o se hizo sobre un equipo) en un rato.
create or replace function public.jc_veces(p_accion text, p_jugador text, p_clave text, p_rato interval) returns int
language sql stable set search_path = public as $$
  select count(*)::int from public.jc_acciones
  where accion = p_accion and momento > now() - p_rato
    and (p_jugador is null or jugador = p_jugador) and (p_clave is null or clave = p_clave)
$$;
create or replace function public.jc_anotar(p_accion text, p_jugador text, p_clave text) returns void
language sql volatile set search_path = public as $$
  delete from public.jc_acciones where momento < now() - interval '60 days' and random() < 0.02;
  insert into public.jc_acciones (jugador, accion, clave) values (p_jugador, p_accion, coalesce(p_clave, ''));
$$;
-- Nombre para comparar: sin mayúsculas, tildes ni espacios ni signos.
create or replace function public.jc_nombre_base(p text) returns text
language sql immutable as $$ select regexp_replace(translate(lower(coalesce(p, '')), 'áéíóúüñàèìòù', 'aeiouunaeiou'), '[^a-z0-9]', '', 'g') $$;

-- Elo del equipo en una clave: promedio de sus 5 mejores jugadores con partidas en esa clave.
create or replace function public.jc_equipo_elo(p_equipo text, p_clave text) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('elo', round(avg(r))::int, 'con_elo', count(*)::int, 'total', (select count(*) from public.jc_miembros where equipo = p_equipo)::int)
  from (
    select (j.ratings -> p_clave ->> 'r')::int as r
    from public.jc_miembros m join public.jc_jugadores j on j.id = m.jugador
    where m.equipo = p_equipo and coalesce((j.ratings -> p_clave ->> 'n')::int, 0) > 0
    order by 1 desc limit 5
  ) x
$$;
create or replace function public.jc_equipo_json(e public.jc_equipos, p_clave text) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', e.id, 'nombre', e.nombre, 'tipo', e.tipo, 'pais', e.pais, 'lema', e.lema, 'color', e.color, 'emblema', e.emblema,
    'creado', e.creado, 'trofeos', (select count(*) from public.jc_torneos t where t.ganador = e.id and t.cerrado)::int)
    || public.jc_equipo_elo(e.id, p_clave)
$$;

-- ───── Torneos: duración extra para las partidas que empezaron antes del final.
create or replace function public.jc_torneo_margen(t public.jc_torneos) returns interval
language sql immutable as $$
  select make_interval(secs => 2 * (split_part(t.ritmo, '+', 1)::int * 60 + 60 * split_part(t.ritmo, '+', 2)::int) + 120)
$$;
-- Puntos de cada jugador: victoria 2, tablas 1. Cuentan las partidas con Elo marcadas en el torneo que
-- empezaron antes del final y se cerraron dentro del margen; como mucho 3 por pareja de jugadores.
create or replace function public.jc_torneo_puntos(p_torneo text) returns table (jugador text, equipo text, puntos int, partidas int, ganadas int)
language sql stable set search_path = public as $$
  with t as (select * from public.jc_torneos where id = p_torneo),
  p as (
    select pa.*, row_number() over (partition by least(pa.blancas, pa.negras), greatest(pa.blancas, pa.negras) order by pa.creada) as n
    from public.jc_partidas pa, t
    where pa.torneo = t.id and pa.aplicada and pa.resultado is not null and pa.creada < t.fin
      and pa.aplicada_en <= t.fin + public.jc_torneo_margen(t)
  ),
  r as (
    select blancas as jugador, case resultado when '1-0' then 2 when '1/2-1/2' then 1 else 0 end as pts, (resultado = '1-0')::int as g from p where n <= 3
    union all
    select negras, case resultado when '0-1' then 2 when '1/2-1/2' then 1 else 0 end, (resultado = '0-1')::int from p where n <= 3
  )
  select tj.jugador, tj.equipo, coalesce(sum(r.pts), 0)::int, count(r.pts)::int, coalesce(sum(r.g), 0)::int
  from public.jc_torneo_jugadores tj left join r on r.jugador = tj.jugador
  where tj.torneo = p_torneo
  group by tj.jugador, tj.equipo
$$;
-- Puntaje de cada equipo: suma de sus «líderes» (los N jugadores con más puntos). Desempate: puntos de todos.
create or replace function public.jc_torneo_tabla(p_torneo text) returns table (equipo text, puntos int, total int, jugadores int, partidas int)
language sql stable set search_path = public as $$
  with t as (select * from public.jc_torneos where id = p_torneo),
  pj as (select x.*, row_number() over (partition by x.equipo order by x.puntos desc, x.ganadas desc, x.jugador) as pos from public.jc_torneo_puntos(p_torneo) x)
  select te.equipo,
    coalesce((select sum(pj.puntos) from pj, t where pj.equipo = te.equipo and pj.pos <= t.lideres), 0)::int,
    coalesce((select sum(pj.puntos) from pj where pj.equipo = te.equipo), 0)::int,
    (select count(*) from pj where pj.equipo = te.equipo)::int,
    coalesce((select sum(pj.partidas) from pj where pj.equipo = te.equipo), 0)::int
  from public.jc_torneo_equipos te where te.torneo = p_torneo
$$;
-- Al pasar el margen, el ganador queda guardado (y suma un trofeo al equipo).
create or replace function public.jc_torneos_cerrar() returns void
language plpgsql set search_path = public as $$
declare t public.jc_torneos; v text;
begin
  for t in select * from public.jc_torneos where not cerrado and not cancelado and fin + public.jc_torneo_margen(jc_torneos) < now() for update skip locked loop
    select x.equipo into v from public.jc_torneo_tabla(t.id) x join public.jc_equipos e on e.id = x.equipo
      where x.puntos > 0 order by x.puntos desc, x.total desc, x.partidas asc, e.nombre limit 1;
    update public.jc_torneos set cerrado = true, ganador = v where id = t.id;
  end loop;
end $$;
create or replace function public.jc_torneo_estado(t public.jc_torneos) returns text
language sql stable as $$
  select case when t.cancelado then 'cancelado' when now() < t.inicio then 'proximo' when now() < t.fin then 'en_curso'
    when not t.cerrado then 'cerrando' else 'terminado' end
$$;
create or replace function public.jc_torneo_json(t public.jc_torneos) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', t.id, 'nombre', t.nombre, 'inicio', t.inicio, 'fin', t.fin, 'ritmo', t.ritmo, 'variante', t.variante,
    'lideres', t.lideres, 'max_equipos', t.max_equipos, 'publico', t.publico, 'estado', public.jc_torneo_estado(t),
    'margen', extract(epoch from public.jc_torneo_margen(t))::int,
    'equipos', (select count(*) from public.jc_torneo_equipos where torneo = t.id)::int,
    'jugadores', (select count(*) from public.jc_torneo_jugadores where torneo = t.id)::int,
    'organiza', (select jsonb_build_object('id', e.id, 'nombre', e.nombre, 'color', e.color, 'emblema', e.emblema) from public.jc_equipos e where e.id = t.equipo_org),
    'ganador', (select jsonb_build_object('id', e.id, 'nombre', e.nombre, 'color', e.color, 'emblema', e.emblema) from public.jc_equipos e where e.id = t.ganador))
$$;

-- ═════ Funciones para la página
-- Mis equipos (con mi rol) y los torneos de mis equipos que no han terminado.
create or replace function public.jc_mis_equipos(p_token text, p_clave text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); v_clave text := case when public.jc_clave_ok(p_clave) then p_clave else 'standard:blitz' end;
begin
  if v_yo is null then return jsonb_build_object('yo', null, 'equipos', '[]'::jsonb, 'ahora', now()); end if;
  return jsonb_build_object('yo', v_yo, 'ahora', now(), 'equipos', coalesce((
    select jsonb_agg(public.jc_equipo_json(e, v_clave) || jsonb_build_object('rol', m.rol) order by m.unido)
    from public.jc_miembros m join public.jc_equipos e on e.id = m.equipo
    where m.jugador = v_yo and e.borrado is null), '[]'::jsonb));
end $$;

create or replace function public.jc_equipo_crear(p_token text, p_nombre text, p_tipo text, p_pais text, p_lema text, p_color int, p_emblema int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); v_id text; v_nombre text := public.jc_texto(p_nombre, 32);
begin
  if v_yo is null then return jsonb_build_object('error', 'perfil'); end if;
  if char_length(public.jc_nombre_base(v_nombre)) < 3 then return jsonb_build_object('error', 'nombre'); end if;
  if public.jc_texto_mal(v_nombre) is not null then return jsonb_build_object('error', public.jc_texto_mal(v_nombre), 'campo', 'nombre'); end if;
  if public.jc_texto_mal(p_lema) is not null then return jsonb_build_object('error', public.jc_texto_mal(p_lema), 'campo', 'lema'); end if;
  if exists (select 1 from public.jc_equipos where borrado is null and public.jc_nombre_base(nombre) = public.jc_nombre_base(v_nombre)) then
    return jsonb_build_object('error', 'repetido'); end if;
  if (select count(*) from public.jc_miembros m join public.jc_equipos e on e.id = m.equipo where m.jugador = v_yo and e.borrado is null) >= 10 then
    return jsonb_build_object('error', 'demasiados'); end if;
  if (select count(*) from public.jc_equipos where creador = v_yo and creado > now() - interval '1 day') >= 3 then
    return jsonb_build_object('error', 'lim_equipos_dia'); end if;
  if (select count(*) from public.jc_equipos where creador = v_yo and creado > now() - interval '30 days') >= 10 then
    return jsonb_build_object('error', 'lim_equipos_mes'); end if;
  v_id := 'e' || public.jc_azar(5);
  insert into public.jc_equipos (id, nombre, tipo, pais, lema, color, emblema, codigo, creador)
  values (v_id, v_nombre,
    case when p_tipo in ('colegio', 'universidad', 'club', 'amigos', 'empresa', 'otro') then p_tipo else 'otro' end,
    public.jc_texto(p_pais, 28), public.jc_texto(p_lema, 80),
    case when p_color between 0 and 7 then p_color else 0 end, case when p_emblema between 1 and 6 then p_emblema else 2 end,
    public.jc_azar(6), v_yo);
  insert into public.jc_miembros (equipo, jugador, rol) values (v_id, v_yo, 'capitan');
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.jc_equipo_editar(p_token text, p_equipo text, p_nombre text, p_tipo text, p_pais text, p_lema text, p_color int, p_emblema int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); v_nombre text := public.jc_texto(p_nombre, 32); v_antes text;
begin
  if v_yo is null or public.jc_rol(p_equipo, v_yo) is distinct from 'capitan' then return jsonb_build_object('error', 'permiso'); end if;
  if char_length(public.jc_nombre_base(v_nombre)) < 3 then return jsonb_build_object('error', 'nombre'); end if;
  if public.jc_texto_mal(v_nombre) is not null then return jsonb_build_object('error', public.jc_texto_mal(v_nombre), 'campo', 'nombre'); end if;
  if public.jc_texto_mal(p_lema) is not null then return jsonb_build_object('error', public.jc_texto_mal(p_lema), 'campo', 'lema'); end if;
  select nombre into v_antes from public.jc_equipos where id = p_equipo for update;
  if public.jc_veces('editar', null, p_equipo, interval '1 day') >= 20 then return jsonb_build_object('error', 'lim_editar'); end if;
  if v_antes is distinct from v_nombre then
    if exists (select 1 from public.jc_equipos where borrado is null and id <> p_equipo and public.jc_nombre_base(nombre) = public.jc_nombre_base(v_nombre)) then
      return jsonb_build_object('error', 'repetido'); end if;
    if public.jc_veces('nombre', null, p_equipo, interval '7 days') >= 3 then return jsonb_build_object('error', 'lim_nombre'); end if;
    perform public.jc_anotar('nombre', v_yo, p_equipo);
  end if;
  perform public.jc_anotar('editar', v_yo, p_equipo);
  update public.jc_equipos set nombre = v_nombre,
    tipo = case when p_tipo in ('colegio', 'universidad', 'club', 'amigos', 'empresa', 'otro') then p_tipo else tipo end,
    pais = public.jc_texto(p_pais, 28), lema = public.jc_texto(p_lema, 80),
    color = case when p_color between 0 and 7 then p_color else color end, emblema = case when p_emblema between 1 and 6 then p_emblema else emblema end
  where id = p_equipo;
  return jsonb_build_object('ok', true);
end $$;

-- Ficha de un equipo: cualquiera puede verla; el enlace de invitación solo lo ven sus miembros.
create or replace function public.jc_equipo_ver(p_token text, p_equipo text, p_clave text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); e public.jc_equipos; v_rol text; v_clave text := case when public.jc_clave_ok(p_clave) then p_clave else 'standard:blitz' end;
begin
  perform public.jc_torneos_cerrar();
  select * into e from public.jc_equipos where id = p_equipo and borrado is null;
  if not found then return jsonb_build_object('error', 'no_existe'); end if;
  v_rol := public.jc_rol(e.id, v_yo);
  return public.jc_equipo_json(e, v_clave) || jsonb_build_object(
    'rol', v_rol, 'yo', v_yo, 'ahora', now(),
    'codigo', case when v_rol is not null then e.codigo end,
    'puesto', (select count(*) + 1 from public.jc_equipos o where o.borrado is null and o.id <> e.id
      and (public.jc_equipo_elo(o.id, v_clave) ->> 'elo')::int > coalesce((public.jc_equipo_elo(e.id, v_clave) ->> 'elo')::int, 100000))::int,
    'miembros', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'name', j.nombre, 'country', j.pais, 'av', j.av, 'col', j.col, 'rol', m.rol, 'unido', m.unido,
        'rating', (j.ratings -> v_clave ->> 'r')::int, 'games', coalesce((j.ratings -> v_clave ->> 'n')::int, 0))
        order by coalesce((j.ratings -> v_clave ->> 'n')::int, 0) > 0 desc, (j.ratings -> v_clave ->> 'r')::int desc nulls last, m.unido)
      from public.jc_miembros m join public.jc_jugadores j on j.id = m.jugador where m.equipo = e.id), '[]'::jsonb),
    'torneos', coalesce((select jsonb_agg(public.jc_torneo_json(t) order by t.inicio desc) from (
        select t.* from public.jc_torneos t join public.jc_torneo_equipos te on te.torneo = t.id
        where te.equipo = e.id and not t.cancelado order by t.inicio desc limit 10) t), '[]'::jsonb));
end $$;

-- Lo que ve quien abre un enlace de invitación, antes de unirse.
create or replace function public.jc_equipo_invitacion(p_token text, p_codigo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); e public.jc_equipos;
begin
  if p_codigo is null or p_codigo !~ '^[a-f0-9]{12}$' then return jsonb_build_object('error', 'codigo'); end if;
  select * into e from public.jc_equipos where codigo = p_codigo and borrado is null;
  if not found then return jsonb_build_object('error', 'codigo'); end if;
  return public.jc_equipo_json(e, 'standard:blitz') || jsonb_build_object('rol', public.jc_rol(e.id, v_yo),
    'capitan', (select j.nombre from public.jc_miembros m join public.jc_jugadores j on j.id = m.jugador where m.equipo = e.id and m.rol = 'capitan' order by m.unido limit 1));
end $$;

create or replace function public.jc_equipo_unirse(p_token text, p_codigo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); e public.jc_equipos;
begin
  if v_yo is null then return jsonb_build_object('error', 'perfil'); end if;
  if p_codigo is null or p_codigo !~ '^[a-f0-9]{12}$' then return jsonb_build_object('error', 'codigo'); end if;
  select * into e from public.jc_equipos where codigo = p_codigo and borrado is null for update;
  if not found then return jsonb_build_object('error', 'codigo'); end if;
  if exists (select 1 from public.jc_miembros where equipo = e.id and jugador = v_yo) then return jsonb_build_object('id', e.id, 'ya', true); end if;
  if (select count(*) from public.jc_miembros m join public.jc_equipos x on x.id = m.equipo where m.jugador = v_yo and x.borrado is null) >= 10 then
    return jsonb_build_object('error', 'demasiados'); end if;
  if public.jc_veces('quitado', v_yo, e.id, interval '7 days') > 0 then return jsonb_build_object('error', 'quitado'); end if;
  if public.jc_veces('unirse', v_yo, null, interval '1 day') >= 10 then return jsonb_build_object('error', 'lim_unirse'); end if;
  if (select count(*) from public.jc_miembros where equipo = e.id) >= 200 then return jsonb_build_object('error', 'lleno_equipo'); end if;
  perform public.jc_anotar('unirse', v_yo, e.id);
  insert into public.jc_miembros (equipo, jugador) values (e.id, v_yo);
  return jsonb_build_object('id', e.id);
end $$;

-- Salir de un equipo. Si se va el último capitán, el miembro más antiguo pasa a serlo;
-- si no queda nadie, el equipo se cierra.
create or replace function public.jc_equipo_salir(p_token text, p_equipo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token);
begin
  if v_yo is null or public.jc_rol(p_equipo, v_yo) is null then return jsonb_build_object('error', 'permiso'); end if;
  perform 1 from public.jc_equipos where id = p_equipo for update;
  delete from public.jc_miembros where equipo = p_equipo and jugador = v_yo;
  delete from public.jc_torneo_jugadores tj using public.jc_torneos t where tj.torneo = t.id and tj.jugador = v_yo and tj.equipo = p_equipo and t.inicio > now();
  if not exists (select 1 from public.jc_miembros where equipo = p_equipo) then
    update public.jc_equipos set borrado = now() where id = p_equipo;
    delete from public.jc_torneo_equipos te using public.jc_torneos t where te.torneo = t.id and te.equipo = p_equipo and t.inicio > now();
  elsif not exists (select 1 from public.jc_miembros where equipo = p_equipo and rol = 'capitan') then
    update public.jc_miembros set rol = 'capitan' where (equipo, jugador) = (select equipo, jugador from public.jc_miembros where equipo = p_equipo order by unido, jugador limit 1);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Capitanes: quitar a alguien, nombrar o quitar capitanes, nuevo enlace y cerrar el equipo.
create or replace function public.jc_equipo_admin(p_token text, p_equipo text, p_accion text, p_jugador text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); v_codigo text;
begin
  if v_yo is null or public.jc_rol(p_equipo, v_yo) is distinct from 'capitan' then return jsonb_build_object('error', 'permiso'); end if;
  perform 1 from public.jc_equipos where id = p_equipo for update;
  if p_accion = 'codigo' then
    if public.jc_veces('enlace', null, p_equipo, interval '1 day') >= 10 then return jsonb_build_object('error', 'lim_enlace'); end if;
    perform public.jc_anotar('enlace', v_yo, p_equipo);
    v_codigo := public.jc_azar(6);
    update public.jc_equipos set codigo = v_codigo where id = p_equipo;
    return jsonb_build_object('codigo', v_codigo);
  elsif p_accion = 'cerrar' then
    update public.jc_equipos set borrado = now() where id = p_equipo;
    delete from public.jc_torneo_equipos te using public.jc_torneos t where te.torneo = t.id and te.equipo = p_equipo and t.inicio > now();
    delete from public.jc_torneo_jugadores tj using public.jc_torneos t where tj.torneo = t.id and tj.equipo = p_equipo and t.inicio > now();
    return jsonb_build_object('ok', true);
  end if;
  if p_jugador is null or p_jugador = v_yo or public.jc_rol(p_equipo, p_jugador) is null then return jsonb_build_object('error', 'jugador'); end if;
  if public.jc_veces('capitan', v_yo, null, interval '1 hour') >= 50 then return jsonb_build_object('error', 'lim_admin'); end if;
  perform public.jc_anotar('capitan', v_yo, p_equipo);
  if p_accion = 'quitar' then
    perform public.jc_anotar('quitado', p_jugador, p_equipo);
    delete from public.jc_miembros where equipo = p_equipo and jugador = p_jugador;
    delete from public.jc_torneo_jugadores tj using public.jc_torneos t where tj.torneo = t.id and tj.jugador = p_jugador and tj.equipo = p_equipo and t.fin > now();
  elsif p_accion = 'capitan' then update public.jc_miembros set rol = 'capitan' where equipo = p_equipo and jugador = p_jugador;
  elsif p_accion = 'miembro' then update public.jc_miembros set rol = 'miembro' where equipo = p_equipo and jugador = p_jugador;
  else return jsonb_build_object('error', 'accion');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Clasificación de equipos en una clave («standard:blitz»): los 50 con mejor Elo de equipo.
create or replace function public.jc_equipos_top(p_clave text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.jc_clave_ok(p_clave) then return '[]'::jsonb; end if;
  perform public.jc_torneos_cerrar();
  return coalesce((select jsonb_agg(x.j order by (x.j ->> 'elo')::int desc, (x.j ->> 'con_elo')::int desc, x.j ->> 'nombre') from (
    select public.jc_equipo_json(e, p_clave) as j from public.jc_equipos e where e.borrado is null) x
    where (x.j ->> 'con_elo')::int > 0
    limit 50), '[]'::jsonb);
end $$;

-- ───── Torneos
create or replace function public.jc_torneo_crear(p_token text, p_equipo text, p_nombre text, p_inicio timestamptz, p_minutos int, p_ritmo text, p_lideres int, p_max int, p_publico boolean) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); v_id text; v_nombre text := public.jc_texto(p_nombre, 40); v_inicio timestamptz := greatest(coalesce(p_inicio, now()), now());
begin
  if v_yo is null or public.jc_rol(p_equipo, v_yo) is distinct from 'capitan' then return jsonb_build_object('error', 'permiso'); end if;
  if char_length(public.jc_nombre_base(v_nombre)) < 3 then return jsonb_build_object('error', 'nombre'); end if;
  if public.jc_texto_mal(v_nombre) is not null then return jsonb_build_object('error', public.jc_texto_mal(v_nombre)); end if;
  if p_inicio < now() - interval '5 minutes' or p_inicio > now() + interval '60 days' then return jsonb_build_object('error', 'fecha'); end if;
  if p_minutos not in (20, 30, 45, 60, 90, 120) then return jsonb_build_object('error', 'duracion'); end if;
  if p_ritmo not in ('1+0', '2+1', '3+0', '3+2', '5+0', '5+3', '10+0', '10+5', '15+10') then return jsonb_build_object('error', 'ritmo'); end if;
  if (select count(*) from public.jc_torneos where organizador = v_yo and not cancelado and fin > now()) >= 5 then return jsonb_build_object('error', 'lim_torneos_activos'); end if;
  if (select count(*) from public.jc_torneos where equipo_org = p_equipo and not cancelado and fin > now()) >= 3 then return jsonb_build_object('error', 'lim_torneos_equipo'); end if;
  if (select count(*) from public.jc_torneos where organizador = v_yo and creado > now() - interval '1 day') >= 5 then return jsonb_build_object('error', 'lim_torneos_dia'); end if;
  if (select count(*) from public.jc_torneo_equipos te join public.jc_torneos t on t.id = te.torneo where te.equipo = p_equipo and not t.cancelado and t.fin > now()) >= 5 then
    return jsonb_build_object('error', 'lim_inscripciones'); end if;
  v_id := 't' || public.jc_azar(5);
  insert into public.jc_torneos (id, nombre, organizador, equipo_org, inicio, fin, ritmo, lideres, max_equipos, publico, codigo)
  values (v_id, v_nombre, v_yo, p_equipo, v_inicio, v_inicio + make_interval(mins => p_minutos), p_ritmo,
    least(10, greatest(1, coalesce(p_lideres, 5))), least(20, greatest(2, coalesce(p_max, 8))), coalesce(p_publico, true), public.jc_azar(6));
  insert into public.jc_torneo_equipos (torneo, equipo) values (v_id, p_equipo);
  return jsonb_build_object('id', v_id);
end $$;

-- Ficha de un torneo con la tabla de equipos, los jugadores de cada uno y lo que puedo hacer yo.
-- p_codigo es el de la invitación (hace falta para inscribir un equipo en un torneo privado).
create or replace function public.jc_torneo_ver(p_token text, p_torneo text, p_codigo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); t public.jc_torneos; v_mio text;
begin
  perform public.jc_torneos_cerrar();
  select * into t from public.jc_torneos where id = p_torneo;
  if not found then return jsonb_build_object('error', 'no_existe'); end if;
  select equipo into v_mio from public.jc_torneo_jugadores where torneo = t.id and jugador = v_yo;
  return public.jc_torneo_json(t) || jsonb_build_object(
    'ahora', now(), 'yo', v_yo, 'mi_equipo', v_mio,
    'organizo', coalesce(t.organizador = v_yo or public.jc_rol(t.equipo_org, v_yo) = 'capitan', false),
    'invitado', coalesce(t.publico or p_codigo = t.codigo or public.jc_rol(t.equipo_org, v_yo) is not null, false),
    'codigo', case when public.jc_rol(t.equipo_org, v_yo) is not null or exists (
        select 1 from public.jc_torneo_equipos te join public.jc_miembros m on m.equipo = te.equipo where te.torneo = t.id and m.jugador = v_yo) then t.codigo end,
    -- Equipos míos: inscritos (puedo jugar con ellos) y los que capitaneo sin inscribir (puedo inscribirlos).
    'mis_equipos', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'color', e.color, 'emblema', e.emblema, 'rol', m.rol,
        'inscrito', exists (select 1 from public.jc_torneo_equipos te where te.torneo = t.id and te.equipo = e.id)) order by m.unido)
      from public.jc_miembros m join public.jc_equipos e on e.id = m.equipo where m.jugador = v_yo and e.borrado is null), '[]'::jsonb),
    'tabla', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'color', e.color, 'emblema', e.emblema, 'pais', e.pais, 'tipo', e.tipo,
        'puntos', x.puntos, 'total', x.total, 'jugadores', x.jugadores, 'partidas', x.partidas,
        'lideres', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'name', j.nombre, 'country', j.pais, 'av', j.av, 'col', j.col, 'puntos', p.puntos, 'partidas', p.partidas, 'ganadas', p.ganadas)
            order by p.puntos desc, p.ganadas desc, j.nombre)
          from public.jc_torneo_puntos(t.id) p join public.jc_jugadores j on j.id = p.jugador where p.equipo = e.id), '[]'::jsonb))
        order by x.puntos desc, x.total desc, x.partidas asc, e.nombre)
      from public.jc_torneo_tabla(t.id) x join public.jc_equipos e on e.id = x.equipo), '[]'::jsonb));
end $$;

create or replace function public.jc_torneo_inscribir(p_token text, p_torneo text, p_equipo text, p_codigo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); t public.jc_torneos;
begin
  if v_yo is null or public.jc_rol(p_equipo, v_yo) is distinct from 'capitan' then return jsonb_build_object('error', 'permiso'); end if;
  select * into t from public.jc_torneos where id = p_torneo for update;
  if not found or t.cancelado then return jsonb_build_object('error', 'no_existe'); end if;
  if now() >= t.fin then return jsonb_build_object('error', 'terminado'); end if;
  if not t.publico and p_codigo is distinct from t.codigo then return jsonb_build_object('error', 'codigo'); end if;
  if exists (select 1 from public.jc_torneo_equipos where torneo = t.id and equipo = p_equipo) then return jsonb_build_object('ok', true); end if;
  if (select count(*) from public.jc_torneo_equipos where torneo = t.id) >= t.max_equipos then return jsonb_build_object('error', 'lleno'); end if;
  if (select count(*) from public.jc_torneo_equipos te join public.jc_torneos x on x.id = te.torneo where te.equipo = p_equipo and not x.cancelado and x.fin > now()) >= 5 then
    return jsonb_build_object('error', 'lim_inscripciones'); end if;
  insert into public.jc_torneo_equipos (torneo, equipo) values (t.id, p_equipo);
  return jsonb_build_object('ok', true);
end $$;

-- Retirar un equipo (antes de empezar) o cancelar el torneo (quien lo organiza, antes de empezar).
create or replace function public.jc_torneo_retirar(p_token text, p_torneo text, p_equipo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); t public.jc_torneos;
begin
  select * into t from public.jc_torneos where id = p_torneo for update;
  if not found or v_yo is null then return jsonb_build_object('error', 'no_existe'); end if;
  if now() >= t.inicio then return jsonb_build_object('error', 'empezado'); end if;
  if p_equipo = t.equipo_org then
    if public.jc_rol(t.equipo_org, v_yo) is distinct from 'capitan' then return jsonb_build_object('error', 'permiso'); end if;
    update public.jc_torneos set cancelado = true where id = t.id;
    return jsonb_build_object('ok', true, 'cancelado', true);
  end if;
  if public.jc_rol(p_equipo, v_yo) is distinct from 'capitan' then return jsonb_build_object('error', 'permiso'); end if;
  delete from public.jc_torneo_jugadores where torneo = t.id and equipo = p_equipo;
  delete from public.jc_torneo_equipos where torneo = t.id and equipo = p_equipo;
  return jsonb_build_object('ok', true);
end $$;

-- Apuntarse a jugar con uno de mis equipos inscritos. Quien ya está apuntado sigue con el mismo equipo.
create or replace function public.jc_torneo_unirse(p_token text, p_torneo text, p_equipo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); t public.jc_torneos; v_eq text;
begin
  if v_yo is null then return jsonb_build_object('error', 'perfil'); end if;
  select * into t from public.jc_torneos where id = p_torneo;
  if not found or t.cancelado then return jsonb_build_object('error', 'no_existe'); end if;
  if now() >= t.fin then return jsonb_build_object('error', 'terminado'); end if;
  select equipo into v_eq from public.jc_torneo_jugadores where torneo = t.id and jugador = v_yo;
  if v_eq is not null then return jsonb_build_object('equipo', v_eq); end if;
  if public.jc_rol(p_equipo, v_yo) is null or not exists (select 1 from public.jc_torneo_equipos where torneo = t.id and equipo = p_equipo) then
    return jsonb_build_object('error', 'equipo'); end if;
  insert into public.jc_torneo_jugadores (torneo, jugador, equipo) values (t.id, v_yo, p_equipo) on conflict do nothing;
  return jsonb_build_object('equipo', p_equipo);
end $$;

-- Marca una partida (ya anunciada con jc_iniciar) como del torneo. Solo vale si es con Elo, al ritmo y la
-- variante del torneo, empezó mientras el torneo estaba en curso y los dos jugadores juegan por equipos distintos.
create or replace function public.jc_torneo_partida(p_token text, p_partida text, p_torneo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token); t public.jc_torneos; p public.jc_partidas; eb text; en text;
begin
  select * into p from public.jc_partidas where id = p_partida for update;
  if not found or v_yo is null or v_yo not in (p.blancas, p.negras) then return jsonb_build_object('error', 'partida'); end if;
  if p.torneo is not null then return jsonb_build_object('ok', p.torneo = p_torneo); end if;
  select * into t from public.jc_torneos where id = p_torneo;
  if not found or t.cancelado then return jsonb_build_object('error', 'no_existe'); end if;
  if not p.con_elo or p.ritmo <> t.ritmo or p.variante <> t.variante or p.creada < t.inicio or p.creada >= t.fin then return jsonb_build_object('error', 'reglas'); end if;
  select equipo into eb from public.jc_torneo_jugadores where torneo = t.id and jugador = p.blancas;
  select equipo into en from public.jc_torneo_jugadores where torneo = t.id and jugador = p.negras;
  if eb is null or en is null or eb = en then return jsonb_build_object('error', 'equipos'); end if;
  update public.jc_partidas set torneo = t.id where id = p.id;
  return jsonb_build_object('ok', true);
end $$;

-- Torneos para la portada de Equipos: los de mis equipos y los públicos (próximos, en curso y de la última semana).
create or replace function public.jc_torneos_lista(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_yo text := public.jc_yo(p_token);
begin
  perform public.jc_torneos_cerrar();
  return jsonb_build_object('ahora', now(),
    'mios', coalesce((select jsonb_agg(public.jc_torneo_json(t) order by t.fin < now(), t.inicio) from (
      select distinct t.* from public.jc_torneos t join public.jc_torneo_equipos te on te.torneo = t.id join public.jc_miembros m on m.equipo = te.equipo
      where m.jugador = v_yo and not t.cancelado and t.fin > now() - interval '7 days' order by t.inicio limit 20) t), '[]'::jsonb),
    'publicos', coalesce((select jsonb_agg(public.jc_torneo_json(t) order by t.fin < now(), t.inicio) from (
      select * from public.jc_torneos t where t.publico and not t.cancelado and t.fin > now() - interval '7 days'
      order by t.fin < now(), t.inicio limit 20) t), '[]'::jsonb));
end $$;

revoke all on function public.jc_texto_mal(text), public.jc_veces(text, text, text, interval), public.jc_anotar(text, text, text), public.jc_nombre_base(text) from public, anon, authenticated;
revoke all on function public.jc_texto(text, int), public.jc_azar(int), public.jc_yo(text), public.jc_clave_ok(text), public.jc_rol(text, text),
  public.jc_equipo_elo(text, text), public.jc_equipo_json(public.jc_equipos, text), public.jc_torneo_margen(public.jc_torneos),
  public.jc_torneo_puntos(text), public.jc_torneo_tabla(text), public.jc_torneos_cerrar(), public.jc_torneo_estado(public.jc_torneos),
  public.jc_torneo_json(public.jc_torneos), public.jc_partida_aplicada() from public, anon, authenticated;
grant execute on function public.jc_mis_equipos(text, text), public.jc_equipo_crear(text, text, text, text, text, int, int),
  public.jc_equipo_editar(text, text, text, text, text, text, int, int), public.jc_equipo_ver(text, text, text),
  public.jc_equipo_invitacion(text, text), public.jc_equipo_unirse(text, text), public.jc_equipo_salir(text, text),
  public.jc_equipo_admin(text, text, text, text), public.jc_equipos_top(text),
  public.jc_torneo_crear(text, text, text, timestamptz, int, text, int, int, boolean), public.jc_torneo_ver(text, text, text),
  public.jc_torneo_inscribir(text, text, text, text), public.jc_torneo_retirar(text, text, text), public.jc_torneo_unirse(text, text, text),
  public.jc_torneo_partida(text, text, text), public.jc_torneos_lista(text) to anon, authenticated;
