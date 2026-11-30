-- Complemento RBAC: kits, locais, agenda e pós-venda.
-- Remove políticas antigas (membership) e recria com has_company_module.

create or replace function public._rbac_drop_all_policies(p_table text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = p_table
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, p_table);
  end loop;
end;
$$;

-- Kits / versões / componentes
do $$
begin
  perform public._rbac_drop_all_policies('estoque_kits');
  create policy estoque_kits_select_rbac on public.estoque_kits
    for select to authenticated using (public.can_read_estoque(company_id));
  create policy estoque_kits_insert_rbac on public.estoque_kits
    for insert to authenticated with check (public.has_company_module(company_id, 'estoque'));
  create policy estoque_kits_update_rbac on public.estoque_kits
    for update to authenticated
    using (public.has_company_module(company_id, 'estoque'))
    with check (public.has_company_module(company_id, 'estoque'));
  create policy estoque_kits_delete_rbac on public.estoque_kits
    for delete to authenticated using (public.has_company_module(company_id, 'estoque'));

  perform public._rbac_drop_all_policies('estoque_kit_componentes');
  create policy estoque_kit_componentes_select_rbac on public.estoque_kit_componentes
    for select to authenticated using (public.can_read_estoque(company_id));
  create policy estoque_kit_componentes_insert_rbac on public.estoque_kit_componentes
    for insert to authenticated with check (public.has_company_module(company_id, 'estoque'));
  create policy estoque_kit_componentes_update_rbac on public.estoque_kit_componentes
    for update to authenticated
    using (public.has_company_module(company_id, 'estoque'))
    with check (public.has_company_module(company_id, 'estoque'));
  create policy estoque_kit_componentes_delete_rbac on public.estoque_kit_componentes
    for delete to authenticated using (public.has_company_module(company_id, 'estoque'));

  perform public._rbac_drop_all_policies('estoque_kit_versoes');
  create policy estoque_kit_versoes_select_rbac on public.estoque_kit_versoes
    for select to authenticated using (public.can_read_estoque(company_id));
  create policy estoque_kit_versoes_insert_rbac on public.estoque_kit_versoes
    for insert to authenticated with check (public.has_company_module(company_id, 'estoque'));
  create policy estoque_kit_versoes_update_rbac on public.estoque_kit_versoes
    for update to authenticated
    using (public.has_company_module(company_id, 'estoque'))
    with check (public.has_company_module(company_id, 'estoque'));
  create policy estoque_kit_versoes_delete_rbac on public.estoque_kit_versoes
    for delete to authenticated using (public.has_company_module(company_id, 'estoque'));

  perform public._rbac_drop_all_policies('estoque_kit_montagens');
  create policy estoque_kit_montagens_select_rbac on public.estoque_kit_montagens
    for select to authenticated using (public.can_read_estoque(company_id));
  create policy estoque_kit_montagens_insert_rbac on public.estoque_kit_montagens
    for insert to authenticated with check (public.has_company_module(company_id, 'estoque'));
  create policy estoque_kit_montagens_update_rbac on public.estoque_kit_montagens
    for update to authenticated
    using (public.has_company_module(company_id, 'estoque'))
    with check (public.has_company_module(company_id, 'estoque'));

  perform public._rbac_drop_all_policies('estoque_kit_montagem_itens');
  create policy estoque_kit_montagem_itens_select_rbac on public.estoque_kit_montagem_itens
    for select to authenticated using (public.can_read_estoque(company_id));
  create policy estoque_kit_montagem_itens_insert_rbac on public.estoque_kit_montagem_itens
    for insert to authenticated with check (public.has_company_module(company_id, 'estoque'));

  perform public._rbac_drop_all_policies('estoque_locais');
  create policy estoque_locais_select_rbac on public.estoque_locais
    for select to authenticated using (public.can_read_estoque(company_id));
  create policy estoque_locais_insert_rbac on public.estoque_locais
    for insert to authenticated with check (public.has_company_module(company_id, 'estoque'));
  create policy estoque_locais_update_rbac on public.estoque_locais
    for update to authenticated
    using (public.has_company_module(company_id, 'estoque'))
    with check (public.has_company_module(company_id, 'estoque'));
  create policy estoque_locais_delete_rbac on public.estoque_locais
    for delete to authenticated using (public.has_company_module(company_id, 'estoque'));
end;
$$;

-- Agenda
do $$
begin
  perform public._rbac_drop_all_policies('calendario_eventos');
  create policy calendario_eventos_select_rbac on public.calendario_eventos
    for select to authenticated using (public.has_company_module(company_id, 'inicio'));
  create policy calendario_eventos_insert_rbac on public.calendario_eventos
    for insert to authenticated with check (public.has_company_module(company_id, 'inicio'));
  create policy calendario_eventos_update_rbac on public.calendario_eventos
    for update to authenticated
    using (public.has_company_module(company_id, 'inicio'))
    with check (public.has_company_module(company_id, 'inicio'));
  create policy calendario_eventos_delete_rbac on public.calendario_eventos
    for delete to authenticated using (public.has_company_module(company_id, 'inicio'));

  perform public._rbac_drop_all_policies('calendario_tipos_evento');
  create policy calendario_tipos_evento_select_rbac on public.calendario_tipos_evento
    for select to authenticated using (public.has_company_module(company_id, 'inicio'));
  create policy calendario_tipos_evento_insert_rbac on public.calendario_tipos_evento
    for insert to authenticated with check (public.has_company_module(company_id, 'inicio'));
  create policy calendario_tipos_evento_update_rbac on public.calendario_tipos_evento
    for update to authenticated
    using (public.has_company_module(company_id, 'inicio'))
    with check (public.has_company_module(company_id, 'inicio'));
  create policy calendario_tipos_evento_delete_rbac on public.calendario_tipos_evento
    for delete to authenticated using (public.has_company_module(company_id, 'inicio'));
end;
$$;

-- Pós-venda
do $$
begin
  perform public._rbac_drop_all_policies('pos_venda_lembretes');
  create policy pos_venda_lembretes_select_rbac on public.pos_venda_lembretes
    for select to authenticated using (public.has_company_module(company_id, 'clientes'));
  create policy pos_venda_lembretes_insert_rbac on public.pos_venda_lembretes
    for insert to authenticated with check (public.has_company_module(company_id, 'clientes'));
  create policy pos_venda_lembretes_update_rbac on public.pos_venda_lembretes
    for update to authenticated
    using (public.has_company_module(company_id, 'clientes'))
    with check (public.has_company_module(company_id, 'clientes'));

  perform public._rbac_drop_all_policies('pos_venda_regras');
  create policy pos_venda_regras_select_rbac on public.pos_venda_regras
    for select to authenticated using (public.has_company_module(company_id, 'clientes'));
  create policy pos_venda_regras_insert_rbac on public.pos_venda_regras
    for insert to authenticated with check (public.has_company_module(company_id, 'clientes'));
  create policy pos_venda_regras_update_rbac on public.pos_venda_regras
    for update to authenticated
    using (public.has_company_module(company_id, 'clientes'))
    with check (public.has_company_module(company_id, 'clientes'));
  create policy pos_venda_regras_delete_rbac on public.pos_venda_regras
    for delete to authenticated using (public.has_company_module(company_id, 'clientes'));
end;
$$;

drop function if exists public._rbac_drop_all_policies(text);
