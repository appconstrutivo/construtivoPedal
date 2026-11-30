-- Subpermissões do Financeiro: financeiro.caixa|receber|pagar|contas|extrato

create or replace function public.role_has_module(p_role text, p_module text)
returns boolean
language plpgsql
immutable
as $$
declare
  v_role text := lower(trim(coalesce(p_role, '')));
  v_mod text := lower(trim(coalesce(p_module, '')));
  v_parent text;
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

  -- Submódulo: herda o pai (ex.: financeiro.pagar → financeiro)
  if position('.' in v_mod) > 0 then
    v_parent := split_part(v_mod, '.', 1);
    return public.role_has_module(v_role, v_parent);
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
  v_parent text;
  v_parent_ok boolean;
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

  if v_role = 'owner' then
    return true;
  end if;

  -- Submódulo: exige pai efetivo; depois override do filho ou padrão ligado.
  if position('.' in v_mod) > 0 then
    v_parent := split_part(v_mod, '.', 1);

    if v_overrides ? v_parent then
      v_parent_ok := coalesce((v_overrides ->> v_parent)::boolean, false);
    else
      v_parent_ok := public.role_has_module(v_role, v_parent);
    end if;

    if not v_parent_ok then
      return false;
    end if;

    if v_overrides ? v_mod then
      return coalesce((v_overrides ->> v_mod)::boolean, false);
    end if;

    -- Com o pai ligado, subáreas começam liberadas.
    return true;
  end if;

  if v_overrides ? v_mod then
    return coalesce((v_overrides ->> v_mod)::boolean, false);
  end if;

  return public.role_has_module(v_role, v_mod);
end;
$$;

grant execute on function public.role_has_module(text, text) to authenticated;
grant execute on function public.has_company_module(uuid, text) to authenticated;

-- Lista efetiva inclui submódulos financeiros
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
    'equipe', 'empresa', 'lojas', 'cancelar_venda',
    'financeiro.caixa', 'financeiro.receber', 'financeiro.pagar',
    'financeiro.contas', 'financeiro.extrato'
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

-- Overrides: aceita submódulos financeiros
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
    'cancelar_venda',
    'financeiro.caixa', 'financeiro.receber', 'financeiro.pagar',
    'financeiro.contas', 'financeiro.extrato'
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
      -- role_has_module já trata submódulo (herda o pai); padrão com pai ligado = true.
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

-- RLS: separar receber x pagar x contas/extrato
drop policy if exists financeiro_contas_pagar_select on public.financeiro_contas_pagar;
create policy financeiro_contas_pagar_select
  on public.financeiro_contas_pagar for select to authenticated
  using (
    public.has_company_module(company_id, 'financeiro.pagar')
    or public.has_company_module(company_id, 'relatorios')
  );

drop policy if exists financeiro_contas_pagar_insert on public.financeiro_contas_pagar;
create policy financeiro_contas_pagar_insert
  on public.financeiro_contas_pagar for insert to authenticated
  with check (public.has_company_module(company_id, 'financeiro.pagar'));

drop policy if exists financeiro_contas_pagar_update on public.financeiro_contas_pagar;
create policy financeiro_contas_pagar_update
  on public.financeiro_contas_pagar for update to authenticated
  using (public.has_company_module(company_id, 'financeiro.pagar'))
  with check (public.has_company_module(company_id, 'financeiro.pagar'));

drop policy if exists financeiro_contas_receber_select on public.financeiro_contas_receber;
create policy financeiro_contas_receber_select
  on public.financeiro_contas_receber for select to authenticated
  using (
    public.has_company_module(company_id, 'financeiro.receber')
    or public.has_company_module(company_id, 'relatorios')
    or public.has_company_module(company_id, 'oficina')
  );

drop policy if exists financeiro_contas_receber_insert on public.financeiro_contas_receber;
create policy financeiro_contas_receber_insert
  on public.financeiro_contas_receber for insert to authenticated
  with check (
    public.has_company_module(company_id, 'financeiro.receber')
    or public.has_company_module(company_id, 'oficina')
  );

drop policy if exists financeiro_contas_receber_update on public.financeiro_contas_receber;
create policy financeiro_contas_receber_update
  on public.financeiro_contas_receber for update to authenticated
  using (
    public.has_company_module(company_id, 'financeiro.receber')
    or public.has_company_module(company_id, 'oficina')
  )
  with check (
    public.has_company_module(company_id, 'financeiro.receber')
    or public.has_company_module(company_id, 'oficina')
  );

drop policy if exists financeiro_contas_select on public.financeiro_contas;
create policy financeiro_contas_select
  on public.financeiro_contas for select to authenticated
  using (
    public.has_company_module(company_id, 'financeiro.contas')
    or public.has_company_module(company_id, 'financeiro.caixa')
    or public.has_company_module(company_id, 'financeiro.extrato')
  );

drop policy if exists financeiro_contas_insert on public.financeiro_contas;
create policy financeiro_contas_insert
  on public.financeiro_contas for insert to authenticated
  with check (public.has_company_module(company_id, 'financeiro.contas'));

drop policy if exists financeiro_contas_update on public.financeiro_contas;
create policy financeiro_contas_update
  on public.financeiro_contas for update to authenticated
  using (public.has_company_module(company_id, 'financeiro.contas'))
  with check (public.has_company_module(company_id, 'financeiro.contas'));

drop policy if exists financeiro_movimentacoes_select on public.financeiro_movimentacoes;
create policy financeiro_movimentacoes_select
  on public.financeiro_movimentacoes for select to authenticated
  using (
    public.has_company_module(company_id, 'financeiro.extrato')
    or public.has_company_module(company_id, 'financeiro.caixa')
    or public.has_company_module(company_id, 'financeiro.contas')
    or public.has_company_module(company_id, 'relatorios')
  );

-- Patch RPCs financeiras para submódulo
do $$
declare
  r record;
  def text;
  new_def text;
  module_name text;
begin
  for r in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'financeiro_registrar_pagamento',
        'financeiro_registrar_recebimento',
        'financeiro_cancelar_conta_receber',
        'financeiro_registrar_movimentacao',
        'financeiro_garantir_conta_caixa'
      )
  loop
    def := pg_get_functiondef(r.oid);
    module_name := case r.proname
      when 'financeiro_registrar_pagamento' then 'financeiro.pagar'
      when 'financeiro_registrar_recebimento' then 'financeiro.receber'
      when 'financeiro_cancelar_conta_receber' then 'financeiro.receber'
      when 'financeiro_registrar_movimentacao' then 'financeiro.contas'
      when 'financeiro_garantir_conta_caixa' then 'financeiro.contas'
    end;

    -- Troca assert antigo de 'financeiro' (ou membership residual) pelo submódulo.
    new_def := regexp_replace(
      def,
      'perform public\.assert_company_module\(([^,]+),\s*''financeiro''\);',
      'perform public.assert_company_module(\1, ''' || module_name || ''');',
      'gi'
    );

    if new_def is distinct from def then
      execute new_def;
      raise notice 'Submódulo financeiro aplicado em %', r.proname;
    end if;
  end loop;
end;
$$;
