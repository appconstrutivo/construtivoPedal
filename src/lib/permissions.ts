import type { NavKey } from '../layout/AppShell'

/** Papéis persistidos em company_memberships / user_profiles. */
export type AppRole = 'owner' | 'admin' | 'manager' | 'sales' | 'cashier' | 'mechanic'

/** Subáreas do Financeiro (abas). */
export type FinanceiroSubModule =
  | 'financeiro.caixa'
  | 'financeiro.receber'
  | 'financeiro.pagar'
  | 'financeiro.contas'
  | 'financeiro.extrato'

/** Módulos de negócio (nav + ações sensíveis + subáreas). */
export type AppModule =
  | NavKey
  | 'equipe'
  | 'empresa'
  | 'lojas'
  | 'cancelar_venda'
  | FinanceiroSubModule

export type CustomizableModuleDef = {
  key: AppModule
  label: string
  hint: string
  children?: readonly CustomizableModuleDef[]
}

export const APP_ROLES: AppRole[] = [
  'owner',
  'admin',
  'manager',
  'sales',
  'cashier',
  'mechanic',
]

/** Papéis atribuíveis a funcionários (não inclui owner). */
export const ASSIGNABLE_ROLES: Exclude<AppRole, 'owner'>[] = [
  'admin',
  'manager',
  'sales',
  'cashier',
  'mechanic',
]

export const FINANCEIRO_SUBMODULES: readonly CustomizableModuleDef[] = [
  { key: 'financeiro.caixa', label: 'Caixa', hint: 'Resumo do dia e saldos' },
  { key: 'financeiro.receber', label: 'A receber', hint: 'Entradas e títulos a receber (sensível)' },
  { key: 'financeiro.pagar', label: 'A pagar', hint: 'Contas a pagar e pagas' },
  { key: 'financeiro.contas', label: 'Contas', hint: 'Contas financeiras / caixas' },
  { key: 'financeiro.extrato', label: 'Extrato', hint: 'Movimentações e fluxo' },
]

/**
 * Módulos personalizáveis por membro (exceções em cima do papel).
 * inicio/mais ficam sempre ligados para não trancar o usuário.
 */
export const CUSTOMIZABLE_MODULES: readonly CustomizableModuleDef[] = [
  { key: 'oficina', label: 'Oficina', hint: 'Ordens de serviço e catálogo' },
  { key: 'pdv', label: 'PDV', hint: 'Vendas no balcão' },
  { key: 'orcamentos', label: 'Orçamentos', hint: 'Propostas e aprovações' },
  {
    key: 'financeiro',
    label: 'Financeiro',
    hint: 'Acesso ao módulo — detalhe as abas abaixo',
    children: FINANCEIRO_SUBMODULES,
  },
  { key: 'lancamentos', label: 'Lançamentos', hint: 'Histórico de vendas e cancelamentos' },
  { key: 'estoque', label: 'Estoque', hint: 'Itens, kits e movimentações' },
  { key: 'pedidos', label: 'Pedidos', hint: 'Pedidos de peças' },
  { key: 'clientes', label: 'Clientes', hint: 'Clientes, bikes e pós-venda' },
  { key: 'fornecedores', label: 'Fornecedores', hint: 'Cadastro de fornecedores' },
  { key: 'relatorios', label: 'Relatórios', hint: 'Vendas, resultado e indicadores' },
  { key: 'cancelar_venda', label: 'Cancelar venda', hint: 'Ação sensível em Lançamentos' },
]

export function flattenCustomizableModules(
  defs: readonly CustomizableModuleDef[] = CUSTOMIZABLE_MODULES,
): CustomizableModuleDef[] {
  const out: CustomizableModuleDef[] = []
  for (const d of defs) {
    out.push(d)
    if (d.children?.length) out.push(...flattenCustomizableModules(d.children))
  }
  return out
}

const ROLE_LABELS: Record<AppRole, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  manager: 'Gerente',
  sales: 'Vendas',
  cashier: 'Caixa',
  mechanic: 'Mecânico',
}

const ROLE_HINTS: Record<Exclude<AppRole, 'owner'>, string> = {
  admin: 'Acesso amplo, inclusive equipe e configurações.',
  manager: 'Opera a loja: vendas, oficina, estoque e financeiro.',
  sales: 'PDV, orçamentos, clientes e estoque — sem financeiro.',
  cashier: 'Foco em PDV, clientes e lançamentos.',
  mechanic: 'Oficina, orçamentos, estoque e pedidos.',
}

/**
 * Módulos liberados por papel (padrão).
 * Espelhado no backend em `role_has_module` (migração 093).
 */
const ROLE_NAV_ACCESS: Record<AppRole, readonly NavKey[]> = {
  owner: [
    'inicio',
    'oficina',
    'pdv',
    'orcamentos',
    'financeiro',
    'lancamentos',
    'estoque',
    'pedidos',
    'clientes',
    'fornecedores',
    'relatorios',
    'mais',
  ],
  admin: [
    'inicio',
    'oficina',
    'pdv',
    'orcamentos',
    'financeiro',
    'lancamentos',
    'estoque',
    'pedidos',
    'clientes',
    'fornecedores',
    'relatorios',
    'mais',
  ],
  manager: [
    'inicio',
    'oficina',
    'pdv',
    'orcamentos',
    'financeiro',
    'lancamentos',
    'estoque',
    'pedidos',
    'clientes',
    'fornecedores',
    'relatorios',
    'mais',
  ],
  sales: [
    'inicio',
    'oficina',
    'pdv',
    'orcamentos',
    'lancamentos',
    'estoque',
    'pedidos',
    'clientes',
    'mais',
  ],
  cashier: ['inicio', 'pdv', 'lancamentos', 'clientes', 'mais'],
  mechanic: ['inicio', 'oficina', 'orcamentos', 'estoque', 'pedidos', 'clientes', 'mais'],
}

const ALL_NAV_KEYS: NavKey[] = [
  'inicio',
  'oficina',
  'pdv',
  'orcamentos',
  'financeiro',
  'lancamentos',
  'estoque',
  'pedidos',
  'clientes',
  'fornecedores',
  'relatorios',
  'mais',
]

export type ModuleOverrides = Partial<Record<AppModule, boolean>>

export function normalizeRole(role: string | null | undefined): AppRole {
  const raw = (role ?? '').trim().toLowerCase()
  if (raw === 'seller') return 'sales'
  if ((APP_ROLES as string[]).includes(raw)) return raw as AppRole
  return 'cashier'
}

export function labelPapel(role: string | null | undefined): string {
  return ROLE_LABELS[normalizeRole(role)] ?? role ?? '—'
}

export function hintPapel(role: Exclude<AppRole, 'owner'>): string {
  return ROLE_HINTS[role]
}

export function roleHasModule(role: string | null | undefined, module: string): boolean {
  const r = normalizeRole(role)
  const mod = module.trim().toLowerCase()
  if (r === 'owner' || r === 'admin') return true

  if (mod.includes('.')) {
    const parent = mod.split('.')[0] ?? ''
    return roleHasModule(r, parent)
  }

  if (mod === 'equipe' || mod === 'empresa' || mod === 'lojas') return false
  if (mod === 'cancelar_venda') return r === 'manager'
  if (ALL_NAV_KEYS.includes(mod as NavKey)) {
    return ROLE_NAV_ACCESS[r].includes(mod as NavKey)
  }
  return false
}

export function applyModuleOverrides(
  role: string | null | undefined,
  overrides: ModuleOverrides | null | undefined,
  module: string,
): boolean {
  if (normalizeRole(role) === 'owner') return true
  const mod = module.trim().toLowerCase()

  if (mod.includes('.')) {
    const parent = mod.split('.')[0] ?? ''
    if (!applyModuleOverrides(role, overrides, parent)) return false
    if (overrides && Object.prototype.hasOwnProperty.call(overrides, mod)) {
      return Boolean(overrides[mod as AppModule])
    }
    // Pai ligado → subáreas liberadas por padrão.
    return true
  }

  if (overrides && Object.prototype.hasOwnProperty.call(overrides, mod)) {
    return Boolean(overrides[mod as AppModule])
  }
  return roleHasModule(role, mod)
}

/** Acesso a aba/subárea (ex.: financeiro.pagar), usando lista efetiva da sessão. */
export function canAccessModule(
  role: string | null | undefined,
  module: string,
  modules?: Iterable<string> | null,
): boolean {
  const mod = module.trim().toLowerCase()
  if (modules) {
    const set = modules instanceof Set ? modules : new Set([...modules].map((m) => m.toLowerCase()))
    if (mod.includes('.')) {
      const parent = mod.split('.')[0] ?? ''
      if (!set.has(parent)) return false
      // Lista do servidor inclui o submódulo quando liberado.
      return set.has(mod)
    }
    return set.has(mod)
  }
  return roleHasModule(role, mod)
}

export function effectiveModules(
  role: string | null | undefined,
  overrides?: ModuleOverrides | null,
  fromServer?: string[] | null,
): Set<string> {
  if (fromServer && fromServer.length > 0) {
    return new Set(fromServer.map((m) => m.toLowerCase()))
  }
  const set = new Set<string>()
  for (const nav of ALL_NAV_KEYS) {
    if (applyModuleOverrides(role, overrides, nav)) set.add(nav)
  }
  for (const extra of ['equipe', 'empresa', 'lojas', 'cancelar_venda'] as AppModule[]) {
    if (applyModuleOverrides(role, overrides, extra)) set.add(extra)
  }
  return set
}

export function canAccessNav(
  role: string | null | undefined,
  nav: NavKey,
  modules?: Iterable<string> | null,
): boolean {
  if (modules) {
    const set = modules instanceof Set ? modules : new Set([...modules].map((m) => m.toLowerCase()))
    return set.has(nav)
  }
  return ROLE_NAV_ACCESS[normalizeRole(role)].includes(nav)
}

export function allowedNavKeys(
  role: string | null | undefined,
  modules?: Iterable<string> | null,
): NavKey[] {
  if (modules) {
    const set = modules instanceof Set ? modules : new Set([...modules].map((m) => m.toLowerCase()))
    return ALL_NAV_KEYS.filter((k) => set.has(k))
  }
  return [...ROLE_NAV_ACCESS[normalizeRole(role)]]
}

export function canManageTeam(
  role: string | null | undefined,
  modules?: Iterable<string> | null,
): boolean {
  if (modules) {
    const set = modules instanceof Set ? modules : new Set([...modules].map((m) => m.toLowerCase()))
    return set.has('equipe') || normalizeRole(role) === 'owner'
  }
  const r = normalizeRole(role)
  return r === 'owner' || r === 'admin'
}

export function canEditEmpresa(
  role: string | null | undefined,
  modules?: Iterable<string> | null,
): boolean {
  if (modules) {
    const set = modules instanceof Set ? modules : new Set([...modules].map((m) => m.toLowerCase()))
    return set.has('empresa') || normalizeRole(role) === 'owner'
  }
  return canManageTeam(role)
}

export function canCreateStore(
  role: string | null | undefined,
  modules?: Iterable<string> | null,
): boolean {
  if (modules) {
    const set = modules instanceof Set ? modules : new Set([...modules].map((m) => m.toLowerCase()))
    return set.has('lojas') || normalizeRole(role) === 'owner'
  }
  return canManageTeam(role)
}

/** Cancelar venda / estorno — papel ou override (módulo cancelar_venda). */
export function canCancelVenda(
  role: string | null | undefined,
  modules?: Iterable<string> | null,
): boolean {
  if (modules) {
    const set = modules instanceof Set ? modules : new Set([...modules].map((m) => m.toLowerCase()))
    return set.has('cancelar_venda')
  }
  const r = normalizeRole(role)
  return r === 'owner' || r === 'admin' || r === 'manager'
}

export function firstAllowedNav(
  role: string | null | undefined,
  modules?: Iterable<string> | null,
): NavKey {
  return allowedNavKeys(role, modules)[0] ?? 'inicio'
}

export function overridesFromEffective(
  role: string | null | undefined,
  enabled: Record<string, boolean>,
): ModuleOverrides {
  const out: ModuleOverrides = {}
  for (const { key } of flattenCustomizableModules()) {
    const base = applyModuleOverrides(role, {}, key)
    const next = Boolean(enabled[key])
    if (next !== base) out[key] = next
  }
  return out
}

export type FinanceiroAbaKey = 'caixa' | 'receber' | 'pagar' | 'contas' | 'extrato'

export function financeiroAbaModule(aba: FinanceiroAbaKey): FinanceiroSubModule {
  return `financeiro.${aba}` as FinanceiroSubModule
}

export function allowedFinanceiroAbas(
  role: string | null | undefined,
  modules?: Iterable<string> | null,
): FinanceiroAbaKey[] {
  const abas: FinanceiroAbaKey[] = ['caixa', 'receber', 'pagar', 'contas', 'extrato']
  return abas.filter((a) => canAccessModule(role, financeiroAbaModule(a), modules))
}
