import { useEffect, useMemo, useState } from 'react'
import { useWorkspace } from '../../context/WorkspaceContext'
import { getConfiguracionAgenda, type ConfiguracionOperativaAgenda } from './configuracionService'

const SPANISH_WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

export function useConfiguracionAgenda(agendaId: number) {
  const { selectedAgenda, agendaConfigRevision } = useWorkspace()
  const [state, setState] = useState<{ agendaId: number; revision: number; config: ConfiguracionOperativaAgenda | null }>({
    agendaId: 0,
    revision: -1,
    config: null,
  })
  const [loadingAgendaId, setLoadingAgendaId] = useState(0)

  useEffect(() => {
    if (agendaId <= 0) return
    const controller = new AbortController()
    let live = true
    setLoadingAgendaId(agendaId)
    getConfiguracionAgenda(agendaId, controller.signal)
      .then((loaded) => {
        if (live) setState({ agendaId, revision: agendaConfigRevision, config: loaded })
      })
      .catch(() => {
        if (live) setState({ agendaId, revision: agendaConfigRevision, config: null })
      })
      .finally(() => {
        if (live) setLoadingAgendaId((current) => current === agendaId ? 0 : current)
      })
    return () => {
      live = false
      controller.abort()
    }
  }, [agendaId, selectedAgenda.weeklySchedule, agendaConfigRevision])

  const config = state.agendaId === agendaId && state.revision === agendaConfigRevision ? state.config : null

  const schedule = useMemo<Record<string, { start: string; end: string }>>(
    () =>
      Object.fromEntries(
        (config?.horariosPorDia ?? []).map((h) => [
          SPANISH_WEEKDAYS[h.diaSemana === 7 ? 0 : h.diaSemana],
          { start: h.horaInicio, end: h.horaFin },
        ]),
      ),
    [config],
  )

  return { config, schedule, isLoading: loadingAgendaId === agendaId || state.agendaId !== agendaId || state.revision !== agendaConfigRevision }
}
