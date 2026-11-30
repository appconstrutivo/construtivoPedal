-- Quem tem A pagar / A receber precisa ler contas financeiras (destino do pagamento)
-- e poder garantir o caixa padrão da loja — sem liberar a aba Contas.

create or replace function public.has_financeiro_conta_operacional(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_company_module(p_company_id, 'financeiro.contas')
      or public.has_company_module(p_company_id, 'financeiro.pagar')
      or public.has_company_module(p_company_id, 'financeiro.receber')
      or public.has_company_module(p_company_id, 'financeiro.caixa')
      or public.has_company_module(p_company_id, 'financeiro.extrato');
$$;

grant execute on function public.has_financeiro_conta_operacional(uuid) to authenticated;

drop policy if exists financeiro_contas_select on public.financeiro_contas;
create policy financeiro_contas_select
  on public.financeiro_contas
  for select
  to authenticated
  using (public.has_financeiro_conta_operacional(company_id));

-- INSERT/UPDATE de contas financeiras continua só na aba Contas
drop policy if exists financeiro_contas_insert on public.financeiro_contas;
create policy financeiro_contas_insert
  on public.financeiro_contas
  for insert
  to authenticated
  with check (public.has_company_module(company_id, 'financeiro.contas'));

drop policy if exists financeiro_contas_update on public.financeiro_contas;
create policy financeiro_contas_update
  on public.financeiro_contas
  for update
  to authenticated
  using (public.has_company_module(company_id, 'financeiro.contas'))
  with check (public.has_company_module(company_id, 'financeiro.contas'));

create or replace function public.financeiro_garantir_conta_caixa(
  p_company_id uuid,
  p_store_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.has_financeiro_conta_operacional(p_company_id) then
    raise exception 'Sem permissão para o módulo "financeiro.contas" nesta empresa.';
  end if;

  select c.id into v_id
  from public.financeiro_contas c
  where c.company_id = p_company_id
    and c.store_id = p_store_id
    and c.tipo = 'caixa'
    and c.ativo = true
  order by c.created_at
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  -- Criar caixa padrão: só quem gerencia Contas; demais papéis só usam se já existir.
  if not public.has_company_module(p_company_id, 'financeiro.contas') then
    raise exception
      'Caixa da loja ainda não foi criado. Peça a um administrador para abrir a aba Contas uma vez.';
  end if;

  insert into public.financeiro_contas (company_id, store_id, nome, tipo, saldo_atual)
  values (p_company_id, p_store_id, 'Caixa da loja', 'caixa', 0)
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.financeiro_garantir_conta_caixa(uuid, uuid) to authenticated;
