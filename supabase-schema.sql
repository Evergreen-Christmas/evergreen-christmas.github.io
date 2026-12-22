create extension if not exists pgcrypto with schema extensions;

create table if not exists public.evergreen_trees (
  id text primary key check (id ~ '^[A-F0-9]{16}$'),
  owner_key_hash text not null,
  owner_name text not null check (char_length(owner_name) between 1 and 32),
  tree_name text not null default '' check (char_length(tree_name) <= 40),
  theme text not null check (theme in ('forest', 'berry', 'snow', 'midnight', 'candy')),
  decorations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.evergreen_gifts (
  id uuid primary key default gen_random_uuid(),
  tree_id text not null references public.evergreen_trees(id) on delete cascade,
  sender_name text not null check (char_length(sender_name) between 1 and 32),
  message text not null default '' check (char_length(message) <= 500),
  wrap text not null check (wrap in ('cranberry', 'pine', 'gold', 'blue', 'silver')),
  decorations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists evergreen_gifts_tree_created_idx
  on public.evergreen_gifts (tree_id, created_at);

alter table public.evergreen_trees enable row level security;
alter table public.evergreen_gifts enable row level security;

revoke all on public.evergreen_trees, public.evergreen_gifts from public, anon, authenticated;

create or replace function public.evergreen_create_tree(
  p_id text,
  p_owner_key text,
  p_owner_name text,
  p_tree_name text,
  p_theme text,
  p_decorations jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_id is null
    or p_id !~ '^[A-F0-9]{16}$'
    or p_owner_key is null
    or p_owner_key !~ '^[a-f0-9]{64}$'
    or p_owner_name is null
    or char_length(trim(p_owner_name)) not between 1 and 32
    or char_length(coalesce(p_tree_name, '')) > 40
    or p_theme is null
    or p_theme not in ('forest', 'berry', 'snow', 'midnight', 'candy')
    or p_decorations is null
    or jsonb_typeof(p_decorations) <> 'object' then
    raise exception 'Invalid tree details.';
  end if;
  if octet_length(p_decorations::text) > 512
    or exists (select 1 from jsonb_each(p_decorations) entry where jsonb_typeof(entry.value) <> 'boolean') then
    raise exception 'Invalid tree decorations.';
  end if;

  insert into public.evergreen_trees (id, owner_key_hash, owner_name, tree_name, theme, decorations)
  values (
    p_id,
    encode(extensions.digest(decode(p_owner_key, 'hex'), 'sha256'), 'hex'),
    trim(p_owner_name),
    coalesce(p_tree_name, ''),
    p_theme,
    p_decorations
  );

  return jsonb_build_object('id', p_id);
end;
$$;

create or replace function public.evergreen_public_tree(p_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  select jsonb_build_object(
    'id', t.id,
    'ownerName', t.owner_name,
    'treeName', t.tree_name,
    'theme', t.theme,
    'decorations', t.decorations,
    'gifts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'wrap', g.wrap,
        'decorations', g.decorations,
        'createdAt', g.created_at
      ) order by g.created_at)
      from public.evergreen_gifts g
      where g.tree_id = t.id
    ), '[]'::jsonb)
  )
  into result
  from public.evergreen_trees t
  where t.id = p_id;

  if result is null then
    raise exception 'Tree not found.';
  end if;
  return result;
end;
$$;

create or replace function public.evergreen_owner_tree(p_id text, p_owner_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
  reveal_notes boolean;
begin
  if p_id is null or p_owner_key is null or p_owner_key !~ '^[a-f0-9]{64}$' then
    raise exception 'Tree ID or private recovery code is incorrect.';
  end if;

  reveal_notes := extract(month from (now() at time zone 'Asia/Colombo')) = 12
    and extract(day from (now() at time zone 'Asia/Colombo')) = 25;

  select jsonb_build_object(
    'id', t.id,
    'ownerName', t.owner_name,
    'treeName', t.tree_name,
    'theme', t.theme,
    'decorations', t.decorations,
    'notesRevealed', reveal_notes,
    'gifts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'senderName', case when reveal_notes then g.sender_name else null end,
        'message', case when reveal_notes then g.message else null end,
        'wrap', g.wrap,
        'decorations', g.decorations,
        'createdAt', g.created_at
      ) order by g.created_at)
      from public.evergreen_gifts g
      where g.tree_id = t.id
    ), '[]'::jsonb)
  )
  into result
  from public.evergreen_trees t
  where t.id = p_id
    and t.owner_key_hash = encode(extensions.digest(decode(p_owner_key, 'hex'), 'sha256'), 'hex');

  if result is null then
    raise exception 'Tree ID or private recovery code is incorrect.';
  end if;
  return result;
end;
$$;

create or replace function public.evergreen_update_tree(
  p_id text,
  p_owner_key text,
  p_owner_name text,
  p_tree_name text,
  p_theme text,
  p_decorations jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected integer;
begin
  if p_id is null
    or p_owner_key is null
    or p_owner_key !~ '^[a-f0-9]{64}$'
    or p_owner_name is null
    or char_length(trim(p_owner_name)) not between 1 and 32
    or char_length(coalesce(p_tree_name, '')) > 40
    or p_theme is null
    or p_theme not in ('forest', 'berry', 'snow', 'midnight', 'candy')
    or p_decorations is null
    or jsonb_typeof(p_decorations) <> 'object' then
    raise exception 'Invalid tree details.';
  end if;
  if octet_length(p_decorations::text) > 512
    or exists (select 1 from jsonb_each(p_decorations) entry where jsonb_typeof(entry.value) <> 'boolean') then
    raise exception 'Invalid tree decorations.';
  end if;

  update public.evergreen_trees
  set owner_name = trim(p_owner_name),
      tree_name = coalesce(p_tree_name, ''),
      theme = p_theme,
      decorations = p_decorations
  where id = p_id
    and owner_key_hash = encode(extensions.digest(decode(p_owner_key, 'hex'), 'sha256'), 'hex');

  get diagnostics affected = row_count;
  if affected = 0 then
    raise exception 'Tree ID or private recovery code is incorrect.';
  end if;

  return public.evergreen_owner_tree(p_id, p_owner_key);
end;
$$;

create or replace function public.evergreen_leave_gift(
  p_tree_id text,
  p_sender_name text,
  p_message text,
  p_wrap text,
  p_decorations jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  gift_id uuid;
  created timestamptz;
begin
  if p_tree_id is null then
    raise exception 'Tree not found.';
  end if;

  if p_sender_name is null
    or char_length(trim(p_sender_name)) not between 1 and 32
    or char_length(coalesce(p_message, '')) > 500
    or p_wrap is null
    or p_wrap not in ('cranberry', 'pine', 'gold', 'blue', 'silver')
    or p_decorations is null
    or jsonb_typeof(p_decorations) <> 'object' then
    raise exception 'Invalid gift details.';
  end if;
  if octet_length(p_decorations::text) > 512
    or exists (select 1 from jsonb_each(p_decorations) entry where jsonb_typeof(entry.value) <> 'boolean') then
    raise exception 'Invalid gift decorations.';
  end if;

  perform 1 from public.evergreen_trees where id = p_tree_id for update;
  if not found then
    raise exception 'Tree not found.';
  end if;

  if (select count(*) from public.evergreen_gifts where tree_id = p_tree_id) >= 100 then
    raise exception 'This tree has reached its gift limit.';
  end if;

  insert into public.evergreen_gifts (tree_id, sender_name, message, wrap, decorations)
  values (p_tree_id, trim(p_sender_name), coalesce(p_message, ''), p_wrap, p_decorations)
  returning id, created_at into gift_id, created;

  return jsonb_build_object(
    'id', gift_id,
    'wrap', p_wrap,
    'decorations', p_decorations,
    'createdAt', created
  );
end;
$$;

revoke all on function public.evergreen_create_tree(text, text, text, text, text, jsonb) from public;
revoke all on function public.evergreen_public_tree(text) from public;
revoke all on function public.evergreen_owner_tree(text, text) from public;
revoke all on function public.evergreen_update_tree(text, text, text, text, text, jsonb) from public;
revoke all on function public.evergreen_leave_gift(text, text, text, text, jsonb) from public;

grant execute on function public.evergreen_create_tree(text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.evergreen_public_tree(text) to anon, authenticated;
grant execute on function public.evergreen_owner_tree(text, text) to anon, authenticated;
grant execute on function public.evergreen_update_tree(text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.evergreen_leave_gift(text, text, text, text, jsonb) to anon, authenticated;
