import { supabase } from '../lib/supabaseClient'
import type { AppRole, ModuleOverrides } from '../lib/permissions'

export type EquipeMembro = {
  membership_id: string
  user_id: string
  role: string
  is_active: boolean
  full_name: string | null
  email: string
  created_at: string
  has_overrides?: boolean
}

export type MembroPermissoes = {
  membership_id: string
  user_id: string
  role: string
  is_active: boolean
  module_overrides: ModuleOverrides
  full_name: string | null
  email: string
}

export type EquipeConvite = {
  id: string
  company_id: string
  email: string
  full_name: string | null
  role: string
  token: string
  status: 'pending' | 'accepted' | 'revoked' | 'expired' | string
  invited_by: string | null
  accepted_user_id: string | null
  accepted_at: string | null
  expires_at: string
  created_at: string
  updated_at: string
}

export type ConvitePreview = {
  company_name: string
  email: string
  full_name: string | null
  role: string
  expires_at: string
  status: string
}

function rpcError(error: { message?: string } | null, fallback: string): Error {
  return new Error(error?.message ?? fallback)
}

export async function listarEquipe(companyId: string): Promise<EquipeMembro[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('list_company_team', {
    p_company_id: companyId,
  })
  if (error) throw rpcError(error, 'Erro ao listar equipe.')
  return (data ?? []) as EquipeMembro[]
}

export async function listarConvites(companyId: string): Promise<EquipeConvite[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('list_company_invites', {
    p_company_id: companyId,
  })
  if (error) throw rpcError(error, 'Erro ao listar convites.')
  return (data ?? []) as EquipeConvite[]
}

export async function criarConvite(input: {
  companyId: string
  email: string
  role: Exclude<AppRole, 'owner'>
  fullName?: string
}): Promise<EquipeConvite> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('create_company_invite', {
    p_company_id: input.companyId,
    p_email: input.email.trim(),
    p_role: input.role,
    p_full_name: input.fullName?.trim() || null,
  })
  if (error) throw rpcError(error, 'Erro ao criar convite.')
  return data as EquipeConvite
}

export async function revogarConvite(inviteId: string): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).rpc('revoke_company_invite', {
    p_invite_id: inviteId,
  })
  if (error) throw rpcError(error, 'Erro ao revogar convite.')
}

export async function atualizarPapelMembro(
  membershipId: string,
  role: Exclude<AppRole, 'owner'>,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).rpc('update_company_member_role', {
    p_membership_id: membershipId,
    p_role: role,
  })
  if (error) throw rpcError(error, 'Erro ao atualizar papel.')
}

export async function definirMembroAtivo(membershipId: string, ativo: boolean): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).rpc('set_company_member_active', {
    p_membership_id: membershipId,
    p_active: ativo,
  })
  if (error) throw rpcError(error, 'Erro ao atualizar status do membro.')
}

export async function previewConvite(token: string): Promise<ConvitePreview | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('preview_company_invite', {
    p_token: token,
  })
  if (error) throw rpcError(error, 'Erro ao carregar convite.')
  const row = Array.isArray(data) ? data[0] : data
  return (row as ConvitePreview) ?? null
}

export async function aceitarConvite(token: string): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('accept_company_invite', {
    p_token: token,
  })
  if (error) throw rpcError(error, 'Erro ao aceitar convite.')
  return data as string
}

export function linkConvite(token: string): string {
  if (typeof window === 'undefined') return `/?convite=${encodeURIComponent(token)}`
  return `${window.location.origin}/?convite=${encodeURIComponent(token)}`
}

export async function obterMeusModulos(companyId: string): Promise<string[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('get_my_effective_modules', {
    p_company_id: companyId,
  })
  if (error) throw rpcError(error, 'Erro ao carregar permissões.')
  return (data ?? []) as string[]
}

export async function obterPermissoesMembro(membershipId: string): Promise<MembroPermissoes> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('get_member_permissions', {
    p_membership_id: membershipId,
  })
  if (error) throw rpcError(error, 'Erro ao carregar permissões do membro.')
  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error('Membro não encontrado.')
  return {
    ...row,
    module_overrides: (row.module_overrides ?? {}) as ModuleOverrides,
  } as MembroPermissoes
}

export async function salvarOverridesMembro(
  membershipId: string,
  overrides: ModuleOverrides,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).rpc('set_member_module_overrides', {
    p_membership_id: membershipId,
    p_overrides: overrides,
  })
  if (error) throw rpcError(error, 'Erro ao salvar permissões.')
}
