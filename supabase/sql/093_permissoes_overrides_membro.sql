-- Permissões personalizadas: papel base + exceções por membership (module_overrides).

alter table public.company_memberships
  add column if not exists module_overrides jsonb not null default '{}'::jsonb;

comment on column public.company_memberships.module_overrides is
  'Exceções por módulo em cima do papel. Ex.: {"financeiro": false, "pdv": true}';

-- Base do papel (sem overrides), espelha src/lib/permissions.ts
create or replace function public.role_has_module(p_role text, p_module text)
returns boolean
language plpgsql
immutable
as $$
declare
  v_role text := lower(trim(coalesce(p_role, '')));
  v_mod text := lower(trim(coalesce(p_module, '')));
begin
  if v_role = '' or v_mod = '' then
    return false;
  end if;

  if v_role = 'owner' then
    return true;
  end if;

  if v_role = 'admin' then
    return true;
  end if;

  if v_mod in ('equipe', 'empresa', 'lojas') then
    return false;
  end if;

  if v_mod = 'cancelar_venda' then
    return v_role = 'manager';
  end if;

  if v_role = 'manager' then
    return v_mod in (
      'inicio', 'oficina', 'pdv', 'orcamentos', 'financeiro', 'lancamentos',
      'estoque', 'pedidos', 'clientes', 'fornecedores', 'relatorios', 'mais'
    );
  end if;

  if v_role = 'sales' then
    return v_mod in (
      'inicio', 'oficina', 'pdv', 'orcamentos', 'lancamentos',
      'estoque', 'pedidos', 'clientes', 'mais'
    );
  end if;

  if v_role = 'cashier' then
    return v_mod in ('inicio', 'pdv', 'lancamentos', 'clientes', 'mais');
  end if;

  if v_role = 'mechanic' then
    return v_mod in (
      'inicio', 'oficina', 'orcamentos', 'estoque', 'pedidos', 'clientes', 'mais'
    );
  end if;

  return false;
end;
$$;

create or replace function public.has_company_module(p_company_id uuid, p_module text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_overrides jsonb;
  v_mod text := lower(trim(coalesce(p_module, '')));
  v_base boolean;
begin
  if p_company_id is null or v_mod = '' then
    return false;
  end if;

  select cm.role, coalesce(cm.module_overrides, '{}'::jsonb)
    into v_role, v_overrides
  from public.company_memberships cm
  where cm.company_id = p_company_id
    and cm.user_id = auth.uid()
    and cm.is_active = true
  limit 1;

  if v_role is null then
    return false;
  end if;

  -- Proprietário sempre total (evita auto-bloqueio).
  if v_role = 'owner' then
    return true;
  end if;

  -- Exceção explícita do membro.
  if v_overrides ? v_mod then
    return coalesce((v_overrides ->> v_mod)::boolean, false);
  end if;

  return public.role_has_module(v_role, v_mod);
end;
$$;

grant execute on function public.role_has_module(text, text) to authenticated;
grant execute on function public.has_company_module(uuid, text) to authenticated;

-- Módulos efetivos da sessão atual
create or replace function public.get_my_effective_modules(p_company_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_all text[] := array[
    'inicio', 'oficina', 'pdv', 'orcamentos', 'financeiro', 'lancamentos',
    'estoque', 'pedidos', 'clientes', 'fornecedores', 'relatorios', 'mais',
    'equipe', 'empresa', 'lojas', 'cancelar_venda'
  ];
  v_mod text;
  v_out text[] := '{}';
begin
  if not public.is_member_of_company(p_company_id) then
    return '{}';
  end if;

  foreach v_mod in array v_all loop
    if public.has_company_module(p_company_id, v_mod) then
      v_out := array_append(v_out, v_mod);
    end if;
  end loop;

  return v_out;
end;
$$;

grant execute on function public.get_my_effective_modules(uuid) to authenticated;

-- Detalhe de permissões de um membro (para UI de personalização)
create or replace function public.get_member_permissions(p_membership_id uuid)
returns table (
  membership_id uuid,
  user_id uuid,
  role text,
  is_active boolean,
  module_overrides jsonb,
  full_name text,
  email text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
begin
  select cm.company_id into v_company_id
  from public.company_memberships cm
  where cm.id = p_membership_id;

  if v_company_id is null then
    raise exception 'Membro não encontrado.';
  end if;

  if not public.is_company_admin(v_company_id) then
    raise exception 'Sem permissão para ver permissões personalizadas.';
  end if;

  return query
  select
    cm.id,
    cm.user_id,
    cm.role,
    cm.is_active,
    coalesce(cm.module_overrides, '{}'::jsonb),
    up.full_name,
    up.email
  from public.company_memberships cm
  join public.user_profiles up on up.id = cm.user_id
  where cm.id = p_membership_id;
end;
$$;

grant execute on function public.get_member_permissions(uuid) to authenticated;

-- Salvar overrides (apenas vazias = voltar ao padrão do papel)
create or replace function public.set_member_module_overrides(
  p_membership_id uuid,
  p_overrides jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.company_memberships;
  v_clean jsonb := '{}'::jsonb;
  v_key text;
  v_val text;
  v_allowed text[] := array[
    'oficina', 'pdv', 'orcamentos', 'financeiro', 'lancamentos',
    'estoque', 'pedidos', 'clientes', 'fornecedores', 'relatorios',
    'cancelar_venda'
  ];
begin
  select * into v_target
  from public.company_memberships
  where id = p_membership_id;

  if v_target.id is null then
    raise exception 'Membro não encontrado.';
  end if;

  if not public.is_company_admin(v_target.company_id) then
    raise exception 'Sem permissão para personalizar acessos.';
  end if;

  if v_target.role = 'owner' then
    raise exception 'Não é possível personalizar o proprietário.';
  end if;

  if v_target.user_id = auth.uid() then
    raise exception 'Você não pode personalizar o próprio acesso.';
  end if;

  if p_overrides is null or jsonb_typeof(p_overrides) <> 'object' then
    p_overrides := '{}'::jsonb;
  end if;

  for v_key, v_val in
    select * from jsonb_each_text(p_overrides)
  loop
    v_key := lower(trim(v_key));
    if v_key = any (v_allowed) and v_val in ('true', 'false') then
      -- Só guarda se difere do padrão do papel (exceção de verdade).
      if (v_val::boolean) is distinct from public.role_has_module(v_target.role, v_key) then
        v_clean := v_clean || jsonb_build_object(v_key, v_val::boolean);
      end if;
    end if;
  end loop;

  update public.company_memberships
     set module_overrides = v_clean,
         updated_at = timezone('utc', now())
   where id = p_membership_id;
end;
$$;

grant execute on function public.set_member_module_overrides(uuid, jsonb) to authenticated;

-- Ao mudar o papel, zera personalizações (volta ao padrão do novo papel)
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

  update public.company_memberships
     set role = v_role,
         module_overrides = '{}'::jsonb,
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

-- Lista da equipe inclui has_overrides
drop function if exists public.list_company_team(uuid);
create or replace function public.list_company_team(p_company_id uuid)
returns table (
  membership_id uuid,
  user_id uuid,
  role text,
  is_active boolean,
  full_name text,
  email text,
  created_at timestamptz,
  has_overrides boolean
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
    cm.created_at,
    (cm.module_overrides is not null and cm.module_overrides <> '{}'::jsonb) as has_overrides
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
