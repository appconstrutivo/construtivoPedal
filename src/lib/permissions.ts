import type { NavKey } from '../layout/AppShell'

/** Papéis persistidos em company_memberships / user_profiles. */
export type AppRole = 'owner' | 'admin' | 'manager' | 'sales' | 'cashier' | 'mechanic'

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
 * Módulos liberados por papel (front).
 * Espelhado no backend em `has_company_module` (migração 092).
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

export function canAccessNav(role: string | null | undefined, nav: NavKey): boolean {
  return ROLE_NAV_ACCESS[normalizeRole(role)].includes(nav)
}

export function allowedNavKeys(role: string | null | undefined): NavKey[] {
  return [...ROLE_NAV_ACCESS[normalizeRole(role)]]
}

export function canManageTeam(role: string | null | undefined): boolean {
  const r = normalizeRole(role)
  return r === 'owner' || r === 'admin'
}

export function canEditEmpresa(role: string | null | undefined): boolean {
  return canManageTeam(role)
}

export function canCreateStore(role: string | null | undefined): boolean {
  return canManageTeam(role)
}

/** Cancelar venda / estorno — owner, admin e gerente (espelha módulo cancelar_venda no backend). */
export function canCancelVenda(role: string | null | undefined): boolean {
  const r = normalizeRole(role)
  return r === 'owner' || r === 'admin' || r === 'manager'
}

export function firstAllowedNav(role: string | null | undefined): NavKey {
  return allowedNavKeys(role)[0] ?? 'inicio'
}
