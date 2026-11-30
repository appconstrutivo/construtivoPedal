import { useEffect, useState, useId } from 'react'
import type { NavKey } from '../layout/AppShell'
import { AgendaPanel } from '../components/AgendaPanel'
import { canAccessNav } from '../lib/permissions'
import { listarOrdensServico, contarOsAbertas } from '../services/oficina.service'
import { obterResumoEstoqueLoja } from '../services/estoque.service'
import { listarVendasRecentes, obterResumoVendasHoje } from '../services/pdv.service'
import { obterResumoContasPagar } from '../services/financeiro.service'

type DashboardHomeProps = {
  activeNav: NavKey
  companyId: string
  activeStoreId: string
  role?: string
  modules?: string[]
  onNavigate: (nav: NavKey) => void
  lembretesPosVendaPendentes?: number
  onAgendaBadgeChange?: () => void
}

function IconWorkshop({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width={22} height={22} viewBox="0 0 24 24" fill="none">
      <path
        d="m14.7 6.3 3 3a2 2 0 0 1-2.3 3.2l-.5-.5L10 17.6a2 2 0 1 1-2.8-2.8l5.1-5.1-.5-.5a2 2 0 0 1 3.2-2.3Z"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function IconPOS({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width={22} height={22} viewBox="0 0 24 24" fill="none">
      <path
        d="M6 6h15l-1.5 9h-12L6 6Zm0 0L5 3H2"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={9} cy={20} r={1.25} fill="currentColor" />
      <circle cx={18} cy={20} r={1.25} fill="currentColor" />
    </svg>
  )
}

function IconSearchUser({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width={22} height={22} viewBox="0 0 24 24" fill="none">
      <circle cx={10} cy={10} r={5.25} stroke="currentColor" strokeWidth={1.75} />
      <path d="m16 16 4 4" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" />
    </svg>
  )
}

function IconClipboard({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width={20} height={20} viewBox="0 0 24 24" fill="none">
      <path
        d="M9 4h6l1 2h4v14H4V6h4l1-2Z"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
      <path d="M9 12h6M9 16h4" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" />
    </svg>
  )
}

function IconCalendar({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width={20} height={20} viewBox="0 0 24 24" fill="none">
      <path
        d="M8 5V3m8 2V3m4 10V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
      />
      <path d="M4 11h16" stroke="currentColor" strokeWidth={1.75} />
    </svg>
  )
}

function IconTrend({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width={20} height={20} viewBox="0 0 24 24" fill="none">
      <path d="M4 14 9 9l4 4 7-7" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 7h4v4" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function IconStock({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width={20} height={20} viewBox="0 0 24 24" fill="none">
      <path
        d="m12 21-8-4V7l8-4 8 4v10l-8 4Z"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
    </svg>
  )
}

function IconWallet({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width={20} height={20} viewBox="0 0 24 24" fill="none">
      <path
        d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
      <path d="M17 12h4" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" />
    </svg>
  )
}

function formatBRL(v: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
}

function PlaceholderPanel({ title, hint }: { title: string; hint: string }) {
  const headingId = useId()
  return (
    <section className="cp-panel cp-panel--muted" aria-labelledby={headingId}>
      <h2 id={headingId} className="cp-panel__title">
        {title}
      </h2>
      <p className="cp-panel__hint">{hint}</p>
    </section>
  )
}

export function DashboardHome({
  activeNav,
  companyId,
  activeStoreId,
  role,
  modules,
  onNavigate,
  lembretesPosVendaPendentes = 0,
  onAgendaBadgeChange,
}: DashboardHomeProps) {
  const pode = (nav: NavKey) => canAccessNav(role, nav, modules)
  const [osAbertasCount, setOsAbertasCount] = useState<number | null>(null)
  const [ultimasOs, setUltimasOs] = useState<Array<{ id: string; numero: number; clienteNome: string }>>([])
  const [estoqueCritico, setEstoqueCritico] = useState<number | null>(null)
  const [vendasHoje, setVendasHoje] = useState<{ quantidade: number; total: number } | null>(null)
  const [resumoPagar, setResumoPagar] = useState<{
    pendentes: number
    vencidas: number
    totalPendente: number
  } | null>(null)
  const [ultimaVendaTexto, setUltimaVendaTexto] = useState<string | null>(null)
  const [semLoja, setSemLoja] = useState(false)

  useEffect(() => {
    if (activeNav !== 'inicio') return
    if (!activeStoreId) {
      setSemLoja(true)
      setOsAbertasCount(0)
      setUltimasOs([])
      setEstoqueCritico(0)
      setVendasHoje({ quantidade: 0, total: 0 })
      setResumoPagar({ pendentes: 0, vencidas: 0, totalPendente: 0 })
      setUltimaVendaTexto(null)
      return
    }
    setSemLoja(false)
    let cancel = false
    void (async () => {
      try {
        const [n, lista, resumo, vendasResumo, vendasRecentes, pagar] = await Promise.all([
          contarOsAbertas(companyId, activeStoreId),
          listarOrdensServico(companyId, activeStoreId),
          obterResumoEstoqueLoja(companyId, activeStoreId),
          obterResumoVendasHoje(companyId, activeStoreId),
          listarVendasRecentes(companyId, activeStoreId, 1),
          obterResumoContasPagar(companyId, activeStoreId),
        ])
        if (cancel) return
        setOsAbertasCount(n)
        setEstoqueCritico(resumo.criticos)
        setVendasHoje(vendasResumo)
        setResumoPagar(pagar)
        setUltimasOs(
          lista.slice(0, 3).map((r) => ({ id: r.id, numero: r.numero, clienteNome: r.clienteNome })),
        )
        const ultima = vendasRecentes[0]
        setUltimaVendaTexto(
          ultima
            ? `Venda #${ultima.numero} — ${formatBRL(ultima.totalOperacional)}`
            : null,
        )
      } catch {
        if (!cancel) {
          setOsAbertasCount(null)
          setUltimasOs([])
          setEstoqueCritico(null)
          setVendasHoje(null)
          setResumoPagar(null)
          setUltimaVendaTexto(null)
        }
      }
    })()
    return () => {
      cancel = true
    }
  }, [activeNav, companyId, activeStoreId])
  if (activeNav !== 'inicio') {
    const titles: Record<Exclude<NavKey, 'inicio'>, { title: string; hint: string }> = {
      oficina: { title: 'Oficina', hint: 'OS, fotos e baixa de peças — em breve.' },
      pdv: { title: 'PDV', hint: 'Balcão rápido com vínculo à bike.' },
      orcamentos: { title: 'Orçamentos', hint: 'Propostas comerciais para peças e serviços.' },
      financeiro: { title: 'Financeiro', hint: 'Caixa, pagar e receber.' },
      lancamentos: { title: 'Lançamentos', hint: '2ª via, ajuste de data e cancelamento de vendas.' },
      estoque: { title: 'Estoque', hint: 'Peças, bikes e movimentações por loja.' },
      pedidos: { title: 'Pedidos de peças', hint: 'Lista de encomendas e pedidos de clientes no balcão.' },
      clientes: { title: 'Clientes', hint: 'CRM, bikes e revisões num só lugar.' },
      fornecedores: { title: 'Fornecedores', hint: 'Cadastro único para compras, estoque e contas a pagar.' },
      relatorios: { title: 'Relatórios', hint: 'Vendas, oficina, estoque e performance por loja.' },
      mais: { title: 'Mais', hint: 'Equipe, plano e preferências da empresa.' },
    }
    const cfg = titles[activeNav]
    return (
      <div className="cp-page cp-page--dash">
        <header className="cp-dash-head cp-dash-head--simple">
          <h1 className="cp-dash-head__title">{cfg.title}</h1>
          <p className="cp-dash-head__tag">{cfg.hint}</p>
        </header>
        <PlaceholderPanel title="Em breve" hint="Módulo ligado ao Supabase com dados isolados por empresa." />
      </div>
    )
  }

  return (
    <div className="cp-page cp-page--dash">
      <section className="cp-dash-block" aria-label="Atalhos">
        <div className="cp-act-grid">
          {pode('oficina') && (
            <button
              type="button"
              className="cp-act cp-act--workshop"
              aria-label="Abrir nova ordem de serviço na oficina"
              onClick={() => onNavigate('oficina')}
            >
              <span className="cp-act__glyph" aria-hidden>
                <IconWorkshop />
              </span>
              <span className="cp-act__title">Nova OS</span>
            </button>
          )}
          {pode('pdv') && (
            <button
              type="button"
              className="cp-act cp-act--sale"
              aria-label="Abrir ponto de venda no balcão"
              onClick={() => onNavigate('pdv')}
            >
              <span className="cp-act__glyph" aria-hidden>
                <IconPOS />
              </span>
              <span className="cp-act__title">PDV</span>
            </button>
          )}
          {pode('clientes') && (
            <button
              type="button"
              className="cp-act cp-act--people"
              aria-label="Buscar cliente ou bicicleta"
              onClick={() => onNavigate('clientes')}
            >
              <span className="cp-act__glyph" aria-hidden>
                <IconSearchUser />
              </span>
              <span className="cp-act__title">Buscar</span>
            </button>
          )}
        </div>
      </section>

      <section className="cp-dash-block" aria-labelledby="lbl-kpi">
        <div id="lbl-kpi" className="cp-dash-label cp-dash-label--slate">
          <span className="cp-dash-label__dot" aria-hidden />
          Hoje
        </div>
        <ul className="cp-kpi-grid">
          {pode('oficina') && (
            <li
              className="cp-kpi cp-kpi--workshop cp-kpi--clickable"
              title="Ordens aguardando ou em execução"
              onClick={() => onNavigate('oficina')}
              onKeyDown={(e) => e.key === 'Enter' && onNavigate('oficina')}
              role="button"
              tabIndex={0}
            >
              <span className="cp-kpi__icon" aria-hidden>
                <IconClipboard />
              </span>
              <div className="cp-kpi__body">
                <span className="cp-kpi__label">OS abertas</span>
                <span className="cp-kpi__value">
                  {semLoja ? '—' : osAbertasCount === null ? '—' : String(osAbertasCount)}
                </span>
              </div>
            </li>
          )}
          {pode('clientes') && (
            <li
              className="cp-kpi cp-kpi--schedule cp-kpi--clickable"
              title="Contatos pós-venda de bike pendentes"
              onClick={() => onNavigate('clientes')}
              onKeyDown={(e) => e.key === 'Enter' && onNavigate('clientes')}
              role="button"
              tabIndex={0}
            >
              <span className="cp-kpi__icon" aria-hidden>
                <IconCalendar />
              </span>
              <div className="cp-kpi__body">
                <span className="cp-kpi__label">Pós-venda</span>
                <span className="cp-kpi__value">
                  {semLoja ? '—' : String(lembretesPosVendaPendentes)}
                </span>
              </div>
            </li>
          )}
          {(pode('relatorios') || pode('pdv')) && (
            <li
              className={`cp-kpi cp-kpi--sale${pode('relatorios') || pode('pdv') ? ' cp-kpi--clickable' : ''}`}
              title="Faturamento registrado no PDV hoje"
              onClick={() => onNavigate(pode('relatorios') ? 'relatorios' : 'pdv')}
              onKeyDown={(e) =>
                e.key === 'Enter' && onNavigate(pode('relatorios') ? 'relatorios' : 'pdv')
              }
              role="button"
              tabIndex={0}
            >
              <span className="cp-kpi__icon" aria-hidden>
                <IconTrend />
              </span>
              <div className="cp-kpi__body">
                <span className="cp-kpi__label">Vendas hoje</span>
                <span className="cp-kpi__value">
                  {semLoja
                    ? '—'
                    : vendasHoje === null
                      ? '—'
                      : formatBRL(vendasHoje.total)}
                </span>
              </div>
            </li>
          )}
          {pode('estoque') && (
            <li
              className="cp-kpi cp-kpi--stock cp-kpi--clickable"
              title="Itens abaixo do estoque mínimo"
              onClick={() => onNavigate('estoque')}
              onKeyDown={(e) => e.key === 'Enter' && onNavigate('estoque')}
              role="button"
              tabIndex={0}
            >
              <span className="cp-kpi__icon" aria-hidden>
                <IconStock />
              </span>
              <div className="cp-kpi__body">
                <span className="cp-kpi__label">Crítico</span>
                <span className="cp-kpi__value">
                  {semLoja ? '—' : estoqueCritico === null ? '—' : String(estoqueCritico)}
                </span>
              </div>
            </li>
          )}
          {pode('financeiro') && (
            <li
              className="cp-kpi cp-kpi--finance cp-kpi--clickable"
              title="Contas a pagar pendentes ou vencidas"
              onClick={() => onNavigate('financeiro')}
              onKeyDown={(e) => e.key === 'Enter' && onNavigate('financeiro')}
              role="button"
              tabIndex={0}
            >
              <span className="cp-kpi__icon" aria-hidden>
                <IconWallet />
              </span>
              <div className="cp-kpi__body">
                <span className="cp-kpi__label">A pagar</span>
                <span className="cp-kpi__value">
                  {semLoja
                    ? '—'
                    : resumoPagar === null
                      ? '—'
                      : resumoPagar.vencidas > 0
                        ? `${resumoPagar.vencidas} venc.`
                        : String(resumoPagar.pendentes)}
                </span>
              </div>
            </li>
          )}
        </ul>
      </section>

      <section className="cp-dash-block cp-dash-block--live" aria-labelledby="lbl-live">
        <div id="lbl-live" className="cp-dash-label cp-dash-label--blue">
          <span className="cp-dash-label__dot" aria-hidden />
          Ao vivo
        </div>
        <ul className="cp-live cp-live--compact">
          <li className="cp-live__row cp-live__row--workshop">
            <span className="cp-live__mark" aria-hidden />
            <span className="cp-live__text">
              {semLoja
                ? 'Selecione uma loja no topo'
                : ultimasOs.length === 0
                  ? 'Sem OS recentes nesta loja'
                  : ultimasOs.map((o) => `OS #${o.numero} — ${o.clienteNome}`).join(' · ')}
            </span>
          </li>
          <li className="cp-live__row cp-live__row--sale">
            <span className="cp-live__mark" aria-hidden />
            <span className="cp-live__text">
              {semLoja
                ? 'Selecione uma loja no topo'
                : ultimaVendaTexto ?? 'PDV sem vendas hoje'}
            </span>
          </li>
        </ul>
      </section>

      <section className="cp-dash-block" aria-labelledby="lbl-agenda">
        <div id="lbl-agenda" className="cp-dash-label cp-dash-label--amber">
          <span className="cp-dash-label__dot" aria-hidden />
          Agenda
        </div>
        <AgendaPanel
          companyId={companyId}
          activeStoreId={activeStoreId}
          active={activeNav === 'inicio'}
          onBadgeChange={onAgendaBadgeChange}
          onNavigateFinanceiro={
            pode('financeiro') ? () => onNavigate('financeiro') : undefined
          }
        />
      </section>
    </div>
  )
}
