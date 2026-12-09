-- FRAME 3.0 — esquema inicial para Supabase
-- Execute em Supabase > SQL Editor > New query.
-- Revise as políticas antes de usar com dados reais.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  workspace_type text not null default 'personal' check (workspace_type in ('personal','team')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id,user_id)
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  contact text,
  email text,
  phone text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.demands (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  title text not null,
  service_type text,
  description text,
  status text not null default 'received' check (status in ('received','briefing','assessment','proposal','approved','in_progress','done')),
  deadline date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  demand_id uuid references public.demands(id) on delete set null,
  name text not null,
  description text,
  status text not null default 'in_progress' check (status in ('in_progress','paused','done')),
  deadline date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (project_id,user_id)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  title text not null,
  description text,
  assigned_to uuid references auth.users(id) on delete set null,
  done boolean not null default false,
  deadline date,
  created_at timestamptz not null default now()
);

create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  demand_id uuid references public.demands(id) on delete set null,
  title text not null,
  status text not null default 'draft',
  scope text,
  terms text,
  created_at timestamptz not null default now()
);

-- Finance is Owner-only. Never expose this table to anon/authenticated via broad policies.
create table if not exists public.financial_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  record_type text not null check (record_type in ('income','expense')),
  description text not null,
  amount numeric(12,2) not null check (amount >= 0),
  due_date date,
  paid_at date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  role text not null default 'member' check (role in ('admin','member')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.join_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  message text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_members_user on public.workspace_members(user_id);
create index if not exists idx_clients_workspace on public.clients(workspace_id);
create index if not exists idx_demands_workspace on public.demands(workspace_id);
create index if not exists idx_projects_workspace on public.projects(workspace_id);
create index if not exists idx_tasks_workspace on public.tasks(workspace_id);
create index if not exists idx_finance_workspace on public.financial_records(workspace_id);

-- Helper functions use SECURITY DEFINER to avoid recursive membership-policy checks.
create or replace function public.is_workspace_member(target_workspace uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (
  select 1 from public.workspace_members
  where workspace_id = target_workspace and user_id = auth.uid()
); $$;

create or replace function public.workspace_role(target_workspace uuid)
returns text language sql stable security definer set search_path = public
as $$ select role from public.workspace_members
  where workspace_id = target_workspace and user_id = auth.uid()
  limit 1; $$;

create or replace function public.is_workspace_owner(target_workspace uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.workspace_role(target_workspace) = 'owner', false); $$;

create or replace function public.can_manage_workspace(target_workspace uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.workspace_role(target_workspace) in ('owner','admin'), false); $$;

-- New account: create profile + personal workspace + Owner membership.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare new_workspace uuid;
begin
  insert into public.profiles(id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''))
  on conflict (id) do nothing;

  insert into public.workspaces(name, workspace_type, created_by)
  values (
    coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1)) || ' — pessoal',
    'personal', new.id
  ) returning id into new_workspace;

  insert into public.workspace_members(workspace_id,user_id,role)
  values (new_workspace,new.id,'owner');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_frame on auth.users;
create trigger on_auth_user_created_frame
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- RLS on all user-facing tables.
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.clients enable row level security;
alter table public.demands enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.tasks enable row level security;
alter table public.proposals enable row level security;
alter table public.financial_records enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.join_requests enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles: users can read/update their own profile.
drop policy if exists "profile read own" on public.profiles;
create policy "profile read own" on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists "profile update own" on public.profiles;
create policy "profile update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Workspaces and memberships.
drop policy if exists "workspace member read" on public.workspaces;
create policy "workspace member read" on public.workspaces for select to authenticated using (public.is_workspace_member(id));
drop policy if exists "workspace owner update" on public.workspaces;
create policy "workspace owner update" on public.workspaces for update to authenticated using (public.is_workspace_owner(id)) with check (public.is_workspace_owner(id));
drop policy if exists "membership read own workspace" on public.workspace_members;
create policy "membership read own workspace" on public.workspace_members for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "membership owner manage" on public.workspace_members;
create policy "membership owner manage" on public.workspace_members for all to authenticated using (public.is_workspace_owner(workspace_id)) with check (public.is_workspace_owner(workspace_id));

-- Operational workspace tables: member can read/write at workspace scope for this initial pilot.
-- Project-level restrictions for Member must be tightened before inviting real teams.
do $$
declare t text;
begin
  foreach t in array array['clients','demands','projects','tasks','proposals'] loop
    execute format('drop policy if exists %I on public.%I', t || ' member access', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id))', t || ' member access', t);
  end loop;
end $$;

-- Financial records are explicitly Owner-only.
drop policy if exists "finance owner only" on public.financial_records;
create policy "finance owner only" on public.financial_records
for all to authenticated
using (public.is_workspace_owner(workspace_id))
with check (public.is_workspace_owner(workspace_id));

-- Invitations: only Owner/Admin can view and manage invitations.
drop policy if exists "invitation manager access" on public.workspace_invitations;
create policy "invitation manager access" on public.workspace_invitations
for all to authenticated
using (public.can_manage_workspace(workspace_id))
with check (public.can_manage_workspace(workspace_id));

-- Join requests: requester sees own; Owner/Admin can review requests for their workspace.
drop policy if exists "join request read" on public.join_requests;
create policy "join request read" on public.join_requests
for select to authenticated
using (user_id = auth.uid() or public.can_manage_workspace(workspace_id));
drop policy if exists "join request create" on public.join_requests;
create policy "join request create" on public.join_requests
for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "join request manager update" on public.join_requests;
create policy "join request manager update" on public.join_requests
for update to authenticated using (public.can_manage_workspace(workspace_id))
with check (public.can_manage_workspace(workspace_id));

-- Audit logs: workspace members can read; writes are intended for trusted server functions.
drop policy if exists "audit read member" on public.audit_logs;
create policy "audit read member" on public.audit_logs for select to authenticated using (public.is_workspace_member(workspace_id));
revoke insert, update, delete on public.audit_logs from anon, authenticated;

-- No anonymous access to private workspace data.
revoke all on public.profiles, public.workspaces, public.workspace_members,
  public.clients, public.demands, public.projects, public.project_members,
  public.tasks, public.proposals, public.financial_records,
  public.workspace_invitations, public.join_requests, public.audit_logs from anon;

grant select, insert, update, delete on public.profiles, public.workspaces,
  public.workspace_members, public.clients, public.demands, public.projects,
  public.project_members, public.tasks, public.proposals,
  public.financial_records, public.workspace_invitations, public.join_requests
to authenticated;
grant select on public.audit_logs to authenticated;

-- IMPORTANT:
-- 1) Add project-level RLS before using the Member role with confidential projects.
-- 2) Invitation acceptance, join-request approval and workspace creation beyond personal
--    workspaces should be implemented via trusted Edge Functions/RPC, not client-side role edits.
-- 3) This schema is a foundation for pilot testing, not a completed security audit.
