import { useEffect, useMemo, useState } from 'react'
import {
  CUSTOMIZABLE_MODULES,
  applyModuleOverrides,
  flattenCustomizableModules,
  labelPapel,
  overridesFromEffective,
  type CustomizableModuleDef,
  type ModuleOverrides,
} from '../../lib/permissions'
import {
  obterPermissoesMembro,
  salvarOverridesMembro,
  type EquipeMembro,
} from '../../services/equipe.service'

type MembroPermissoesModalProps = {
  membro: EquipeMembro
  onClose: () => void
  onSaved: () => void
}

function PermRow({
  mod,
  role,
  enabled,
  nested,
  onToggle,
}: {
  mod: CustomizableModuleDef
  role: string
  enabled: Record<string, boolean>
  nested?: boolean
  onToggle: (key: string) => void
}) {
  const base = applyModuleOverrides(role, {}, mod.key)
  const on = Boolean(enabled[mod.key])
  const custom = on !== base
  const parentOff = Boolean(mod.key.includes('.') && !enabled[mod.key.split('.')[0] ?? ''])

  return (
    <li className={nested ? 'equipe-perm-row equipe-perm-row--nested' : 'equipe-perm-row'}>
      <div className="equipe-perm-row__text">
        <div className="equipe-perm-row__label">
          {mod.label}
          {custom && !parentOff && <span className="equipe-chip">Personalizado</span>}
        </div>
        <div className="equipe-perm-row__hint">{mod.hint}</div>
      </div>
      <button
        type="button"
        className={on && !parentOff ? 'equipe-switch equipe-switch--on' : 'equipe-switch'}
        role="switch"
        aria-checked={on && !parentOff}
        aria-label={mod.label}
        disabled={parentOff}
        onClick={() => onToggle(mod.key)}
      >
        <span className="equipe-switch__knob" aria-hidden />
      </button>
    </li>
  )
}

export function MembroPermissoesModal({ membro, onClose, onSaved }: MembroPermissoesModalProps) {
  const [loading, setLoading] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enabled, setEnabled] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setErro(null)
    obterPermissoesMembro(membro.membership_id)
      .then((row) => {
        if (cancelled) return
        const next: Record<string, boolean> = {}
        for (const { key } of flattenCustomizableModules()) {
          next[key] = applyModuleOverrides(row.role, row.module_overrides, key)
        }
        setEnabled(next)
      })
      .catch((e: unknown) => {
        if (cancelled) return
        setErro(e instanceof Error ? e.message : 'Erro ao carregar permissões.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [membro.membership_id])

  const qtdExcecoes = useMemo(() => {
    let n = 0
    for (const { key } of flattenCustomizableModules()) {
      if (Boolean(enabled[key]) !== applyModuleOverrides(membro.role, {}, key)) n += 1
    }
    return n
  }, [enabled, membro.role])

  function toggle(key: string) {
    setEnabled((prev) => {
      const nextOn = !prev[key]
      const next = { ...prev, [key]: nextOn }
      // Ao ligar Financeiro, liga todas as abas; ao desligar, desliga as abas.
      if (key === 'financeiro') {
        for (const child of flattenCustomizableModules().filter((m) => m.key.startsWith('financeiro.'))) {
          next[child.key] = nextOn
        }
      }
      return next
    })
  }

  function restaurarPadrao() {
    const next: Record<string, boolean> = {}
    for (const { key } of flattenCustomizableModules()) {
      next[key] = applyModuleOverrides(membro.role, {}, key)
    }
    setEnabled(next)
  }

  async function handleSalvar(e: React.FormEvent) {
    e.preventDefault()
    setSalvando(true)
    setErro(null)
    try {
      const overrides: ModuleOverrides = overridesFromEffective(membro.role, enabled)
      await salvarOverridesMembro(membro.membership_id, overrides)
      onSaved()
      onClose()
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar.')
    } finally {
      setSalvando(false)
    }
  }

  const nome = membro.full_name?.trim() || membro.email

  return (
    <div className="st-modal-overlay" role="presentation" onClick={onClose}>
      <div
        className="st-modal equipe-modal equipe-modal--perms"
        role="dialog"
        aria-modal="true"
        aria-labelledby="equipe-perms-title"
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="st-modal__head">
          <h2 id="equipe-perms-title" className="st-modal__title">
            Permissões
          </h2>
          <button type="button" className="st-modal__close" onClick={onClose} aria-label="Fechar">
            ×
          </button>
        </div>

        <form className="st-form" onSubmit={handleSalvar}>
          <p className="cp-panel__hint">
            Base: <strong>{labelPapel(membro.role)}</strong> de {nome}. No Financeiro você pode
            liberar só algumas abas (ex.: só A pagar).
          </p>

          {loading ? (
            <p className="cp-panel__hint" role="status">
              Carregando…
            </p>
          ) : (
            <ul className="equipe-perm-list">
              {CUSTOMIZABLE_MODULES.map((mod) => (
                <li key={mod.key} className="equipe-perm-group">
                  <ul className="equipe-perm-group__list">
                    <PermRow
                      mod={mod}
                      role={membro.role}
                      enabled={enabled}
                      onToggle={toggle}
                    />
                    {mod.children?.map((child) => (
                      <PermRow
                        key={child.key}
                        mod={child}
                        role={membro.role}
                        enabled={enabled}
                        nested
                        onToggle={toggle}
                      />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}

          {erro && <p className="st-form-error">{erro}</p>}

          <div className="st-form-actions equipe-perm-actions">
            <button
              type="button"
              className="cp-btn cp-btn--ghost"
              onClick={restaurarPadrao}
              disabled={loading || salvando || qtdExcecoes === 0}
            >
              Restaurar padrão
            </button>
            <div className="equipe-perm-actions__right">
              <button type="button" className="cp-btn cp-btn--ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="cp-btn cp-btn--primary" disabled={loading || salvando}>
                {salvando ? 'Salvando…' : 'Salvar'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
