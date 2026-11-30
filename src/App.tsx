import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AppShell, type NavKey } from './layout/AppShell'
import { NovaLojaModal } from './components/NovaLojaModal'
import { criarLoja, listarLojas, type StoreRow } from './services/lojas.service'
import { DashboardHome } from './pages/DashboardHome'
import { ClientesPage } from './pages/ClientesPage'
import { EstoquePage } from './pages/EstoquePage'
import { OficinaPage } from './pages/OficinaPage'
import { PdvPage } from './pages/PdvPage'
import { LancamentosPage } from './pages/LancamentosPage'
import { FinanceiroPage } from './pages/FinanceiroPage'
import { RelatoriosPage } from './pages/RelatoriosPage'
import { OrcamentosPage } from './pages/OrcamentosPage'
import { contarCalendarioEventosHoje } from './services/calendario.service'
import { contarContasPagarVencendoHoje } from './services/financeiro.service'
import { contarOrcamentosAprovacaoNaoVista } from './services/orcamento.service'
import { OrcamentoAprovacaoPage } from './pages/OrcamentoAprovacaoPage'
import { ManualProprietarioPage } from './pages/ManualProprietarioPage'
import { MaisPage } from './pages/MaisPage'
import { FornecedoresPage } from './pages/FornecedoresPage'
import { PedidosPecasPage } from './pages/PedidosPecasPage'
import { contarPedidosAguardandoAviso } from './services/pedidos-pecas.service'
import { contarPosVendaLembretesPendentes } from './services/pos-venda-lembretes.service'
import { AuthPages } from './pages/AuthPages'
import { isSupabaseConfigured, supabase } from './lib/supabaseClient'
import {
  allowedNavKeys,
  canAccessNav,
  canCreateStore,
  firstAllowedNav,
} from './lib/permissions'
import { aceitarConvite, obterMeusModulos } from './services/equipe.service'

function hasSessionChanged(previous: Session | null, next: Session | null): boolean {
  if (!previous && !next) return false
  if (!previous || !next) return true

  return previous.user.id !== next.user.id || previous.access_token !== next.access_token
}

const ACTIVE_STORE_STORAGE_KEY = 'cp_pedal_active_store_v1'

function activeStoreStorageKey(companyId: string) {
  return `${ACTIVE_STORE_STORAGE_KEY}:${companyId}`
}

function tokenOrcamentoPublico() {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get('orcamento')
}

function tokenManualPublico() {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get('manual')
}

function tokenConviteEquipe() {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get('convite')
}

export default function App() {
  const [publicOrcamentoToken] = useState(() => tokenOrcamentoPublico())
  const [publicManualToken] = useState(() => tokenManualPublico())
  const [inviteToken] = useState(() => tokenConviteEquipe())
  const [activeNav, setActiveNav] = useState<NavKey>('inicio')
  const [inviteAcceptMsg, setInviteAcceptMsg] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [tenantLoading, setTenantLoading] = useState(false)
  const [tenantError, setTenantError] = useState<string | null>(null)
  const [tenant, setTenant] = useState<{
    companyId: string
    companyName: string
    companyPlan: string
    role: string
    modules: string[]
  } | null>(null)
  const [stores, setStores] = useState<StoreRow[]>([])
  const [activeStoreId, setActiveStoreId] = useState('')
  const [storesLoading, setStoresLoading] = useState(false)
  const [modalNovaLojaOpen, setModalNovaLojaOpen] = useState(false)
  const [orcAprovacoesPendentes, setOrcAprovacoesPendentes] = useState(0)
  const [contasPagarVencemHoje, setContasPagarVencemHoje] = useState(0)
  const [pedidosAguardandoAviso, setPedidosAguardandoAviso] = useState(0)
  const [lembretesPosVendaPendentes, setLembretesPosVendaPendentes] = useState(0)
  const [eventosAgendaHoje, setEventosAgendaHoje] = useState(0)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setCheckingSession(false)
      return
    }

    let mounted = true
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) {
          setSession((previous) => (hasSessionChanged(previous, data.session) ? data.session : previous))
          setCheckingSession(false)
        }
      })
      .catch(() => {
        if (mounted) setCheckingSession(false)
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, authSession) => {
      setSession((previous) => (hasSessionChanged(previous, authSession) ? authSession : previous))
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  async function handleSignOut() {
    await supabase.auth.signOut()
  }

  const sessionUserId = session?.user.id ?? null

  useEffect(() => {
    if (!sessionUserId) {
      setTenant(null)
      setTenantError(null)
      return
    }

    let mounted = true
    setTenantLoading(true)
    setTenantError(null)

    async function loadTenant(): Promise<{
      companyId: string
      role: string
      companyName: string
      companyPlan: string
      modules: string[]
    } | null> {
      // TODO: substituir por seleção explícita de empresa no onboarding.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from('company_memberships')
        .select('company_id, role, companies(name, plan)')
        .eq('user_id', sessionUserId)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle()

      if (error) throw new Error(error.message ?? 'Erro ao carregar vínculo da empresa.')
      if (data) {
        let modules: string[] = []
        try {
          modules = await obterMeusModulos(data.company_id)
        } catch {
          modules = []
        }
        return {
          companyId: data.company_id,
          role: data.role,
          companyName: data.companies?.name ?? 'Empresa',
          companyPlan: data.companies?.plan ?? 'starter',
          modules,
        }
      }

      // Membership inativa: bloqueia acesso (não cair no fallback de perfil).
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: inactiveMembership, error: inactiveError } = await (supabase as any)
        .from('company_memberships')
        .select('id')
        .eq('user_id', sessionUserId)
        .eq('is_active', false)
        .limit(1)
        .maybeSingle()

      if (inactiveError) {
        throw new Error(inactiveError.message ?? 'Erro ao verificar vínculo da empresa.')
      }
      if (inactiveMembership) {
        throw new Error('Seu acesso a esta empresa foi desativado. Fale com o administrador.')
      }

      // Fallback para usuários antigos que possuem company_id em user_profiles
      // e ainda não foram migrados para company_memberships.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: profile, error: profileError } = await (supabase as any)
        .from('user_profiles')
        .select('company_id, role, companies(name, plan)')
        .eq('id', sessionUserId)
        .maybeSingle()

      if (profileError) throw new Error(profileError.message ?? 'Erro ao carregar perfil da empresa.')
      if (profile?.company_id) {
        let modules: string[] = []
        try {
          modules = await obterMeusModulos(profile.company_id)
        } catch {
          modules = []
        }
        return {
          companyId: profile.company_id,
          role: profile.role ?? 'owner',
          companyName: profile.companies?.name ?? 'Empresa',
          companyPlan: profile.companies?.plan ?? 'starter',
          modules,
        }
      }

      return null
    }

    loadTenant()
      .then(async (loaded) => {
        if (!mounted) return

        if (loaded) {
          setTenant(loaded)
          return
        }

        // Auto-recuperação de onboarding para usuários sem tenant.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error: repairError } = await (supabase as any).rpc('ensure_current_user_tenant')
        if (repairError) {
          throw new Error(
            repairError.message ?? 'Falha ao auto-reparar vínculo da empresa para o usuário.',
          )
        }

        const repaired = await loadTenant()
        if (!mounted) return
        setTenant(repaired)
      })
      .catch((err: unknown) => {
        if (!mounted) return
        setTenantError(err instanceof Error ? err.message : 'Erro ao carregar contexto da empresa.')
        setTenant(null)
      })
      .finally(() => {
        if (mounted) setTenantLoading(false)
      })

    return () => {
      mounted = false
    }
  }, [sessionUserId])

  const carregarLojas = useCallback(
    async (opts?: { selectStoreId?: string }) => {
      if (!tenant?.companyId) return
      setStoresLoading(true)
      try {
        const list = await listarLojas(tenant.companyId)
        setStores(list)
        const key = activeStoreStorageKey(tenant.companyId)
        let next = ''
        if (opts?.selectStoreId && list.some((s) => s.id === opts.selectStoreId)) {
          next = opts.selectStoreId
        } else if (list.length > 0) {
          const raw = localStorage.getItem(key)
          if (raw && list.some((s) => s.id === raw)) {
            next = raw
          } else {
            const matriz = list.find((s) => s.name.trim().toLowerCase() === 'matriz')
            next = matriz?.id ?? list[0].id
          }
        }
        setActiveStoreId(next)
        if (next) localStorage.setItem(key, next)
      } catch {
        setStores([])
      } finally {
        setStoresLoading(false)
      }
    },
    [tenant?.companyId],
  )

  useEffect(() => {
    if (!tenant?.companyId) {
      setStores([])
      setActiveStoreId('')
      return
    }
    void carregarLojas()
  }, [tenant?.companyId, carregarLojas])

  useEffect(() => {
    if (!tenant) return
    if (!canAccessNav(tenant.role, activeNav, tenant.modules)) {
      setActiveNav(firstAllowedNav(tenant.role, tenant.modules))
    }
  }, [tenant, activeNav])

  useEffect(() => {
    if (!sessionUserId || !inviteToken || !tenant) return
    let cancelled = false
    setInviteAcceptMsg(null)
    aceitarConvite(inviteToken)
      .then(() => {
        if (cancelled) return
        setInviteAcceptMsg('Convite aceito. Você já faz parte da equipe.')
        const url = new URL(window.location.href)
        url.searchParams.delete('convite')
        window.history.replaceState({}, '', url.pathname + url.search + url.hash)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const msg = err instanceof Error ? err.message : 'Não foi possível aceitar o convite.'
        // Já vinculado ou convite consumido no signup: limpa a URL em silêncio.
        if (/já|disponível|expir|outro e-mail/i.test(msg)) {
          const url = new URL(window.location.href)
          url.searchParams.delete('convite')
          window.history.replaceState({}, '', url.pathname + url.search + url.hash)
          return
        }
        setInviteAcceptMsg(msg)
      })
    return () => {
      cancelled = true
    }
  }, [sessionUserId, inviteToken, tenant])

  async function handleCriarLoja(payload: { name: string; address: string }) {
    if (!tenant?.companyId) throw new Error('Empresa não carregada.')
    const row = await criarLoja({
      company_id: tenant.companyId,
      name: payload.name,
      address: payload.address || null,
      active: true,
    })
    await carregarLojas({ selectStoreId: row.id })
  }

  function handleActiveStoreChange(storeId: string) {
    if (!storeId) return
    setActiveStoreId(storeId)
    if (tenant?.companyId) {
      localStorage.setItem(activeStoreStorageKey(tenant.companyId), storeId)
    }
  }

  const recarregarAprovacoesPendentes = useCallback(async () => {
    if (!tenant?.companyId || !activeStoreId) {
      setOrcAprovacoesPendentes(0)
      return
    }
    try {
      const total = await contarOrcamentosAprovacaoNaoVista(tenant.companyId, activeStoreId)
      setOrcAprovacoesPendentes(total)
    } catch {
      /* mantém último valor */
    }
  }, [tenant?.companyId, activeStoreId])

  const recarregarContasPagarVencendoHoje = useCallback(async () => {
    if (!tenant?.companyId || !activeStoreId) {
      setContasPagarVencemHoje(0)
      return
    }
    try {
      const total = await contarContasPagarVencendoHoje(tenant.companyId, activeStoreId)
      setContasPagarVencemHoje(total)
    } catch {
      /* mantém último valor */
    }
  }, [tenant?.companyId, activeStoreId])

  const recarregarPedidosAguardandoAviso = useCallback(async () => {
    if (!tenant?.companyId || !activeStoreId) {
      setPedidosAguardandoAviso(0)
      return
    }
    try {
      const total = await contarPedidosAguardandoAviso(tenant.companyId, activeStoreId)
      setPedidosAguardandoAviso(total)
    } catch {
      /* mantém último valor */
    }
  }, [tenant?.companyId, activeStoreId])

  const recarregarLembretesPosVenda = useCallback(async () => {
    if (!tenant?.companyId || !activeStoreId) {
      setLembretesPosVendaPendentes(0)
      return
    }
    try {
      const total = await contarPosVendaLembretesPendentes(tenant.companyId, activeStoreId)
      setLembretesPosVendaPendentes(total)
    } catch {
      /* mantém último valor */
    }
  }, [tenant?.companyId, activeStoreId])

  const recarregarAgendaHoje = useCallback(async () => {
    if (!tenant?.companyId || !activeStoreId) {
      setEventosAgendaHoje(0)
      return
    }
    try {
      const total = await contarCalendarioEventosHoje(tenant.companyId, activeStoreId)
      setEventosAgendaHoje(total)
    } catch {
      /* mantém último valor */
    }
  }, [tenant?.companyId, activeStoreId])

  useEffect(() => {
    void recarregarAprovacoesPendentes()
    void recarregarContasPagarVencendoHoje()
    void recarregarPedidosAguardandoAviso()
    void recarregarLembretesPosVenda()
    void recarregarAgendaHoje()
  }, [recarregarAprovacoesPendentes, recarregarContasPagarVencendoHoje, recarregarPedidosAguardandoAviso, recarregarLembretesPosVenda, recarregarAgendaHoje])

  useEffect(() => {
    const atualizar = () => {
      void recarregarAprovacoesPendentes()
      void recarregarContasPagarVencendoHoje()
      void recarregarPedidosAguardandoAviso()
      void recarregarLembretesPosVenda()
      void recarregarAgendaHoje()
    }
    const intervalo = window.setInterval(atualizar, 45_000)
    window.addEventListener('focus', atualizar)
    return () => {
      window.clearInterval(intervalo)
      window.removeEventListener('focus', atualizar)
    }
  }, [recarregarAprovacoesPendentes, recarregarContasPagarVencendoHoje, recarregarPedidosAguardandoAviso, recarregarLembretesPosVenda, recarregarAgendaHoje])

  if (publicManualToken) {
    return <ManualProprietarioPage token={publicManualToken} />
  }

  if (publicOrcamentoToken) {
    return <OrcamentoAprovacaoPage token={publicOrcamentoToken} />
  }

  if (checkingSession) {
    return (
      <div className="cp-auth-loading" role="status" aria-live="polite">
        <span className="cp-auth-loading__spinner" aria-hidden />
        <span>Carregando sessão...</span>
      </div>
    )
  }

  if (!session) {
    return <AuthPages supabaseEnabled={isSupabaseConfigured} inviteToken={inviteToken} />
  }

  if (tenantLoading) {
    return (
      <div className="cp-auth-loading" role="status" aria-live="polite">
        <span className="cp-auth-loading__spinner" aria-hidden />
        <span>Carregando contexto da empresa...</span>
      </div>
    )
  }

  if (!tenant) {
    return (
      <div className="cp-auth-loading cp-auth-loading--blocked" role="status" aria-live="polite">
        <div className="cp-auth-loading__panel">
          <span className="cp-auth-loading__spinner" aria-hidden />
          <span>
            {tenantError
              ? `Falha ao carregar empresa: ${tenantError}`
              : 'Usuário sem empresa vinculada. Rode os scripts 001/002/003/005 no Supabase e tente novamente.'}
          </span>
          <div className="cp-auth-loading__actions">
            <button type="button" className="cp-auth__link" onClick={() => window.location.reload()}>
              Recarregar
            </button>
            <button type="button" className="cp-auth__submit" onClick={handleSignOut}>
              Sair e voltar ao login
            </button>
          </div>
        </div>
      </div>
    )
  }

  const navPermitidos = allowedNavKeys(tenant.role, tenant.modules)
  const mods = tenant.modules

  return (
    <AppShell
      activeNav={activeNav}
      onNavigate={setActiveNav}
      allowedNavKeys={navPermitidos}
      canCreateStore={canCreateStore(tenant.role, mods)}
      navBadges={{
        ...(orcAprovacoesPendentes > 0 ? { orcamentos: orcAprovacoesPendentes } : {}),
        ...(contasPagarVencemHoje > 0 ? { financeiro: contasPagarVencemHoje } : {}),
        ...(pedidosAguardandoAviso > 0 ? { pedidos: pedidosAguardandoAviso } : {}),
        ...(lembretesPosVendaPendentes > 0 ? { clientes: lembretesPosVendaPendentes } : {}),
        ...(eventosAgendaHoje > 0 ? { inicio: eventosAgendaHoje } : {}),
      }}
      notificacoesCount={lembretesPosVendaPendentes + eventosAgendaHoje}
      companyName={tenant.companyName}
      userEmail={session.user.email}
      onSignOut={handleSignOut}
      stores={stores.map((s) => ({ id: s.id, name: s.name }))}
      activeStoreId={activeStoreId}
      onActiveStoreChange={handleActiveStoreChange}
      storesLoading={storesLoading}
      onNovaLojaClick={() => setModalNovaLojaOpen(true)}
      onNotificacoesClick={() => setActiveNav('inicio')}
    >
      {inviteAcceptMsg && (
        <div className="cp-invite-banner" role="status">
          {inviteAcceptMsg}
          <button type="button" className="cp-auth__link" onClick={() => setInviteAcceptMsg(null)}>
            Fechar
          </button>
        </div>
      )}
      <NovaLojaModal
        open={modalNovaLojaOpen}
        onClose={() => setModalNovaLojaOpen(false)}
        onSubmit={handleCriarLoja}
      />
      {activeNav === 'inicio' && canAccessNav(tenant.role, 'inicio', mods) && (
        <DashboardHome
          activeNav={activeNav}
          companyId={tenant.companyId}
          activeStoreId={activeStoreId}
          role={tenant.role}
          modules={mods}
          onNavigate={setActiveNav}
          lembretesPosVendaPendentes={lembretesPosVendaPendentes}
          onAgendaBadgeChange={() => void recarregarAgendaHoje()}
        />
      )}
      {activeNav === 'clientes' && canAccessNav(tenant.role, 'clientes', mods) && (
        <ClientesPage
          companyId={tenant.companyId}
          companyName={tenant.companyName}
          activeStoreId={activeStoreId}
          onBadgeChange={() => void recarregarLembretesPosVenda()}
        />
      )}
      {activeNav === 'fornecedores' && canAccessNav(tenant.role, 'fornecedores', mods) && (
        <FornecedoresPage
          companyId={tenant.companyId}
          activeStoreId={activeStoreId}
          storeName={stores.find((s) => s.id === activeStoreId)?.name}
        />
      )}
      {activeNav === 'oficina' && canAccessNav(tenant.role, 'oficina', mods) && (
        <OficinaPage
          companyId={tenant.companyId}
          activeStoreId={activeStoreId}
          companyName={tenant.companyName}
          storeName={stores.find((s) => s.id === activeStoreId)?.name}
        />
      )}
      {activeNav === 'pdv' && canAccessNav(tenant.role, 'pdv', mods) && (
        <PdvPage
          companyId={tenant.companyId}
          activeStoreId={activeStoreId}
          companyName={tenant.companyName}
          storeName={stores.find((s) => s.id === activeStoreId)?.name}
        />
      )}
      {activeNav === 'orcamentos' && canAccessNav(tenant.role, 'orcamentos', mods) && (
        <OrcamentosPage
          companyId={tenant.companyId}
          activeStoreId={activeStoreId}
          companyName={tenant.companyName}
          onNavigatePdv={() => setActiveNav('pdv')}
          onNavigateOficina={() => setActiveNav('oficina')}
          onAprovacoesPendentesChange={() => void recarregarAprovacoesPendentes()}
        />
      )}
      {activeNav === 'financeiro' && canAccessNav(tenant.role, 'financeiro', mods) && (
        <FinanceiroPage
          companyId={tenant.companyId}
          activeStoreId={activeStoreId}
          storeName={stores.find((s) => s.id === activeStoreId)?.name}
          role={tenant.role}
          modules={mods}
          onContasPagarChange={() => void recarregarContasPagarVencendoHoje()}
          onNavigateFornecedores={() => setActiveNav('fornecedores')}
          onNavigateRelatorios={() => setActiveNav('relatorios')}
        />
      )}
      {activeNav === 'lancamentos' && canAccessNav(tenant.role, 'lancamentos', mods) && (
        <LancamentosPage
          companyId={tenant.companyId}
          companyName={tenant.companyName}
          activeStoreId={activeStoreId}
          role={tenant.role}
          modules={mods}
        />
      )}
      {activeNav === 'estoque' && canAccessNav(tenant.role, 'estoque', mods) && (
        <EstoquePage
          companyId={tenant.companyId}
          companyName={tenant.companyName}
          activeStoreId={activeStoreId}
          storeName={stores.find((s) => s.id === activeStoreId)?.name}
        />
      )}
      {activeNav === 'pedidos' && canAccessNav(tenant.role, 'pedidos', mods) && (
        <PedidosPecasPage
          companyId={tenant.companyId}
          activeStoreId={activeStoreId}
          onBadgeChange={() => void recarregarPedidosAguardandoAviso()}
        />
      )}
      {activeNav === 'relatorios' && canAccessNav(tenant.role, 'relatorios', mods) && (
        <RelatoriosPage
          companyId={tenant.companyId}
          activeStoreId={activeStoreId}
          storeName={stores.find((s) => s.id === activeStoreId)?.name}
          onNavigateFinanceiro={() => setActiveNav('financeiro')}
        />
      )}
      {activeNav === 'mais' && canAccessNav(tenant.role, 'mais', mods) && (
        <MaisPage
          companyId={tenant.companyId}
          companyName={tenant.companyName}
          plan={tenant.companyPlan}
          role={tenant.role}
          modules={mods}
          currentUserId={session.user.id}
          onNavigateFornecedores={() => setActiveNav('fornecedores')}
          onCompanyUpdated={(name) =>
            setTenant((prev) => (prev ? { ...prev, companyName: name } : prev))
          }
        />
      )}
    </AppShell>
  )
}
