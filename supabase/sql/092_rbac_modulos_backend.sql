-- RBAC por módulo no backend (alinhado a src/lib/permissions.ts).
-- SECURITY DEFINER RPCs bypassam RLS → asserts nas funções + políticas de escrita.

-- ── Helpers ───────────────────────────────────────────────────────────────────

create or replace function public.has_company_module(p_company_id uuid, p_module text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_mod text := lower(trim(coalesce(p_module, '')));
begin
  if p_company_id is null or v_mod = '' then
    return false;
  end if;

  select cm.role
    into v_role
  from public.company_memberships cm
  where cm.company_id = p_company_id
    and cm.user_id = auth.uid()
    and cm.is_active = true
  limit 1;

  if v_role is null then
    return false;
  end if;

  -- owner / admin: tudo
  if v_role in ('owner', 'admin') then
    return true;
  end if;

  if v_mod in ('equipe', 'empresa', 'lojas') then
    return false; -- só owner/admin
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

create or replace function public.assert_company_module(p_company_id uuid, p_module text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_company_module(p_company_id, p_module) then
    raise exception 'Sem permissão para o módulo "%" nesta empresa.', p_module;
  end if;
end;
$$;

grant execute on function public.has_company_module(uuid, text) to authenticated;
grant execute on function public.assert_company_module(uuid, text) to authenticated;

-- Atalho: leitura de vendas (PDV / lançamentos / relatórios)
create or replace function public.can_read_vendas(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_company_module(p_company_id, 'pdv')
      or public.has_company_module(p_company_id, 'lancamentos')
      or public.has_company_module(p_company_id, 'relatorios');
$$;

grant execute on function public.can_read_vendas(uuid) to authenticated;

create or replace function public.can_read_estoque(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_company_module(p_company_id, 'estoque')
      or public.has_company_module(p_company_id, 'pdv')
      or public.has_company_module(p_company_id, 'oficina')
      or public.has_company_module(p_company_id, 'orcamentos')
      or public.has_company_module(p_company_id, 'pedidos')
      or public.has_company_module(p_company_id, 'relatorios');
$$;

grant execute on function public.can_read_estoque(uuid) to authenticated;

-- ── RLS: empresa e lojas ──────────────────────────────────────────────────────

drop policy if exists companies_update_member on public.companies;
create policy companies_update_admin
  on public.companies
  for update
  to authenticated
  using (public.has_company_module(id, 'empresa'))
  with check (public.has_company_module(id, 'empresa'));

drop policy if exists stores_insert_member_company on public.stores;
create policy stores_insert_admin
  on public.stores
  for insert
  to authenticated
  with check (public.has_company_module(company_id, 'lojas'));

drop policy if exists stores_update_member_company on public.stores;
create policy stores_update_admin
  on public.stores
  for update
  to authenticated
  using (public.has_company_module(company_id, 'lojas'))
  with check (public.has_company_module(company_id, 'lojas'));

drop policy if exists stores_delete_member_company on public.stores;
create policy stores_delete_admin
  on public.stores
  for delete
  to authenticated
  using (public.has_company_module(company_id, 'lojas'));

-- ── RLS: financeiro ───────────────────────────────────────────────────────────

drop policy if exists financeiro_contas_pagar_select on public.financeiro_contas_pagar;
create policy financeiro_contas_pagar_select
  on public.financeiro_contas_pagar
  for select to authenticated
  using (
    public.has_company_module(company_id, 'financeiro')
    or public.has_company_module(company_id, 'relatorios')
  );

drop policy if exists financeiro_contas_pagar_insert on public.financeiro_contas_pagar;
create policy financeiro_contas_pagar_insert
  on public.financeiro_contas_pagar
  for insert to authenticated
  with check (public.has_company_module(company_id, 'financeiro'));

drop policy if exists financeiro_contas_pagar_update on public.financeiro_contas_pagar;
create policy financeiro_contas_pagar_update
  on public.financeiro_contas_pagar
  for update to authenticated
  using (public.has_company_module(company_id, 'financeiro'))
  with check (public.has_company_module(company_id, 'financeiro'));

drop policy if exists financeiro_contas_receber_select on public.financeiro_contas_receber;
create policy financeiro_contas_receber_select
  on public.financeiro_contas_receber
  for select to authenticated
  using (
    public.has_company_module(company_id, 'financeiro')
    or public.has_company_module(company_id, 'relatorios')
    or public.has_company_module(company_id, 'oficina')
  );

drop policy if exists financeiro_contas_receber_insert on public.financeiro_contas_receber;
create policy financeiro_contas_receber_insert
  on public.financeiro_contas_receber
  for insert to authenticated
  with check (
    public.has_company_module(company_id, 'financeiro')
    or public.has_company_module(company_id, 'oficina')
  );

drop policy if exists financeiro_contas_receber_update on public.financeiro_contas_receber;
create policy financeiro_contas_receber_update
  on public.financeiro_contas_receber
  for update to authenticated
  using (
    public.has_company_module(company_id, 'financeiro')
    or public.has_company_module(company_id, 'oficina')
  )
  with check (
    public.has_company_module(company_id, 'financeiro')
    or public.has_company_module(company_id, 'oficina')
  );

drop policy if exists financeiro_movimentacoes_select on public.financeiro_movimentacoes;
create policy financeiro_movimentacoes_select
  on public.financeiro_movimentacoes
  for select to authenticated
  using (
    public.has_company_module(company_id, 'financeiro')
    or public.has_company_module(company_id, 'relatorios')
  );

drop policy if exists financeiro_contas_select on public.financeiro_contas;
create policy financeiro_contas_select
  on public.financeiro_contas
  for select to authenticated
  using (public.has_company_module(company_id, 'financeiro'));

drop policy if exists financeiro_contas_insert on public.financeiro_contas;
create policy financeiro_contas_insert
  on public.financeiro_contas
  for insert to authenticated
  with check (public.has_company_module(company_id, 'financeiro'));

drop policy if exists financeiro_contas_update on public.financeiro_contas;
create policy financeiro_contas_update
  on public.financeiro_contas
  for update to authenticated
  using (public.has_company_module(company_id, 'financeiro'))
  with check (public.has_company_module(company_id, 'financeiro'));

-- ── RLS: fornecedores ─────────────────────────────────────────────────────────

drop policy if exists fornecedores_select_member_company on public.fornecedores;
create policy fornecedores_select_member_company
  on public.fornecedores
  for select to authenticated
  using (
    public.has_company_module(company_id, 'fornecedores')
    or public.has_company_module(company_id, 'estoque')
    or public.has_company_module(company_id, 'financeiro')
  );

drop policy if exists fornecedores_insert_member_company on public.fornecedores;
create policy fornecedores_insert_member_company
  on public.fornecedores
  for insert to authenticated
  with check (public.has_company_module(company_id, 'fornecedores'));

drop policy if exists fornecedores_update_member_company on public.fornecedores;
create policy fornecedores_update_member_company
  on public.fornecedores
  for update to authenticated
  using (public.has_company_module(company_id, 'fornecedores'))
  with check (public.has_company_module(company_id, 'fornecedores'));

drop policy if exists fornecedores_delete_member_company on public.fornecedores;
create policy fornecedores_delete_member_company
  on public.fornecedores
  for delete to authenticated
  using (public.has_company_module(company_id, 'fornecedores'));

-- ── RLS: vendas / PDV ─────────────────────────────────────────────────────────

drop policy if exists vendas_select_member on public.vendas;
create policy vendas_select_member
  on public.vendas
  for select to authenticated
  using (public.can_read_vendas(company_id));

drop policy if exists vendas_insert_member on public.vendas;
create policy vendas_insert_member
  on public.vendas
  for insert to authenticated
  with check (public.has_company_module(company_id, 'pdv'));

drop policy if exists vendas_update_member on public.vendas;
create policy vendas_update_member
  on public.vendas
  for update to authenticated
  using (
    public.has_company_module(company_id, 'pdv')
    or public.has_company_module(company_id, 'lancamentos')
    or public.has_company_module(company_id, 'cancelar_venda')
  )
  with check (
    public.has_company_module(company_id, 'pdv')
    or public.has_company_module(company_id, 'lancamentos')
    or public.has_company_module(company_id, 'cancelar_venda')
  );

drop policy if exists venda_itens_select_member on public.venda_itens;
create policy venda_itens_select_member
  on public.venda_itens
  for select to authenticated
  using (public.can_read_vendas(company_id));

drop policy if exists venda_itens_insert_member on public.venda_itens;
create policy venda_itens_insert_member
  on public.venda_itens
  for insert to authenticated
  with check (public.has_company_module(company_id, 'pdv'));

-- ── RLS: oficina ──────────────────────────────────────────────────────────────

drop policy if exists ordens_servico_select_member on public.ordens_servico;
create policy ordens_servico_select_member
  on public.ordens_servico
  for select to authenticated
  using (
    public.has_company_module(company_id, 'oficina')
    or public.has_company_module(company_id, 'relatorios')
    or public.has_company_module(company_id, 'clientes')
  );

drop policy if exists ordens_servico_insert_member on public.ordens_servico;
create policy ordens_servico_insert_member
  on public.ordens_servico
  for insert to authenticated
  with check (public.has_company_module(company_id, 'oficina'));

drop policy if exists ordens_servico_update_member on public.ordens_servico;
create policy ordens_servico_update_member
  on public.ordens_servico
  for update to authenticated
  using (public.has_company_module(company_id, 'oficina'))
  with check (public.has_company_module(company_id, 'oficina'));

drop policy if exists ordens_servico_delete_member on public.ordens_servico;
create policy ordens_servico_delete_member
  on public.ordens_servico
  for delete to authenticated
  using (public.has_company_module(company_id, 'oficina'));

drop policy if exists os_itens_select_member on public.os_itens;
create policy os_itens_select_member
  on public.os_itens
  for select to authenticated
  using (
    public.has_company_module(company_id, 'oficina')
    or public.has_company_module(company_id, 'relatorios')
  );

drop policy if exists os_itens_insert_member on public.os_itens;
create policy os_itens_insert_member
  on public.os_itens
  for insert to authenticated
  with check (public.has_company_module(company_id, 'oficina'));

drop policy if exists os_itens_update_member on public.os_itens;
create policy os_itens_update_member
  on public.os_itens
  for update to authenticated
  using (public.has_company_module(company_id, 'oficina'))
  with check (public.has_company_module(company_id, 'oficina'));

drop policy if exists os_itens_delete_member on public.os_itens;
create policy os_itens_delete_member
  on public.os_itens
  for delete to authenticated
  using (public.has_company_module(company_id, 'oficina'));

drop policy if exists catalogo_servicos_select_member on public.catalogo_servicos;
create policy catalogo_servicos_select_member
  on public.catalogo_servicos
  for select to authenticated
  using (
    public.has_company_module(company_id, 'oficina')
    or public.has_company_module(company_id, 'orcamentos')
  );

drop policy if exists catalogo_servicos_insert_member on public.catalogo_servicos;
create policy catalogo_servicos_insert_member
  on public.catalogo_servicos
  for insert to authenticated
  with check (public.has_company_module(company_id, 'oficina'));

drop policy if exists catalogo_servicos_update_member on public.catalogo_servicos;
create policy catalogo_servicos_update_member
  on public.catalogo_servicos
  for update to authenticated
  using (public.has_company_module(company_id, 'oficina'))
  with check (public.has_company_module(company_id, 'oficina'));

drop policy if exists catalogo_servicos_delete_member on public.catalogo_servicos;
create policy catalogo_servicos_delete_member
  on public.catalogo_servicos
  for delete to authenticated
  using (public.has_company_module(company_id, 'oficina'));

-- ── RLS: estoque ──────────────────────────────────────────────────────────────

drop policy if exists estoque_itens_select_member_company on public.estoque_itens;
create policy estoque_itens_select_member_company
  on public.estoque_itens
  for select to authenticated
  using (public.can_read_estoque(company_id));

drop policy if exists estoque_itens_insert_member_company on public.estoque_itens;
create policy estoque_itens_insert_member_company
  on public.estoque_itens
  for insert to authenticated
  with check (public.has_company_module(company_id, 'estoque'));

drop policy if exists estoque_itens_update_member_company on public.estoque_itens;
create policy estoque_itens_update_member_company
  on public.estoque_itens
  for update to authenticated
  using (public.has_company_module(company_id, 'estoque'))
  with check (public.has_company_module(company_id, 'estoque'));

drop policy if exists estoque_itens_delete_member_company on public.estoque_itens;
create policy estoque_itens_delete_member_company
  on public.estoque_itens
  for delete to authenticated
  using (public.has_company_module(company_id, 'estoque'));

drop policy if exists estoque_mov_select_member_company on public.estoque_movimentacoes;
create policy estoque_mov_select_member_company
  on public.estoque_movimentacoes
  for select to authenticated
  using (public.can_read_estoque(company_id));

drop policy if exists estoque_mov_insert_member_company on public.estoque_movimentacoes;
create policy estoque_mov_insert_member_company
  on public.estoque_movimentacoes
  for insert to authenticated
  with check (public.has_company_module(company_id, 'estoque'));

drop policy if exists estoque_mov_delete_member_company on public.estoque_movimentacoes;
create policy estoque_mov_delete_member_company
  on public.estoque_movimentacoes
  for delete to authenticated
  using (public.has_company_module(company_id, 'estoque'));

-- ── RLS: orçamentos ───────────────────────────────────────────────────────────

drop policy if exists orcamentos_select_member on public.orcamentos;
create policy orcamentos_select_member
  on public.orcamentos
  for select to authenticated
  using (public.has_company_module(company_id, 'orcamentos'));

drop policy if exists orcamentos_insert_member on public.orcamentos;
create policy orcamentos_insert_member
  on public.orcamentos
  for insert to authenticated
  with check (public.has_company_module(company_id, 'orcamentos'));

drop policy if exists orcamentos_update_member on public.orcamentos;
create policy orcamentos_update_member
  on public.orcamentos
  for update to authenticated
  using (public.has_company_module(company_id, 'orcamentos'))
  with check (public.has_company_module(company_id, 'orcamentos'));

drop policy if exists orcamentos_delete_member on public.orcamentos;
create policy orcamentos_delete_member
  on public.orcamentos
  for delete to authenticated
  using (public.has_company_module(company_id, 'orcamentos'));

drop policy if exists orcamento_itens_select_member on public.orcamento_itens;
create policy orcamento_itens_select_member
  on public.orcamento_itens
  for select to authenticated
  using (public.has_company_module(company_id, 'orcamentos'));

drop policy if exists orcamento_itens_insert_member on public.orcamento_itens;
create policy orcamento_itens_insert_member
  on public.orcamento_itens
  for insert to authenticated
  with check (public.has_company_module(company_id, 'orcamentos'));

drop policy if exists orcamento_itens_update_member on public.orcamento_itens;
create policy orcamento_itens_update_member
  on public.orcamento_itens
  for update to authenticated
  using (public.has_company_module(company_id, 'orcamentos'))
  with check (public.has_company_module(company_id, 'orcamentos'));

drop policy if exists orcamento_itens_delete_member on public.orcamento_itens;
create policy orcamento_itens_delete_member
  on public.orcamento_itens
  for delete to authenticated
  using (public.has_company_module(company_id, 'orcamentos'));

-- ── RLS: pedidos ──────────────────────────────────────────────────────────────

drop policy if exists pedidos_pecas_select_member_company on public.pedidos_pecas;
create policy pedidos_pecas_select_member_company
  on public.pedidos_pecas
  for select to authenticated
  using (public.has_company_module(company_id, 'pedidos'));

drop policy if exists pedidos_pecas_insert_member_company on public.pedidos_pecas;
create policy pedidos_pecas_insert_member_company
  on public.pedidos_pecas
  for insert to authenticated
  with check (public.has_company_module(company_id, 'pedidos'));

drop policy if exists pedidos_pecas_update_member_company on public.pedidos_pecas;
create policy pedidos_pecas_update_member_company
  on public.pedidos_pecas
  for update to authenticated
  using (public.has_company_module(company_id, 'pedidos'))
  with check (public.has_company_module(company_id, 'pedidos'));

drop policy if exists pedidos_pecas_delete_member_company on public.pedidos_pecas;
create policy pedidos_pecas_delete_member_company
  on public.pedidos_pecas
  for delete to authenticated
  using (public.has_company_module(company_id, 'pedidos'));

-- ── RLS: clientes / bikes ─────────────────────────────────────────────────────

drop policy if exists clientes_select_member_company on public.clientes;
create policy clientes_select_member_company
  on public.clientes
  for select to authenticated
  using (public.has_company_module(company_id, 'clientes'));

drop policy if exists clientes_insert_member_company on public.clientes;
create policy clientes_insert_member_company
  on public.clientes
  for insert to authenticated
  with check (public.has_company_module(company_id, 'clientes'));

drop policy if exists clientes_update_member_company on public.clientes;
create policy clientes_update_member_company
  on public.clientes
  for update to authenticated
  using (public.has_company_module(company_id, 'clientes'))
  with check (public.has_company_module(company_id, 'clientes'));

drop policy if exists clientes_delete_member_company on public.clientes;
create policy clientes_delete_member_company
  on public.clientes
  for delete to authenticated
  using (public.has_company_module(company_id, 'clientes'));

drop policy if exists bicicletas_select_member_company on public.bicicletas;
create policy bicicletas_select_member_company
  on public.bicicletas
  for select to authenticated
  using (public.has_company_module(company_id, 'clientes'));

drop policy if exists bicicletas_insert_member_company on public.bicicletas;
create policy bicicletas_insert_member_company
  on public.bicicletas
  for insert to authenticated
  with check (public.has_company_module(company_id, 'clientes'));

drop policy if exists bicicletas_update_member_company on public.bicicletas;
create policy bicicletas_update_member_company
  on public.bicicletas
  for update to authenticated
  using (public.has_company_module(company_id, 'clientes'))
  with check (public.has_company_module(company_id, 'clientes'));

drop policy if exists bicicletas_delete_member_company on public.bicicletas;
create policy bicicletas_delete_member_company
  on public.bicicletas
  for delete to authenticated
  using (public.has_company_module(company_id, 'clientes'));

-- ── Patch RPCs SECURITY DEFINER (bypass RLS) ──────────────────────────────────

do $$
declare
  r record;
  def text;
  new_def text;
  module_name text;
begin
  for r in
    select p.oid, p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'pdv_finalizar_venda',
        'pdv_cancelar_venda',
        'pdv_estornar_item_venda',
        'pdv_ajustar_data_venda',
        'os_faturar',
        'os_baixar_item_estoque',
        'os_estornar_item_estoque',
        'os_estornar_baixas_os',
        'financeiro_registrar_pagamento',
        'financeiro_registrar_recebimento',
        'financeiro_cancelar_conta_receber',
        'financeiro_registrar_movimentacao',
        'financeiro_garantir_conta_caixa',
        'registrar_montagem_kit',
        'registrar_desmontagem_kit'
      )
  loop
    def := pg_get_functiondef(r.oid);
    module_name := case r.proname
      when 'pdv_finalizar_venda' then 'pdv'
      when 'pdv_cancelar_venda' then 'cancelar_venda'
      when 'pdv_estornar_item_venda' then 'cancelar_venda'
      when 'pdv_ajustar_data_venda' then 'lancamentos'
      when 'os_faturar' then 'oficina'
      when 'os_baixar_item_estoque' then 'oficina'
      when 'os_estornar_item_estoque' then 'oficina'
      when 'os_estornar_baixas_os' then 'oficina'
      when 'financeiro_registrar_pagamento' then 'financeiro'
      when 'financeiro_registrar_recebimento' then 'financeiro'
      when 'financeiro_cancelar_conta_receber' then 'financeiro'
      when 'financeiro_registrar_movimentacao' then 'financeiro'
      when 'financeiro_garantir_conta_caixa' then 'financeiro'
      when 'registrar_montagem_kit' then 'estoque'
      when 'registrar_desmontagem_kit' then 'estoque'
      else 'mais'
    end;

    -- Já patchado? pula
    if def like '%assert_company_module%' then
      continue;
    end if;

    new_def := def;

    -- Troca checks de membership por assert de módulo (várias formas usadas no código).
    new_def := regexp_replace(
      new_def,
      'if not public\.is_member_of_company\(([^)]+)\) then\s*raise exception ''[^'']*'';\s*end if;',
      'perform public.assert_company_module(\1, ''' || module_name || ''');',
      'gi'
    );

    -- Forma em uma linha com raise diferente
    if new_def = def then
      new_def := regexp_replace(
        new_def,
        'if not public\.is_member_of_company\(([^)]+)\) then raise exception ''[^'']*''; end if;',
        'perform public.assert_company_module(\1, ''' || module_name || ''');',
        'gi'
      );
    end if;

    if new_def is distinct from def then
      execute new_def;
      raise notice 'RBAC patch aplicado: %(%)', r.proname, r.args;
    else
      raise warning 'RBAC patch NÃO aplicado (padrão não encontrado): %(%)', r.proname, r.args;
    end if;
  end loop;
end;
$$;
