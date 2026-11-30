-- Gestão de equipe, convites e helpers de papel (RBAC base SaaS).
-- Execute após as migrações de membership (001–005).

-- ── Helpers de papel ──────────────────────────────────────────────────────────

create or replace function public.current_membership_role(target_company_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select cm.role
  from public.company_memberships cm
  where cm.company_id = target_company_id
    and cm.user_id = auth.uid()
    and cm.is_active = true
  limit 1;
$$;

create or replace function public.is_company_admin(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.company_memberships cm
    where cm.company_id = target_company_id
      and cm.user_id = auth.uid()
      and cm.is_active = true
      and cm.role in ('owner', 'admin')
  );
$$;

grant execute on function public.current_membership_role(uuid) to authenticated;
grant execute on function public.is_company_admin(uuid) to authenticated;

-- ── Tabela de convites ────────────────────────────────────────────────────────

create table if not exists public.company_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'sales',
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  status text not null default 'pending',
  invited_by uuid references auth.users (id) on delete set null,
  accepted_user_id uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null default (timezone('utc', now()) + interval '14 days'),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint company_invites_role_check
    check (role in ('admin', 'manager', 'mechanic', 'sales', 'cashier')),
  constraint company_invites_status_check
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  constraint company_invites_email_lower check (email = lower(email))
);

create index if not exists idx_company_invites_company_id
  on public.company_invites (company_id);

create index if not exists idx_company_invites_email
  on public.company_invites (email);

create unique index if not exists uq_company_invites_pending_email
  on public.company_invites (company_id, email)
  where status = 'pending';

create or replace function public.set_company_invites_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  new.email = lower(trim(new.email));
  return new;
end;
$$;

drop trigger if exists trg_company_invites_updated_at on public.company_invites;
create trigger trg_company_invites_updated_at
before insert or update on public.company_invites
for each row
execute function public.set_company_invites_updated_at();

alter table public.company_invites enable row level security;

drop policy if exists "company_invites_select_admin" on public.company_invites;
create policy "company_invites_select_admin"
  on public.company_invites
  for select
  to authenticated
  using (public.is_company_admin(company_id));

-- Mutações via RPC (security definer). Sem insert/update/delete direto no client.

-- ── Listagem da equipe ────────────────────────────────────────────────────────

create or replace function public.list_company_team(p_company_id uuid)
returns table (
  membership_id uuid,
  user_id uuid,
  role text,
  is_active boolean,
  full_name text,
  email text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_member_of_company(p_company_id) then
    raise exception 'Sem permissão para ver a equipe desta empresa.';
  end if;

  return query
  select
    cm.id,
    cm.user_id,
    cm.role,
    cm.is_active,
    up.full_name,
    up.email,
    cm.created_at
  from public.company_memberships cm
  join public.user_profiles up on up.id = cm.user_id
  where cm.company_id = p_company_id
  order by
    case cm.role
      when 'owner' then 0
      when 'admin' then 1
      when 'manager' then 2
      when 'sales' then 3
      when 'cashier' then 4
      when 'mechanic' then 5
      else 9
    end,
    coalesce(up.full_name, up.email);
end;
$$;

grant execute on function public.list_company_team(uuid) to authenticated;

-- ── Criar / revogar convite ───────────────────────────────────────────────────

create or replace function public.create_company_invite(
  p_company_id uuid,
  p_email text,
  p_role text,
  p_full_name text default null
)
returns public.company_invites
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(p_email));
  v_role text := trim(p_role);
  v_row public.company_invites;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.';
  end if;

  if not public.is_company_admin(p_company_id) then
    raise exception 'Apenas proprietário ou administrador pode convidar.';
  end if;

  if v_email is null or v_email = '' or position('@' in v_email) = 0 then
    raise exception 'Informe um e-mail válido.';
  end if;

  if v_role not in ('admin', 'manager', 'mechanic', 'sales', 'cashier') then
    raise exception 'Papel inválido para convite.';
  end if;

  if exists (
    select 1
    from public.company_memberships cm
    join public.user_profiles up on up.id = cm.user_id
    where cm.company_id = p_company_id
      and lower(up.email) = v_email
      and cm.is_active = true
  ) then
    raise exception 'Este e-mail já faz parte da equipe.';
  end if;

  -- Revoga convites pendentes anteriores do mesmo e-mail nesta empresa.
  update public.company_invites
     set status = 'revoked',
         updated_at = timezone('utc', now())
   where company_id = p_company_id
     and email = v_email
     and status = 'pending';

  insert into public.company_invites (
    company_id, email, full_name, role, invited_by, status
  )
  values (
    p_company_id,
    v_email,
    nullif(trim(coalesce(p_full_name, '')), ''),
    v_role,
    auth.uid(),
    'pending'
  )
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.create_company_invite(uuid, text, text, text) to authenticated;

create or replace function public.revoke_company_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
begin
  select company_id into v_company_id
  from public.company_invites
  where id = p_invite_id;

  if v_company_id is null then
    raise exception 'Convite não encontrado.';
  end if;

  if not public.is_company_admin(v_company_id) then
    raise exception 'Sem permissão para revogar convite.';
  end if;

  update public.company_invites
     set status = 'revoked',
         updated_at = timezone('utc', now())
   where id = p_invite_id
     and status = 'pending';
end;
$$;

grant execute on function public.revoke_company_invite(uuid) to authenticated;

create or replace function public.list_company_invites(p_company_id uuid)
returns setof public.company_invites
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Sem permissão para ver convites.';
  end if;

  -- Expira pendentes vencidos na leitura.
  update public.company_invites
     set status = 'expired',
         updated_at = timezone('utc', now())
   where company_id = p_company_id
     and status = 'pending'
     and expires_at < timezone('utc', now());

  return query
  select *
  from public.company_invites
  where company_id = p_company_id
  order by created_at desc;
end;
$$;

grant execute on function public.list_company_invites(uuid) to authenticated;

-- ── Preview público do convite (aceite) ───────────────────────────────────────

create or replace function public.preview_company_invite(p_token text)
returns table (
  company_name text,
  email text,
  full_name text,
  role text,
  expires_at timestamptz,
  status text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_token text := nullif(trim(p_token), '');
begin
  if v_token is null then
    raise exception 'Token inválido.';
  end if;

  update public.company_invites ci
     set status = 'expired',
         updated_at = timezone('utc', now())
   where ci.token = v_token
     and ci.status = 'pending'
     and ci.expires_at < timezone('utc', now());

  return query
  select
    c.name,
    ci.email,
    ci.full_name,
    ci.role,
    ci.expires_at,
    ci.status
  from public.company_invites ci
  join public.companies c on c.id = ci.company_id
  where ci.token = v_token
  limit 1;
end;
$$;

grant execute on function public.preview_company_invite(text) to anon, authenticated;

-- ── Aceitar convite (usuário já autenticado) ──────────────────────────────────

create or replace function public.accept_company_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.company_invites;
  v_uid uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    raise exception 'Não autenticado.';
  end if;

  select * into v_invite
  from public.company_invites
  where token = nullif(trim(p_token), '')
  for update;

  if v_invite.id is null then
    raise exception 'Convite não encontrado.';
  end if;

  if v_invite.status <> 'pending' then
    raise exception 'Este convite não está mais disponível.';
  end if;

  if v_invite.expires_at < timezone('utc', now()) then
    update public.company_invites
       set status = 'expired', updated_at = timezone('utc', now())
     where id = v_invite.id;
    raise exception 'Este convite expirou.';
  end if;

  select lower(email) into v_email from public.user_profiles where id = v_uid;
  if v_email is null then
    select lower(email) into v_email from auth.users where id = v_uid;
  end if;

  if v_email is distinct from v_invite.email then
    raise exception 'Este convite é para outro e-mail (%).', v_invite.email;
  end if;

  insert into public.company_memberships (company_id, user_id, role, is_active)
  values (v_invite.company_id, v_uid, v_invite.role, true)
  on conflict (company_id, user_id) do update
    set role = excluded.role,
        is_active = true,
        updated_at = timezone('utc', now());

  update public.user_profiles
     set company_id = coalesce(company_id, v_invite.company_id),
         role = case when company_id is null or company_id = v_invite.company_id
                     then v_invite.role
                     else role end,
         is_active = true,
         updated_at = timezone('utc', now())
   where id = v_uid;

  update public.company_invites
     set status = 'accepted',
         accepted_user_id = v_uid,
         accepted_at = timezone('utc', now()),
         updated_at = timezone('utc', now())
   where id = v_invite.id;

  return v_invite.company_id;
end;
$$;

grant execute on function public.accept_company_invite(text) to authenticated;

-- ── Atualizar papel / ativar-desativar ────────────────────────────────────────

create or replace function public.update_company_member_role(
  p_membership_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.company_memberships;
  v_role text := trim(p_role);
  v_actor_role text;
begin
  select * into v_target
  from public.company_memberships
  where id = p_membership_id;

  if v_target.id is null then
    raise exception 'Membro não encontrado.';
  end if;

  if not public.is_company_admin(v_target.company_id) then
    raise exception 'Sem permissão para alterar papéis.';
  end if;

  v_actor_role := public.current_membership_role(v_target.company_id);

  if v_target.user_id = auth.uid() then
    raise exception 'Você não pode alterar o próprio papel.';
  end if;

  if v_target.role = 'owner' then
    raise exception 'Não é possível alterar o papel do proprietário.';
  end if;

  if v_role = 'owner' then
    raise exception 'Transferência de proprietário ainda não está disponível.';
  end if;

  if v_role not in ('admin', 'manager', 'mechanic', 'sales', 'cashier') then
    raise exception 'Papel inválido.';
  end if;

  if v_actor_role = 'admin' and v_role = 'admin' and v_target.role <> 'admin' then
    -- admin pode promover a admin; ok
    null;
  end if;

  update public.company_memberships
     set role = v_role,
         updated_at = timezone('utc', now())
   where id = p_membership_id;

  update public.user_profiles
     set role = v_role,
         updated_at = timezone('utc', now())
   where id = v_target.user_id
     and company_id = v_target.company_id;
end;
$$;

grant execute on function public.update_company_member_role(uuid, text) to authenticated;

create or replace function public.set_company_member_active(
  p_membership_id uuid,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.company_memberships;
begin
  select * into v_target
  from public.company_memberships
  where id = p_membership_id;

  if v_target.id is null then
    raise exception 'Membro não encontrado.';
  end if;

  if not public.is_company_admin(v_target.company_id) then
    raise exception 'Sem permissão para alterar status do membro.';
  end if;

  if v_target.user_id = auth.uid() then
    raise exception 'Você não pode desativar a si mesmo.';
  end if;

  if v_target.role = 'owner' and p_active = false then
    raise exception 'Não é possível desativar o proprietário.';
  end if;

  update public.company_memberships
     set is_active = p_active,
         updated_at = timezone('utc', now())
   where id = p_membership_id;

  update public.user_profiles
     set is_active = p_active,
         updated_at = timezone('utc', now())
   where id = v_target.user_id
     and company_id = v_target.company_id;
end;
$$;

grant execute on function public.set_company_member_active(uuid, boolean) to authenticated;

-- ── Onboarding: respeitar convite em vez de criar nova empresa ────────────────

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_company_name text;
  v_company_slug text;
  v_company_id uuid;
  v_invite_token text;
  v_invite public.company_invites;
  v_role text := 'owner';
begin
  begin
    if to_regclass('public.user_profiles') is null then
      return new;
    end if;

    v_full_name := coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'nome'), ''),
      split_part(new.email, '@', 1)
    );

    v_invite_token := nullif(trim(coalesce(new.raw_user_meta_data ->> 'invite_token', '')), '');

    if v_invite_token is not null and to_regclass('public.company_invites') is not null then
      select * into v_invite
      from public.company_invites
      where token = v_invite_token
      for update;

      if v_invite.id is not null
         and v_invite.status = 'pending'
         and v_invite.expires_at >= timezone('utc', now())
         and lower(v_invite.email) = lower(new.email) then
        v_company_id := v_invite.company_id;
        v_role := v_invite.role;
        v_full_name := coalesce(
          nullif(trim(coalesce(v_invite.full_name, '')), ''),
          v_full_name
        );
      else
        v_invite := null;
        v_invite_token := null;
      end if;
    end if;

    -- Convite pendente pelo e-mail (sem token no metadata).
    if v_company_id is null and to_regclass('public.company_invites') is not null then
      select * into v_invite
      from public.company_invites
      where email = lower(new.email)
        and status = 'pending'
        and expires_at >= timezone('utc', now())
      order by created_at desc
      limit 1
      for update;

      if v_invite.id is not null then
        v_company_id := v_invite.company_id;
        v_role := v_invite.role;
        v_full_name := coalesce(
          nullif(trim(coalesce(v_invite.full_name, '')), ''),
          v_full_name
        );
      else
        v_invite := null;
      end if;
    end if;

    insert into public.user_profiles (id, email, full_name, is_active, role, company_id)
    values (
      new.id,
      new.email,
      v_full_name,
      true,
      coalesce(v_role, 'owner'),
      v_company_id
    )
    on conflict (id) do update
      set email = excluded.email,
          full_name = coalesce(excluded.full_name, public.user_profiles.full_name),
          is_active = true,
          company_id = coalesce(excluded.company_id, public.user_profiles.company_id),
          role = case
            when excluded.company_id is not null then excluded.role
            else public.user_profiles.role
          end,
          updated_at = timezone('utc', now());

    if to_regclass('public.companies') is null then
      return new;
    end if;

    if v_company_id is null then
      v_company_name := coalesce(
        nullif(trim(new.raw_user_meta_data ->> 'company_name'), ''),
        'Bicicletaria ' || v_full_name
      );

      v_company_slug := coalesce(
        nullif(regexp_replace(lower(v_company_name), '[^a-z0-9]+', '-', 'g'), ''),
        'bicicletaria'
      ) || '-' || substr(replace(new.id::text, '-', ''), 1  , 8);

      insert into public.companies (name, slug, plan, active)
      values (v_company_name, v_company_slug, 'starter', true)
      returning id into v_company_id;

      v_role := 'owner';

      update public.user_profiles
         set company_id = v_company_id,
             role = 'owner',
             is_active = true,
             updated_at = timezone('utc', now())
       where id = new.id;
    end if;

    if to_regclass('public.company_memberships') is not null and v_company_id is not null then
      insert into public.company_memberships (company_id, user_id, role, is_active)
      values (v_company_id, new.id, coalesce(v_role, 'owner'), true)
      on conflict (company_id, user_id) do update
        set role = excluded.role,
            is_active = true,
            updated_at = timezone('utc', now());
    end if;

    if v_invite.id is not null then
      update public.company_invites
         set status = 'accepted',
             accepted_user_id = new.id,
             accepted_at = timezone('utc', now()),
             updated_at = timezone('utc', now())
       where id = v_invite.id
         and status = 'pending';
    end if;
  exception
    when others then
      raise warning 'handle_new_auth_user falhou para user %: %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_auth_user();
