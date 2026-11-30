import { useCallback, useEffect, useState } from 'react'
import {
  ASSIGNABLE_ROLES,
  canManageTeam,
  hintPapel,
  labelPapel,
  type AppRole,
} from '../../lib/permissions'
import { MembroPermissoesModal } from './MembroPermissoesModal'
import {
  atualizarPapelMembro,
  criarConvite,
  definirMembroAtivo,
  linkConvite,
  listarConvites,
  listarEquipe,
  revogarConvite,
  type EquipeConvite,
  type EquipeMembro,
} from '../../services/equipe.service'

type EquipePanelProps = {
  companyId: string
  currentUserId: string
  currentRole: string
  currentModules?: string[]
}

function iniciais(nome: string | null, email: string) {
  const base = (nome?.trim() || email.split('@')[0] || '?').trim()
  const parts = base.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return base.slice(0, 2).toUpperCase()
}

function labelStatusConvite(status: string) {
  const map: Record<string, string> = {
    pending: 'Pendente',
    accepted: 'Aceito',
    revoked: 'Revogado',
    expired: 'Expirado',
  }
  return map[status] ?? status
}

export function EquipePanel({
  companyId,
  currentUserId,
  currentRole,
  currentModules,
}: EquipePanelProps) {
  const podeGerir = canManageTeam(currentRole, currentModules)
  const [membros, setMembros] = useState<EquipeMembro[]>([])
  const [convites, setConvites] = useState<EquipeConvite[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState<string | null>(null)
  const [modalAberto, setModalAberto] = useState(false)
  const [membroPerms, setMembroPerms] = useState<EquipeMembro | null>(null)

  const [nomeConvite, setNomeConvite] = useState('')
  const [emailConvite, setEmailConvite] = useState('')
  const [papelConvite, setPapelConvite] = useState<Exclude<AppRole, 'owner'>>('sales')
  const [salvando, setSalvando] = useState(false)
  const [linkGerado, setLinkGerado] = useState<string | null>(null)
  const [acaoId, setAcaoId] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro(null)
    try {
      const team = await listarEquipe(companyId)
      setMembros(team)
      if (podeGerir) {
        const invites = await listarConvites(companyId)
        setConvites(invites)
      } else {
        setConvites([])
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar equipe.')
    } finally {
      setLoading(false)
    }
  }, [companyId, podeGerir])

  useEffect(() => {
    void carregar()
  }, [carregar])

  function abrirModal() {
    setNomeConvite('')
    setEmailConvite('')
    setPapelConvite('sales')
    setLinkGerado(null)
    setErro(null)
    setSucesso(null)
    setModalAberto(true)
  }

  async function handleConvidar(e: React.FormEvent) {
    e.preventDefault()
    if (!podeGerir) return
    setSalvando(true)
    setErro(null)
    setSucesso(null)
    try {
      const convite = await criarConvite({
        companyId,
        email: emailConvite,
        role: papelConvite,
        fullName: nomeConvite,
      })
      const link = linkConvite(convite.token)
      setLinkGerado(link)
      setSucesso('Convite criado. Envie o link para o funcionário.')
      await carregar()
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : 'Erro ao convidar.')
    } finally {
      setSalvando(false)
    }
  }

  async function copiarLink(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setSucesso('Link copiado.')
    } catch {
      setErro('Não foi possível copiar. Selecione o link manualmente.')
    }
  }

  async function handlePapel(membro: EquipeMembro, role: string) {
    if (!podeGerir || membro.role === 'owner' || membro.user_id === currentUserId) return
    if (role === membro.role) return
    setAcaoId(membro.membership_id)
    setErro(null)
    try {
      await atualizarPapelMembro(membro.membership_id, role as Exclude<AppRole, 'owner'>)
      setSucesso('Papel atualizado.')
      await carregar()
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : 'Erro ao atualizar papel.')
    } finally {
      setAcaoId(null)
    }
  }

  async function handleToggleAtivo(membro: EquipeMembro) {
    if (!podeGerir || membro.role === 'owner' || membro.user_id === currentUserId) return
    setAcaoId(membro.membership_id)
    setErro(null)
    try {
      await definirMembroAtivo(membro.membership_id, !membro.is_active)
      setSucesso(membro.is_active ? 'Acesso desativado.' : 'Acesso reativado.')
      await carregar()
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : 'Erro ao alterar status.')
    } finally {
      setAcaoId(null)
    }
  }

  async function handleRevogar(convite: EquipeConvite) {
    if (!podeGerir || convite.status !== 'pending') return
    setAcaoId(convite.id)
    setErro(null)
    try {
      await revogarConvite(convite.id)
      setSucesso('Convite revogado.')
      await carregar()
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : 'Erro ao revogar.')
    } finally {
      setAcaoId(null)
    }
  }

  const convitesPendentes = convites.filter((c) => c.status === 'pending')

  return (
    <section className="cp-panel mais-panel equipe-panel" aria-labelledby="mais-equipe-title">
      <div className="equipe-panel__head">
        <div>
          <h2 id="mais-equipe-title" className="mais-panel__title">
            Equipe
          </h2>
          <p className="cp-panel__hint">
            Cada pessoa tem um papel padrão. Em Permissões você ajusta só o necessário (ex.: gerente
            sem financeiro).
          </p>
        </div>
        {podeGerir && (
          <button type="button" className="cp-btn cp-btn--primary" onClick={abrirModal}>
            Convidar
          </button>
        )}
      </div>

      {erro && <p className="st-form-error">{erro}</p>}
      {sucesso && !modalAberto && (
        <p className="mais-success" role="status">
          {sucesso}
        </p>
      )}

      {loading ? (
        <p className="cp-panel__hint" role="status">
          Carregando equipe…
        </p>
      ) : (
        <>
          <ul className="equipe-list" aria-label="Membros da equipe">
            {membros.map((m) => {
              const isSelf = m.user_id === currentUserId
              const locked = m.role === 'owner' || isSelf || !podeGerir
              return (
                <li
                  key={m.membership_id}
                  className={m.is_active ? 'equipe-row' : 'equipe-row equipe-row--inactive'}
                >
                  <span className="equipe-avatar" aria-hidden>
                    {iniciais(m.full_name, m.email)}
                  </span>
                  <div className="equipe-row__main">
                    <div className="equipe-row__name">
                      {m.full_name?.trim() || m.email.split('@')[0]}
                      {isSelf && <span className="equipe-chip">Você</span>}
                      {!m.is_active && <span className="equipe-chip equipe-chip--warn">Inativo</span>}
                      {m.has_overrides && <span className="equipe-chip">Personalizado</span>}
                    </div>
                    <div className="equipe-row__email">{m.email}</div>
                  </div>
                  <div className="equipe-row__role">
                    {locked || m.role === 'owner' ? (
                      <span className="equipe-role-label">{labelPapel(m.role)}</span>
                    ) : (
                      <select
                        className="st-input equipe-role-select"
                        value={m.role}
                        disabled={acaoId === m.membership_id}
                        onChange={(e) => void handlePapel(m, e.target.value)}
                        aria-label={`Papel de ${m.full_name || m.email}`}
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {labelPapel(r)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  {podeGerir && m.role !== 'owner' && !isSelf && (
                    <div className="equipe-row__actions">
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost equipe-row__action"
                        onClick={() => setMembroPerms(m)}
                      >
                        Permissões
                      </button>
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost equipe-row__action"
                        disabled={acaoId === m.membership_id}
                        onClick={() => void handleToggleAtivo(m)}
                      >
                        {m.is_active ? 'Desativar' : 'Reativar'}
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          {podeGerir && convitesPendentes.length > 0 && (
            <div className="equipe-invites">
              <h3 className="equipe-invites__title">Convites pendentes</h3>
              <ul className="equipe-invite-list">
                {convitesPendentes.map((c) => (
                  <li key={c.id} className="equipe-invite-row">
                    <div className="equipe-row__main">
                      <div className="equipe-row__name">
                        {c.full_name?.trim() || c.email}
                        <span className="equipe-chip">{labelStatusConvite(c.status)}</span>
                      </div>
                      <div className="equipe-row__email">
                        {c.email} · {labelPapel(c.role)}
                      </div>
                    </div>
                    <div className="equipe-invite-row__actions">
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost"
                        onClick={() => void copiarLink(linkConvite(c.token))}
                      >
                        Copiar link
                      </button>
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost"
                        disabled={acaoId === c.id}
                        onClick={() => void handleRevogar(c)}
                      >
                        Revogar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!podeGerir && (
            <p className="cp-panel__hint">
              Somente proprietário ou administrador pode convidar e alterar papéis.
            </p>
          )}
        </>
      )}

      {membroPerms && (
        <MembroPermissoesModal
          membro={membroPerms}
          onClose={() => setMembroPerms(null)}
          onSaved={() => {
            setSucesso('Permissões atualizadas.')
            void carregar()
          }}
        />
      )}

      {modalAberto && (
        <div className="st-modal-overlay" role="presentation" onClick={() => setModalAberto(false)}>
          <div
            className="st-modal equipe-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="equipe-convite-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="st-modal__head">
              <h2 id="equipe-convite-title" className="st-modal__title">
                Convidar para a equipe
              </h2>
              <button
                type="button"
                className="st-modal__close"
                onClick={() => setModalAberto(false)}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>

            {linkGerado ? (
              <div className="equipe-modal__done">
                <p className="cp-panel__hint">
                  Convite pronto. Envie este link para a pessoa criar a senha e entrar na empresa —
                  sem abrir uma conta SaaS nova.
                </p>
                <label className="st-field">
                  <span>Link do convite</span>
                  <input className="st-input" readOnly value={linkGerado} onFocus={(e) => e.target.select()} />
                </label>
                <div className="st-form-actions">
                  <button type="button" className="cp-btn cp-btn--ghost" onClick={() => setModalAberto(false)}>
                    Fechar
                  </button>
                  <button type="button" className="cp-btn cp-btn--primary" onClick={() => void copiarLink(linkGerado)}>
                    Copiar link
                  </button>
                </div>
              </div>
            ) : (
              <form className="st-form" onSubmit={handleConvidar}>
                <p className="cp-panel__hint">
                  A pessoa receberá um link para se cadastrar já vinculada a esta bicicletaria.
                </p>
                <label className="st-field">
                  <span>Nome</span>
                  <input
                    className="st-input"
                    value={nomeConvite}
                    onChange={(e) => setNomeConvite(e.target.value)}
                    placeholder="Nome do funcionário"
                    autoComplete="name"
                  />
                </label>
                <label className="st-field">
                  <span>E-mail *</span>
                  <input
                    className="st-input"
                    type="email"
                    value={emailConvite}
                    onChange={(e) => setEmailConvite(e.target.value)}
                    placeholder="funcionario@email.com"
                    required
                    autoComplete="email"
                  />
                </label>
                <label className="st-field">
                  <span>Papel *</span>
                  <select
                    className="st-input"
                    value={papelConvite}
                    onChange={(e) => setPapelConvite(e.target.value as Exclude<AppRole, 'owner'>)}
                  >
                    {ASSIGNABLE_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {labelPapel(r)}
                      </option>
                    ))}
                  </select>
                  <span className="st-field__hint">{hintPapel(papelConvite)}</span>
                </label>
                {erro && <p className="st-form-error">{erro}</p>}
                <div className="st-form-actions">
                  <button type="button" className="cp-btn cp-btn--ghost" onClick={() => setModalAberto(false)}>
                    Cancelar
                  </button>
                  <button type="submit" className="cp-btn cp-btn--primary" disabled={salvando}>
                    {salvando ? 'Criando…' : 'Gerar convite'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
