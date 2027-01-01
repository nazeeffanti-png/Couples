-- Run this once in the Supabase SQL Editor for a new project.

create table if not exists public.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 60),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.space_members (
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  joined_at timestamptz not null default now(),
  primary key (space_id, user_id)
);

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null default (now() + interval '14 days'),
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'message' check (kind in ('message', 'love_note')),
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);

create table if not exists public.celebrations (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 80),
  message text not null check (char_length(trim(message)) between 1 and 600),
  created_at timestamptz not null default now()
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  category text not null default 'Together',
  status text not null default 'planned' check (status in ('planned', 'completed')),
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 100),
  caption text not null default '' check (char_length(caption) <= 500),
  memory_date date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  started_by uuid not null references auth.users(id) on delete cascade,
  call_type text not null check (call_type in ('voice', 'video')),
  status text not null default 'ringing'
    check (status in ('ringing', 'active', 'ended', 'declined', 'missed')),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create index if not exists messages_space_created_idx on public.messages (space_id, created_at);
create index if not exists activities_space_created_idx on public.activities (space_id, created_at desc);
create index if not exists memories_space_date_idx on public.memories (space_id, memory_date desc);
create index if not exists celebrations_space_created_idx on public.celebrations (space_id, created_at desc);
create index if not exists calls_space_started_idx on public.calls (space_id, started_at desc);

create or replace function public.is_space_member(target_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.space_members member
    where member.space_id = target_space_id
      and member.user_id = auth.uid()
  );
$$;

create or replace function public.create_space(space_name text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_space_id uuid;
  invite_code text;
  member_name text;
begin
  if auth.uid() is null then
    raise exception 'Sign in before creating a space.';
  end if;
  if char_length(trim(space_name)) not between 1 and 60 then
    raise exception 'Space names must be between 1 and 60 characters.';
  end if;
  if exists (select 1 from public.space_members where user_id = auth.uid()) then
    raise exception 'Your account already belongs to a space.';
  end if;

  member_name := coalesce(
    nullif(trim(auth.jwt() -> 'user_metadata' ->> 'display_name'), ''),
    'Your person'
  );
  insert into public.spaces (name, owner_id)
  values (trim(space_name), auth.uid())
  returning id into new_space_id;

  insert into public.space_members (space_id, user_id, display_name)
  values (new_space_id, auth.uid(), member_name);

  invite_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.invitations (space_id, created_by, code)
  values (new_space_id, auth.uid(), invite_code);
  return invite_code;
end;
$$;

create or replace function public.join_space(submitted_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  invitation public.invitations%rowtype;
  member_name text;
begin
  if auth.uid() is null then
    raise exception 'Sign in before joining a space.';
  end if;
  if exists (select 1 from public.space_members where user_id = auth.uid()) then
    raise exception 'Your account already belongs to a space.';
  end if;

  select * into invitation
  from public.invitations
  where code = upper(trim(submitted_invite_code))
  for update;
  if not found or invitation.accepted_at is not null or invitation.expires_at <= now() then
    raise exception 'That invite code is invalid, expired, or already used.';
  end if;
  if invitation.created_by = auth.uid() then
    raise exception 'Use a different account to join your invitation.';
  end if;
  if (select count(*) from public.space_members where space_id = invitation.space_id) >= 2 then
    raise exception 'This shared space already has two members.';
  end if;

  member_name := coalesce(
    nullif(trim(auth.jwt() -> 'user_metadata' ->> 'display_name'), ''),
    'Your person'
  );
  insert into public.space_members (space_id, user_id, display_name)
  values (invitation.space_id, auth.uid(), member_name);
  update public.invitations
  set accepted_by = auth.uid(), accepted_at = now()
  where id = invitation.id;
  return invitation.space_id;
end;
$$;

create or replace function public.can_access_call_topic(topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  call_id uuid;
begin
  if topic !~ '^call:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  call_id := split_part(topic, ':', 2)::uuid;
  return exists (
    select 1
    from public.calls call
    where call.id = call_id
      and public.is_space_member(call.space_id)
  );
end;
$$;

revoke all on function public.is_space_member(uuid) from public;
revoke all on function public.create_space(text) from public;
revoke all on function public.join_space(text) from public;
revoke all on function public.can_access_call_topic(text) from public;
grant execute on function public.is_space_member(uuid) to authenticated;
grant execute on function public.create_space(text) to authenticated;
grant execute on function public.join_space(text) to authenticated;
grant execute on function public.can_access_call_topic(text) to authenticated;

alter table public.spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.invitations enable row level security;
alter table public.messages enable row level security;
alter table public.celebrations enable row level security;
alter table public.activities enable row level security;
alter table public.memories enable row level security;
alter table public.calls enable row level security;

create policy "Space members can view their space"
  on public.spaces for select to authenticated
  using (public.is_space_member(id));

create policy "Space members can view each other"
  on public.space_members for select to authenticated
  using (public.is_space_member(space_id));

create policy "Space members can view messages"
  on public.messages for select to authenticated
  using (public.is_space_member(space_id));
create policy "Space members can send messages as themselves"
  on public.messages for insert to authenticated
  with check (public.is_space_member(space_id) and sender_id = auth.uid());

create policy "Space members can view celebrations"
  on public.celebrations for select to authenticated
  using (public.is_space_member(space_id));
create policy "Space members can send celebrations"
  on public.celebrations for insert to authenticated
  with check (
    public.is_space_member(space_id)
    and sender_id = auth.uid()
    and exists (
      select 1 from public.space_members member
      where member.space_id = celebrations.space_id
        and member.user_id = celebrations.recipient_id
    )
  );

create policy "Space members can view activities"
  on public.activities for select to authenticated
  using (public.is_space_member(space_id));
create policy "Space members can create activities"
  on public.activities for insert to authenticated
  with check (public.is_space_member(space_id) and created_by = auth.uid());
create policy "Space members can update activities"
  on public.activities for update to authenticated
  using (public.is_space_member(space_id))
  with check (public.is_space_member(space_id));

create policy "Space members can view memories"
  on public.memories for select to authenticated
  using (public.is_space_member(space_id));
create policy "Space members can create memories"
  on public.memories for insert to authenticated
  with check (public.is_space_member(space_id) and created_by = auth.uid());

create policy "Space members can view calls"
  on public.calls for select to authenticated
  using (public.is_space_member(space_id));
create policy "Space members can start calls"
  on public.calls for insert to authenticated
  with check (public.is_space_member(space_id) and started_by = auth.uid());
create policy "Space members can update calls"
  on public.calls for update to authenticated
  using (public.is_space_member(space_id))
  with check (public.is_space_member(space_id));

grant usage on schema public to authenticated;
grant select on public.spaces, public.space_members to authenticated;
grant select, insert on public.messages, public.celebrations, public.memories to authenticated;
grant select, insert, update on public.activities, public.calls to authenticated;

-- Call signaling is broadcast only to authenticated members of that call's space.
create policy "Couple members can receive call signaling"
  on realtime.messages for select to authenticated
  using (public.can_access_call_topic(realtime.topic()));
create policy "Couple members can send call signaling"
  on realtime.messages for insert to authenticated
  with check (public.can_access_call_topic(realtime.topic()));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'activities'
  ) then
    alter publication supabase_realtime add table public.activities;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'memories'
  ) then
    alter publication supabase_realtime add table public.memories;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'celebrations'
  ) then
    alter publication supabase_realtime add table public.celebrations;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calls'
  ) then
    alter publication supabase_realtime add table public.calls;
  end if;
end;
$$;
