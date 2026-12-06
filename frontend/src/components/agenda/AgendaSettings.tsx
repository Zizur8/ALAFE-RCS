import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import {
  DEFAULT_WEEKLY_SCHEDULE,
  WEEKDAY_KEYS,
  useWorkspace,
  type AgendaProfile,
  type WeeklySchedule,
} from '../../context/WorkspaceContext'
import { filterMonedasByUse, getMonedas, getPaises, type MonedaCatalogo, type PaisCatalogo } from '../../features/catalogos/catalogosService'
import {
  getAgendasConfiguracion,
  createAgendaConfiguracion,
  getConfiguracionAgenda,
  updateConfiguracionAgenda,
  updateConfiguracionGlobal,
  type AgendaResumenConfiguracion,
  type ConfiguracionGlobal,
  type ConfiguracionOperativaAgenda,
  type FormatoFecha,
} from '../../features/configuracion/configuracionService'
import { decimalInputError, parseDecimalInput } from '../../features/eventos/currencyUtils'

interface AgendaRow
  extends Pick<
    AgendaResumenConfiguracion,
    'id' | 'nombre' | 'monedaCodigo' | 'zonaHoraria' | 'activo'
  > {
  nombreComercial: string | null
  exigirAnticipoParaConfirmar: boolean
  permitirTraslapes: boolean
  telefonoPaisCodigo?: string | null
  telefonoContacto?: string | null
  direccionNegocio?: string | null
}

const COMMON_TIME_ZONES = [
  'America/Matamoros',
  'America/Mexico_City',
  'America/Monterrey',
  'America/Tijuana',
  'America/Cancun',
  'America/Chihuahua',
  'America/Hermosillo',
  'America/Mazatlan',
  'America/Los_Angeles',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Bogota',
  'America/Lima',
  'America/Santiago',
  'America/Argentina/Buenos_Aires',
]
const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

function weeklyScheduleFromConfig(
  schedules: ConfiguracionOperativaAgenda['horariosPorDia'],
): WeeklySchedule {
  const result = structuredClone(DEFAULT_WEEKLY_SCHEDULE)
  for (const schedule of schedules) {
    const dayKey = WEEKDAY_KEYS[schedule.diaSemana === 7 ? 0 : schedule.diaSemana]
    result[dayKey] = { start: schedule.horaInicio, end: schedule.horaFin }
  }
  return result
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function isValidHour(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function rowFromCurrentAgenda(agenda: AgendaProfile): AgendaRow {
  return {
    id: Number(agenda.id),
    nombre: agenda.name,
    nombreComercial: null,
    monedaCodigo: agenda.currency,
    zonaHoraria: agenda.timeZone,
    activo: true,
    exigirAnticipoParaConfirmar: false,
    permitirTraslapes: false,
  }
}

export default function AgendaSettings() {
  const { hasPermission, user, refreshUser } = useAuth()
  const { agendas, setAgendas, selectedAgenda, globalConfig: sharedGlobalConfig, globalConfigLoading, setGlobalConfig: setSharedGlobalConfig, refreshAgendaConfig } = useWorkspace()
  const canEditGlobal = hasPermission('config.cuenta.editar')
  const canEditAgenda = hasPermission('config.agenda.editar')
  const canManageAgendas = Boolean(user?.esPropietario || hasPermission('agendas.administrar'))
  const canListAllAgendas = canManageAgendas
  const [currencies, setCurrencies] = useState<MonedaCatalogo[]>([])
  const [countries, setCountries] = useState<PaisCatalogo[]>([])
  const [globalConfig, setGlobalConfig] = useState<ConfiguracionGlobal | null>(null)
  const [tipoCambioUsdMxnInput, setTipoCambioUsdMxnInput] = useState(() =>
    sharedGlobalConfig ? String(sharedGlobalConfig.tipoCambioUsdMxn) : '',
  )
  const [rows, setRows] = useState<AgendaRow[]>([])
  const [globalLoading, setGlobalLoading] = useState(true)
  const [agendasLoading, setAgendasLoading] = useState(true)
  const [globalSaving, setGlobalSaving] = useState(false)
  const [globalMessage, setGlobalMessage] = useState('')
  const [globalError, setGlobalError] = useState('')
  const [listError, setListError] = useState('')
  const [rowFeedback, setRowFeedback] = useState<Record<number, string>>({})
  const agendaRequest = useRef(0)
  const selectedAgendaRequest = useRef<number | null>(null)
  useEffect(() => () => { agendaRequest.current++ }, [])
  const [editingAgendaId, setEditingAgendaId] = useState<number | null>(null)
  const [agendaDraft, setAgendaDraft] = useState<ConfiguracionOperativaAgenda | null>(null)
  const [agendaLoading, setAgendaLoading] = useState(false)
  const [agendaSaving, setAgendaSaving] = useState(false)
  const [agendaError, setAgendaError] = useState('')
  const [agendaMessage, setAgendaMessage] = useState('')
  const [agendaTab, setAgendaTab] = useState<'general' | 'hours'>('general')
  const [createOpen, setCreateOpen] = useState(false)
  const [createSaving, setCreateSaving] = useState(false)
  const [createError, setCreateError] = useState('')
  const [createDraft, setCreateDraft] = useState({
    nombre: '', nombreEventoDefault: 'Evento', monedaCodigo: '', zonaHoraria: '',
    horaAperturaDefault: '09:00', horaCierreDefault: '22:00', telefonoPaisCodigo: 'MX',
    telefonoContacto: '', direccionNegocio: '', notaGeneral: '',
  })
  const agendaIdsKey = agendas.map((agenda) => agenda.id).join(',')
  const agendasRef = useRef(agendas)
  useEffect(() => {
    getPaises().then(setCountries).catch((error: unknown) => setListError(messageOf(error, 'No se pudo cargar el catálogo de países.')))
  }, [])

  useEffect(() => {
    agendasRef.current = agendas
  })

  useEffect(() => {
    let current = true
    getMonedas()
      .then((money) => {
        if (!current) return
        setCurrencies(money)
      })
      .catch((error: unknown) => {
        if (current) setGlobalError(messageOf(error, 'No se pudo cargar la configuración global.'))
      })
      .finally(() => {
        if (current) setGlobalLoading(false)
      })
    return () => {
      current = false
    }
  }, [])

  useEffect(() => {
    if (!sharedGlobalConfig) return
    setGlobalConfig(sharedGlobalConfig)
    setTipoCambioUsdMxnInput(String(sharedGlobalConfig.tipoCambioUsdMxn))
  }, [sharedGlobalConfig])

  useEffect(() => {
    setGlobalLoading(globalConfigLoading)
  }, [globalConfigLoading])

  useEffect(() => {
    let current = true
    const loadAgendas = async () => {
      setAgendasLoading(true)
      try {
        const items: AgendaRow[] = canListAllAgendas
          ? (await getAgendasConfiguracion()).map((item) => ({
              id: item.id,
              nombre: item.nombre,
              monedaCodigo: item.monedaCodigo,
              zonaHoraria: item.zonaHoraria,
              activo: item.activo,
              nombreComercial: null,
              exigirAnticipoParaConfirmar: false,
              permitirTraslapes: false,
            }))
          : agendasRef.current.map(rowFromCurrentAgenda)
        if (!current) return
        setRows(items)
        const configured = await Promise.all(
          items.map(async (item) => {
            try {
              return await getConfiguracionAgenda(item.id)
            } catch {
              return null
            }
          }),
        )
        if (!current) return
        setRows((old) =>
          old.map((item) => {
            const config = configured.find((value) => value?.id === item.id)
            return config
              ? {
                  ...item,
                  nombre: config.nombre,
                  nombreComercial: config.nombreComercial,
                  monedaCodigo: config.monedaCodigo,
                  zonaHoraria: config.zonaHoraria,
                  exigirAnticipoParaConfirmar: config.exigirAnticipoParaConfirmar,
                  permitirTraslapes: config.permitirTraslapes,
                }
              : item
          }),
        )
      } catch (error: unknown) {
        if (current) setListError(messageOf(error, 'No se pudieron cargar las agendas.'))
      } finally {
        if (current) setAgendasLoading(false)
      }
    }
    void loadAgendas()
    return () => {
      current = false
    }
  }, [canListAllAgendas, agendaIdsKey])

  const closeAgenda = () => {
    selectedAgendaRequest.current = null
    setEditingAgendaId(null)
  }

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !agendaSaving) closeAgenda()
    }
    if (editingAgendaId !== null) window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [editingAgendaId, agendaSaving])

  useEffect(() => {
    if (!createOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !createSaving) setCreateOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [createOpen, createSaving])

  useEffect(() => {
    if (!createOpen) return
    setCreateDraft((draft) => ({
      ...draft,
      monedaCodigo: sharedGlobalConfig?.monedaPredeterminadaCodigo || currencies.find((currency) => currency.habilitadaEnAgenda)?.codigo || draft.monedaCodigo,
      zonaHoraria: selectedAgenda?.timeZone || draft.zonaHoraria || 'America/Matamoros',
    }))
  }, [createOpen, sharedGlobalConfig, currencies, selectedAgenda?.timeZone])

  const createAgenda = async () => {
    if (!canManageAgendas) return
    setCreateSaving(true)
    setCreateError('')
    try {
      const phone = createDraft.telefonoContacto.trim()
      await createAgendaConfiguracion({
        nombre: createDraft.nombre.trim(),
        monedaCodigo: createDraft.monedaCodigo,
        zonaHoraria: createDraft.zonaHoraria,
        nombreEventoDefault: createDraft.nombreEventoDefault.trim() || 'Evento',
        horaAperturaDefault: createDraft.horaAperturaDefault,
        horaCierreDefault: createDraft.horaCierreDefault,
        ...(phone ? { telefonoPaisCodigo: createDraft.telefonoPaisCodigo.trim().toUpperCase(), telefonoContacto: phone } : {}),
        direccionNegocio: createDraft.direccionNegocio.trim() || null,
        mostrarNotaGeneral: Boolean(createDraft.notaGeneral.trim()),
        notaGeneral: createDraft.notaGeneral.trim() || null,
        activo: true,
      })
      const [freshUser, allAgendas] = await Promise.all([
        refreshUser(),
        getAgendasConfiguracion(),
      ])
      setRows(allAgendas.map((item) => ({
        id: item.id,
        nombre: item.nombre,
        nombreComercial: null,
        monedaCodigo: item.monedaCodigo,
        zonaHoraria: item.zonaHoraria,
        activo: item.activo,
        exigirAnticipoParaConfirmar: false,
        permitirTraslapes: false,
      })))
      setAgendas((current) => {
        const fromMe = freshUser.agendas.map((item) => ({
          id: String(item.id), name: item.nombre, business: '', defaultEventName: item.nombreEventoDefault || 'Evento',
          currency: item.monedaCodigo, timeZone: item.zonaHoraria, showGeneralNote: false, generalNote: '',
          weeklySchedule: structuredClone(DEFAULT_WEEKLY_SCHEDULE),
        }))
        return fromMe.map((item) => {
          const previous = current.find((agenda) => agenda.id === item.id)
          return previous ? { ...item, ...previous, name: item.name, currency: item.currency, timeZone: item.timeZone } : item
        })
      })
      setCreateOpen(false)
      setCreateDraft((draft) => ({ ...draft, nombre: '', nombreEventoDefault: 'Evento', telefonoContacto: '', direccionNegocio: '', notaGeneral: '' }))
    } catch (error) {
      setCreateError(messageOf(error, 'No se pudo crear la agenda.'))
    } finally {
      setCreateSaving(false)
    }
  }

  const saveGlobal = async () => {
    if (!globalConfig || !canEditGlobal) return
    const tipoCambioUsdMxn = parseDecimalInput(tipoCambioUsdMxnInput, 4)
    if (!Number.isFinite(tipoCambioUsdMxn) && tipoCambioUsdMxnInput.trim()) {
      setGlobalError(decimalInputError(4))
      setGlobalMessage('')
      return
    }
    if (!Number.isFinite(tipoCambioUsdMxn) || tipoCambioUsdMxn <= 0 || tipoCambioUsdMxn > 999999.9999) {
      setGlobalError('Ingresa un tipo de cambio mayor que cero y hasta 999999.9999, con un máximo de 4 decimales.')
      setGlobalMessage('')
      return
    }
    setGlobalSaving(true)
    setGlobalMessage('')
    setGlobalError('')
    try {
      const saved = await updateConfiguracionGlobal({
          monedaPredeterminadaCodigo: globalConfig.monedaPredeterminadaCodigo,
          tipoCambioUsdMxn,
          formatoFecha: globalConfig.formatoFecha,
          mostrarFinesDeSemanaPrimero: globalConfig.mostrarFinesDeSemanaPrimero,
        })
      setGlobalConfig(saved)
      setTipoCambioUsdMxnInput(String(saved.tipoCambioUsdMxn))
      setSharedGlobalConfig(saved)
      setGlobalMessage('Configuración global guardada.')
    } catch (error) {
      setGlobalError(messageOf(error, 'No se pudo guardar la configuración global.'))
    } finally {
      setGlobalSaving(false)
    }
  }

  const openAgenda = async (agendaId: number) => {
    const requestId = ++agendaRequest.current
    selectedAgendaRequest.current = agendaId
    setEditingAgendaId(agendaId)
    setAgendaDraft(null)
    setAgendaError('')
    setAgendaMessage('')
    setAgendaTab('general')
    setAgendaLoading(true)
    try {
      const loaded = await getConfiguracionAgenda(agendaId)
      if (agendaRequest.current === requestId && selectedAgendaRequest.current === agendaId) setAgendaDraft(loaded)
    } catch (error) {
      if (agendaRequest.current === requestId && selectedAgendaRequest.current === agendaId && !(error instanceof Error && error.name === 'AbortError')) setAgendaError(messageOf(error, 'No se pudo cargar la configuración de agenda.'))
    } finally {
      if (agendaRequest.current === requestId && selectedAgendaRequest.current === agendaId) setAgendaLoading(false)
    }
  }

  const saveAgenda = async () => {
    if (!agendaDraft || agendaDraft.id !== editingAgendaId || !canEditAgenda || agendaSaving) return
    setAgendaSaving(true)
    setAgendaError('')
    setAgendaMessage('')
    try {
      const saved = await updateConfiguracionAgenda(agendaDraft.id, {
        nombreComercial: agendaDraft.nombreComercial?.trim() || null,
        nombreEventoDefault: agendaDraft.nombreEventoDefault.trim(),
        telefonoPaisCodigo: agendaDraft.telefonoPaisCodigo ?? '',
        telefonoContacto: agendaDraft.telefonoContacto ?? '',
        direccionNegocio: agendaDraft.direccionNegocio ?? '',
        monedaCodigo: agendaDraft.monedaCodigo,
        zonaHoraria: agendaDraft.zonaHoraria,
        exigirAnticipoParaConfirmar: agendaDraft.exigirAnticipoParaConfirmar,
        permitirTraslapes: agendaDraft.permitirTraslapes,
        notaGeneral: agendaDraft.notaGeneral?.trim() || null,
        mostrarNotaGeneral: agendaDraft.mostrarNotaGeneral,
        horariosPorDia: agendaDraft.horariosPorDia,
      })
      setAgendaDraft(saved)
      refreshAgendaConfig()
      setRows((items) =>
        items.map((item) =>
          item.id === saved.id
            ? {
                ...item,
                nombre: saved.nombre,
                nombreComercial: saved.nombreComercial,
                monedaCodigo: saved.monedaCodigo,
                zonaHoraria: saved.zonaHoraria,
                exigirAnticipoParaConfirmar: saved.exigirAnticipoParaConfirmar,
                permitirTraslapes: saved.permitirTraslapes,
                telefonoPaisCodigo: saved.telefonoPaisCodigo,
                telefonoContacto: saved.telefonoContacto,
                direccionNegocio: saved.direccionNegocio,
              }
            : item,
        ),
      )
      setAgendas((items) =>
        items.map((item) =>
          item.id === String(saved.id)
            ? {
                ...item,
                name: saved.nombre,
                business: saved.nombreComercial ?? '',
                defaultEventName: saved.nombreEventoDefault,
                currency: saved.monedaCodigo,
                timeZone: saved.zonaHoraria,
                telefonoPaisCodigo: saved.telefonoPaisCodigo,
                telefonoContacto: saved.telefonoContacto,
                direccionNegocio: saved.direccionNegocio,
                showGeneralNote: saved.mostrarNotaGeneral,
                generalNote: saved.notaGeneral ?? '',
                weeklySchedule: weeklyScheduleFromConfig(saved.horariosPorDia),
              }
            : item,
        ),
      )
      setRowFeedback((items) => ({ ...items, [saved.id]: 'Cambios guardados.' }))
      setAgendaMessage('Cambios guardados correctamente.')
    } catch (error) {
      setAgendaError(messageOf(error, 'No se pudo guardar la configuración de agenda.'))
    } finally {
      setAgendaSaving(false)
    }
  }

  const validateAndSaveAgenda = () => {
    if (!agendaDraft) return
    if (!agendaDraft.nombreEventoDefault.trim() || agendaDraft.nombreEventoDefault.trim().length > 150) {
      setAgendaError('El nombre predeterminado del evento es obligatorio y no puede superar 150 caracteres.')
      setAgendaTab('general')
      return
    }
    const invalidDay = agendaDraft.horariosPorDia.find(
      (day) => day.activo && (!isValidHour(day.horaInicio) || !isValidHour(day.horaFin) || day.horaInicio === day.horaFin),
    )
    if (invalidDay) {
      setAgendaError(
        `Revisa el formato y el rango horario de ${DAY_NAMES[invalidDay.diaSemana - 1]}. Las horas deben ser válidas y distintas.`,
      )
      return
    }
    void saveAgenda()
  }

  const hasInvalidSchedule = Boolean(
    agendaDraft?.horariosPorDia.some(
      (day) => day.activo && (!isValidHour(day.horaInicio) || !isValidHour(day.horaFin) || day.horaInicio === day.horaFin),
    ),
  )

  return (
    <section className="settings-page">
      <header className="settings-page__heading">
        <div>
          <span className="section-kicker">ESPACIO DE TRABAJO</span>
          <h1>Configuración</h1>
          <p>Administra las preferencias globales y los datos de tus agendas.</p>
        </div>
      </header>
      <div className="settings-layout">
        <aside className="settings-nav" aria-label="Secciones de configuración">
          <a href="#configuracion-general" className="settings-nav__item is-active">
            General
          </a>
          <a href="#configuracion-agendas" className="settings-nav__item">
            Agendas <span>{rows.length}</span>
          </a>
        </aside>
        <div className="settings-sections">
          <section className="settings-card" id="configuracion-general">
            <div className="settings-card__heading">
              <div>
                <span className="section-kicker">CUENTA</span>
                <h2>Configuración global</h2>
                <p>Estas preferencias se aplican a todas las agendas.</p>
              </div>
            </div>
            <div className="settings-form-grid">
              {globalLoading ? (
                <p role="status">Cargando configuración global…</p>
              ) : (
                globalConfig && (
                  <>
                    <label>
                      Moneda predeterminada
                      <select
                        disabled={!canEditGlobal}
                        value={globalConfig.monedaPredeterminadaCodigo}
                        onChange={(event) =>
                          setGlobalConfig({
                            ...globalConfig,
                            monedaPredeterminadaCodigo: event.target.value,
                          })
                        }
                      >
                        {filterMonedasByUse(currencies, 'agenda', globalConfig.monedaPredeterminadaCodigo).map((currency) => (
                          <option key={currency.codigo} value={currency.codigo}>
                            {currency.nombre} ({currency.codigo})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Tipo de cambio del dólar (1 USD = MXN)
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        disabled={!canEditGlobal}
                        value={tipoCambioUsdMxnInput}
                        onChange={(event) => {
                          setTipoCambioUsdMxnInput(event.target.value)
                          setGlobalError('')
                        }}
                        aria-label="Tipo de cambio del dólar (1 USD = MXN)"
                        aria-invalid={Boolean(globalError)}
                      />
                      <small>Prellena anticipos y pagos USD↔MXN; no modifica movimientos ya registrados.</small>
                    </label>
                    <label>
                      Formato de fecha
                      <select
                        disabled={!canEditGlobal}
                        value={globalConfig.formatoFecha}
                        onChange={(event) =>
                          setGlobalConfig({
                            ...globalConfig,
                            formatoFecha: event.target.value as FormatoFecha,
                          })
                        }
                      >
                        <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                        <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                        <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                      </select>
                    </label>
                    <label className="settings-toggle">
                      <span>
                        <strong>Mostrar fines de semana primero</strong>
                        <small>Prioriza sábado y domingo en la vista de agenda.</small>
                      </span>
                      <input
                        type="checkbox"
                        disabled={!canEditGlobal}
                        checked={globalConfig.mostrarFinesDeSemanaPrimero}
                        onChange={(event) =>
                          setGlobalConfig({
                            ...globalConfig,
                            mostrarFinesDeSemanaPrimero: event.target.checked,
                          })
                        }
                      />
                    </label>
                  </>
                )
              )}
            </div>
            {globalError && (
              <p className="settings-feedback settings-feedback--error" role="alert">
                {globalError}
              </p>
            )}
            {globalMessage && (
              <p className="settings-feedback settings-feedback--success" role="status">
                {globalMessage}
              </p>
            )}
            {!canEditGlobal && (
              <p className="settings-permission-note">
                Tu rol no tiene el permiso <code>config.cuenta.editar</code>; esta configuración es
                de solo lectura.
              </p>
            )}
            {canEditGlobal && (
              <div className="settings-save-row">
                <button
                  type="button"
                  className="new-event-button"
                  disabled={globalLoading || globalSaving || !globalConfig}
                  onClick={() => void saveGlobal()}
                >
                  {globalSaving ? 'Guardando…' : 'Guardar configuración global'}
                </button>
              </div>
            )}
          </section>

          <section className="settings-card" id="configuracion-agendas">
            <div className="settings-card__heading settings-card__heading--row">
              <div>
                <span className="section-kicker">NEGOCIOS</span>
                <h2>Agendas</h2>
                <p>
                  Datos y reglas operativas de cada agenda.{' '}
                  {user?.plan.limiteAgendas == null
                    ? `${rows.filter((agenda) => agenda.activo).length} agenda${rows.filter((agenda) => agenda.activo).length === 1 ? '' : 's'} · Plan ilimitado`
                    : `${rows.filter((agenda) => agenda.activo).length} de ${user.plan.limiteAgendas} agendas activas${user.plan.nombre ? ` · Plan ${user.plan.nombre}` : ''}`}
                </p>
              </div>
              {canManageAgendas && (
                <button
                  type="button"
                  className="new-event-button settings-create-agenda"
                  disabled={agendasLoading || (user?.plan.limiteAgendas != null && rows.filter((agenda) => agenda.activo).length >= user.plan.limiteAgendas)}
                  onClick={() => { setCreateError(''); setCreateOpen(true) }}
                >
                  + Nueva agenda
                </button>
              )}
            </div>
            {canManageAgendas && user?.plan.limiteAgendas != null && rows.filter((agenda) => agenda.activo).length >= user.plan.limiteAgendas && (
              <p className="settings-plan-limit" role="status">Has alcanzado el límite de agendas de tu plan</p>
            )}
            {listError && (
              <p className="settings-feedback settings-feedback--error" role="alert">
                {listError}
              </p>
            )}
            {agendasLoading ? (
              <p role="status">Cargando agendas…</p>
            ) : rows.length === 0 ? (
              <p>No hay agendas disponibles para tu usuario.</p>
            ) : (
              <div className="settings-agenda-list" role="list" aria-label="Agendas">
                {rows.map((agenda) => (
                  <article
                    className="settings-agenda settings-agenda--row"
                    role="listitem"
                    key={agenda.id}
                  >
                    <div className="settings-agenda__summary">
                      <span className="settings-agenda__icon" aria-hidden="true">
                        ▦
                      </span>
                      <div className="settings-agenda__identity">
                        <strong>{agenda.nombreComercial || agenda.nombre}</strong>
                        {agenda.nombreComercial && <small>Nombre interno: {agenda.nombre}</small>}
                        <small>
                          {agenda.monedaCodigo} ·{' '}
                          {agenda.zonaHoraria || 'Zona horaria no disponible'}
                        </small>
                      </div>
                      <div className="settings-agenda__badges">
                        <span
                          className={`agenda-status-badge${agenda.activo ? ' is-active' : ''}`}
                        >
                          {agenda.activo ? 'Activa' : 'Inactiva'}
                        </span>
                        <span className="agenda-rule-badge">
                          {agenda.exigirAnticipoParaConfirmar
                            ? 'Anticipo obligatorio'
                            : 'Anticipo no requerido'}
                        </span>
                        <span className="agenda-rule-badge">
                          {agenda.permitirTraslapes ? 'Traslapes permitidos' : 'Sin traslapes'}
                        </span>
                      </div>
                      <div className="settings-agenda__action">
                        <button
                          type="button"
                          className="cancel-button"
                          onClick={() => void openAgenda(agenda.id)}
                        >
                          {canEditAgenda ? 'Editar' : 'Ver'}
                        </button>
                        {rowFeedback[agenda.id] && (
                          <small role="status">{rowFeedback[agenda.id]}</small>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {createOpen && (
        <div className="agenda-modal-backdrop" onMouseDown={(event) => {
          if (!createSaving && event.target === event.currentTarget) setCreateOpen(false)
        }}>
          <section className="event-dialog settings-agenda-dialog settings-create-dialog" role="dialog" aria-modal="true" aria-labelledby="create-agenda-title" aria-busy={createSaving}>
            <header className="settings-agenda-dialog__header">
              <div><span className="section-kicker">NEGOCIOS</span><h2 id="create-agenda-title">Nueva agenda</h2><p>Define los datos iniciales de esta agenda.</p></div>
              <button type="button" className="dialog-close" aria-label="Cerrar" disabled={createSaving} onClick={() => setCreateOpen(false)}>×</button>
            </header>
            <div className="settings-agenda-dialog__body">
              <div className="settings-form-grid settings-create-form">
                <label>Nombre de la agenda<input required autoFocus maxLength={150} value={createDraft.nombre} onChange={(event) => setCreateDraft({ ...createDraft, nombre: event.target.value })} /></label>
                <label>Nombre predeterminado del evento<input required maxLength={150} value={createDraft.nombreEventoDefault} onChange={(event) => setCreateDraft({ ...createDraft, nombreEventoDefault: event.target.value })} /></label>
                <label>Moneda<select required value={createDraft.monedaCodigo} onChange={(event) => setCreateDraft({ ...createDraft, monedaCodigo: event.target.value })}><option value="" disabled>Selecciona una moneda</option>{filterMonedasByUse(currencies, 'agenda', createDraft.monedaCodigo).map((currency) => <option key={currency.codigo} value={currency.codigo}>{currency.nombre} ({currency.codigo})</option>)}</select></label>
                <label>Zona horaria<select required value={createDraft.zonaHoraria} onChange={(event) => setCreateDraft({ ...createDraft, zonaHoraria: event.target.value })}>{Array.from(new Set([createDraft.zonaHoraria, ...COMMON_TIME_ZONES].filter(Boolean))).map((zone) => <option key={zone} value={zone}>{zone}</option>)}</select></label>
                <label>Hora de apertura<input type="time" required value={createDraft.horaAperturaDefault} onChange={(event) => setCreateDraft({ ...createDraft, horaAperturaDefault: event.target.value })} /></label>
                <label>Hora de cierre<input type="time" required value={createDraft.horaCierreDefault} onChange={(event) => setCreateDraft({ ...createDraft, horaCierreDefault: event.target.value })} /></label>
                <label>País del teléfono<select value={createDraft.telefonoPaisCodigo} onChange={(event) => setCreateDraft({ ...createDraft, telefonoPaisCodigo: event.target.value })}>{countries.map((country) => <option key={country.codigo} value={country.codigo}>{country.nombre} ({country.codigo} · {country.codigoLada})</option>)}</select></label>
                <label>Teléfono de contacto<input type="tel" maxLength={20} value={createDraft.telefonoContacto} onChange={(event) => setCreateDraft({ ...createDraft, telefonoContacto: event.target.value })} /></label>
                <label className="settings-create-form__wide">Dirección<input maxLength={200} value={createDraft.direccionNegocio} onChange={(event) => setCreateDraft({ ...createDraft, direccionNegocio: event.target.value })} /></label>
                <label className="settings-create-form__wide">Nota general<textarea maxLength={1000} rows={3} value={createDraft.notaGeneral} onChange={(event) => setCreateDraft({ ...createDraft, notaGeneral: event.target.value })} /></label>
              </div>
            </div>
            <footer className="settings-agenda-dialog__footer">
              {createError && <p className="settings-feedback settings-feedback--error" role="alert">{createError}</p>}
              <div className="settings-agenda-dialog__actions"><button type="button" className="cancel-button" disabled={createSaving} onClick={() => setCreateOpen(false)}>Cancelar</button><button type="button" className="new-event-button" disabled={createSaving || !createDraft.nombre.trim() || !createDraft.monedaCodigo || !createDraft.zonaHoraria} onClick={() => void createAgenda()}>{createSaving ? 'Creando…' : 'Crear agenda'}</button></div>
            </footer>
          </section>
        </div>
      )}

      {editingAgendaId !== null && (
        <div
          className="agenda-modal-backdrop"
          onMouseDown={(event) => {
            if (!agendaSaving && event.target === event.currentTarget) closeAgenda()
          }}
        >
          <section
            className="event-dialog settings-agenda-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="agenda-settings-title"
            aria-busy={agendaLoading || agendaSaving}
          >
            <header className="settings-agenda-dialog__header">
              <div>
                <span className="section-kicker">CONFIGURACIÓN DE AGENDA</span>
                <h2 id="agenda-settings-title">
                  {canEditAgenda ? 'Editar agenda' : 'Ver agenda'}
                </h2>
                <p>{agendaDraft?.nombre ?? 'Carga los datos y reglas de esta agenda.'}</p>
              </div>
              <button
                type="button"
                className="dialog-close"
                aria-label="Cerrar"
                disabled={agendaSaving}
                onClick={() => closeAgenda()}
              >
                ×
              </button>
            </header>

            <div
              className="settings-agenda-tabs"
              role="tablist"
              aria-label="Secciones de configuración de agenda"
            >
              <button
                type="button"
                role="tab"
                id="agenda-tab-general"
                aria-selected={agendaTab === 'general'}
                aria-controls="agenda-panel-general"
                className={agendaTab === 'general' ? 'is-active' : ''}
                onClick={() => setAgendaTab('general')}
              >
                General y reglas
              </button>
              <button
                type="button"
                role="tab"
                id="agenda-tab-hours"
                aria-selected={agendaTab === 'hours'}
                aria-controls="agenda-panel-hours"
                className={agendaTab === 'hours' ? 'is-active' : ''}
                onClick={() => setAgendaTab('hours')}
              >
                Horarios por día
                {hasInvalidSchedule && (
                  <i
                    className="settings-agenda-tabs__error-dot"
                    aria-label="Hay horarios por corregir"
                  />
                )}
              </button>
            </div>

            <div className="settings-agenda-dialog__body">
              {agendaLoading ? (
                <p role="status" className="settings-agenda-loading">
                  Cargando configuración…
                </p>
              ) : agendaError && !agendaDraft ? (
                <p className="settings-feedback settings-feedback--error" role="alert">
                  {agendaError}
                </p>
              ) : agendaDraft && agendaTab === 'general' ? (
                <div
                  className="settings-agenda-panel"
                  role="tabpanel"
                  id="agenda-panel-general"
                  aria-labelledby="agenda-tab-general"
                >
                  <section className="settings-agenda-section">
                    <div className="settings-agenda-section__heading"><span className="settings-agenda-section__icon" aria-hidden="true">⌖</span><div><h3>Contacto y ubicación</h3><p>Datos de contacto de la agenda.</p></div></div>
                    <div className="settings-agenda-fields">
                      <label className="settings-agenda-field">País del teléfono<select disabled={!canEditAgenda || agendaSaving} value={agendaDraft.telefonoPaisCodigo ?? ''} onChange={(event) => setAgendaDraft({ ...agendaDraft, telefonoPaisCodigo: event.target.value })}><option value="">Sin país</option>{countries.map((country) => <option key={country.codigo} value={country.codigo}>{country.nombre} ({country.codigo} · {country.codigoLada})</option>)}</select></label>
                      <label className="settings-agenda-field">Teléfono de contacto<input type="tel" maxLength={20} disabled={!canEditAgenda || agendaSaving} value={agendaDraft.telefonoContacto ?? ''} onChange={(event) => setAgendaDraft({ ...agendaDraft, telefonoContacto: event.target.value })} /></label>
                      <label className="settings-agenda-field settings-agenda-field--full">Dirección<input maxLength={200} disabled={!canEditAgenda || agendaSaving} value={agendaDraft.direccionNegocio ?? ''} onChange={(event) => setAgendaDraft({ ...agendaDraft, direccionNegocio: event.target.value })} /></label>
                    </div>
                  </section>

                  <section className="settings-agenda-section">
                    <div className="settings-agenda-section__heading">
                      <span className="settings-agenda-section__icon" aria-hidden="true">
                        ▤
                      </span>
                      <div>
                        <h3>Datos básicos</h3>
                        <p>Identidad y preferencias principales de la agenda.</p>
                      </div>
                    </div>
                    <div className="settings-agenda-fields">
                      <label className="settings-agenda-field settings-agenda-field--full">
                        Nombre comercial
                        <input
                          disabled={!canEditAgenda || agendaSaving}
                          value={agendaDraft.nombreComercial ?? ''}
                          placeholder={agendaDraft.nombre}
                          onChange={(event) =>
                            setAgendaDraft({
                              ...agendaDraft,
                              nombreComercial: event.target.value || null,
                            })
                          }
                        />
                      </label>
                      <label className="settings-agenda-field settings-agenda-field--full">
                        Nombre predeterminado del evento
                        <input
                          disabled={!canEditAgenda || agendaSaving}
                          required
                          maxLength={150}
                          value={agendaDraft.nombreEventoDefault}
                          onChange={(event) =>
                            setAgendaDraft({
                              ...agendaDraft,
                              nombreEventoDefault: event.target.value,
                            })
                          }
                        />
                      </label>
                      <label className="settings-agenda-field">
                        Moneda
                        <select
                          disabled={!canEditAgenda || agendaSaving}
                          value={agendaDraft.monedaCodigo}
                          onChange={(event) =>
                            setAgendaDraft({ ...agendaDraft, monedaCodigo: event.target.value })
                          }
                        >
                          {filterMonedasByUse(currencies, 'agenda', agendaDraft.monedaCodigo).map((currency) => (
                            <option key={currency.codigo} value={currency.codigo}>
                              {currency.nombre} ({currency.codigo})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="settings-agenda-field">
                        Zona horaria
                        <select
                          disabled={!canEditAgenda || agendaSaving}
                          value={agendaDraft.zonaHoraria}
                          onChange={(event) =>
                            setAgendaDraft({ ...agendaDraft, zonaHoraria: event.target.value })
                          }
                        >
                          {Array.from(
                            new Set([...COMMON_TIME_ZONES, agendaDraft.zonaHoraria]),
                          ).map((zone) => (
                            <option key={zone} value={zone}>
                              {zone}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </section>

                  <section className="settings-agenda-section">
                    <div className="settings-agenda-section__heading">
                      <span className="settings-agenda-section__icon" aria-hidden="true">
                        ⚙
                      </span>
                      <div>
                        <h3>Reglas operativas</h3>
                        <p>Controla cómo se confirman y acomodan los eventos.</p>
                      </div>
                    </div>
                    <div className="settings-agenda-switches">
                      <label className="agenda-toggle">
                        <span className="agenda-toggle__copy">
                          <strong>Exigir anticipo para confirmar</strong>
                          <small>Solicita un anticipo antes de confirmar una reserva.</small>
                        </span>
                        <input
                          type="checkbox"
                          disabled={!canEditAgenda || agendaSaving}
                          checked={agendaDraft.exigirAnticipoParaConfirmar}
                          onChange={(event) =>
                            setAgendaDraft({
                              ...agendaDraft,
                              exigirAnticipoParaConfirmar: event.target.checked,
                            })
                          }
                        />
                        <span className="agenda-toggle__track" aria-hidden="true" />
                      </label>
                      <label className="agenda-toggle">
                        <span className="agenda-toggle__copy">
                          <strong>Permitir traslapes de eventos</strong>
                          <small>Permite reservar eventos en horarios coincidentes.</small>
                        </span>
                        <input
                          type="checkbox"
                          disabled={!canEditAgenda || agendaSaving}
                          checked={agendaDraft.permitirTraslapes}
                          onChange={(event) =>
                            setAgendaDraft({
                              ...agendaDraft,
                              permitirTraslapes: event.target.checked,
                            })
                          }
                        />
                        <span className="agenda-toggle__track" aria-hidden="true" />
                      </label>
                    </div>
                  </section>

                  <section className="settings-agenda-section settings-agenda-section--note">
                    <div className="settings-agenda-section__heading">
                      <span className="settings-agenda-section__icon" aria-hidden="true">
                        ⓘ
                      </span>
                      <div>
                        <h3>Nota fija del calendario</h3>
                        <p>Comparte un aviso visible en la agenda.</p>
                      </div>
                    </div>
                    <label className="agenda-toggle settings-agenda-note-toggle">
                      <span className="agenda-toggle__copy">
                        <strong>Mostrar nota fija en el calendario</strong>
                        <small>El aviso aparecerá sobre la vista de calendario.</small>
                      </span>
                      <input
                        type="checkbox"
                        disabled={!canEditAgenda || agendaSaving}
                        checked={agendaDraft.mostrarNotaGeneral}
                        onChange={(event) =>
                          setAgendaDraft({
                            ...agendaDraft,
                            mostrarNotaGeneral: event.target.checked,
                          })
                        }
                      />
                      <span className="agenda-toggle__track" aria-hidden="true" />
                    </label>
                    <div
                      className={
                        'settings-agenda-note-input' +
                        (agendaDraft.mostrarNotaGeneral ? '' : ' is-muted')
                      }
                    >
                      <textarea
                        maxLength={500}
                        rows={4}
                        disabled={
                          !canEditAgenda || agendaSaving || !agendaDraft.mostrarNotaGeneral
                        }
                        value={agendaDraft.notaGeneral ?? ''}
                        onChange={(event) =>
                          setAgendaDraft({
                            ...agendaDraft,
                            notaGeneral: event.target.value || null,
                          })
                        }
                        placeholder="Ej. Recuerda llegar 15 minutos antes de tu evento."
                        aria-label="Nota general del calendario"
                      />
                      <span>{(agendaDraft.notaGeneral ?? '').length}/500</span>
                    </div>
                  </section>
                </div>
              ) : agendaDraft ? (
                <div
                  className="settings-agenda-panel"
                  role="tabpanel"
                  id="agenda-panel-hours"
                  aria-labelledby="agenda-tab-hours"
                >
                  <div className="settings-agenda-hours-heading">
                    <div>
                      <h3>Horarios por defecto por día</h3>
                      <p>Define cuándo se pueden programar eventos.</p>
                    </div>
                    <button
                      type="button"
                      className="settings-copy-hours"
                      disabled={
                        !canEditAgenda ||
                        agendaSaving ||
                        !agendaDraft.horariosPorDia.some((day) => day.diaSemana === 1)
                      }
                      onClick={() => {
                        const monday = agendaDraft.horariosPorDia.find(
                          (day) => day.diaSemana === 1,
                        )
                        if (!monday) return
                        setAgendaDraft({
                          ...agendaDraft,
                          horariosPorDia: agendaDraft.horariosPorDia.map((day) =>
                            day.diaSemana === 1
                              ? day
                              : { ...day, horaInicio: monday.horaInicio, horaFin: monday.horaFin },
                          ),
                        })
                      }}
                    >
                      Copiar horario del lunes a todos
                    </button>
                  </div>
                  <div className="settings-hours-table" role="table" aria-label="Horarios por día">
                    <div className="settings-hours-table__header" role="row">
                      <span role="columnheader">Día</span>
                      <span role="columnheader">Hora inicio</span>
                      <span aria-hidden="true" />
                      <span role="columnheader">Hora fin</span>
                    </div>
                    {agendaDraft.horariosPorDia.map((schedule) => (
                      <div
                        className={'settings-hours-row' + (schedule.activo ? '' : ' is-inactive')}
                        role="row"
                        key={schedule.diaSemana}
                      >
                        <label className="agenda-toggle agenda-toggle--compact" role="cell">
                          <input
                            type="checkbox"
                            disabled={!canEditAgenda || agendaSaving}
                            checked={schedule.activo}
                            onChange={(event) =>
                              setAgendaDraft({
                                ...agendaDraft,
                                horariosPorDia: agendaDraft.horariosPorDia.map((item) =>
                                  item.diaSemana === schedule.diaSemana
                                    ? { ...item, activo: event.target.checked }
                                    : item,
                                ),
                              })
                            }
                          />
                          <span className="agenda-toggle__track" aria-hidden="true" />
                          <strong>{DAY_NAMES[schedule.diaSemana - 1]}</strong>
                          {!schedule.activo && (
                            <em className="settings-hours-row__closed">Cerrado</em>
                          )}
                        </label>
                        <span role="cell">
                          <input
                            className="settings-hours-row__time"
                            aria-label={`Hora de inicio del ${DAY_NAMES[schedule.diaSemana - 1]}`}
                            type="time"
                            step={60}
                            disabled={!canEditAgenda || agendaSaving || !schedule.activo}
                            value={schedule.horaInicio}
                            onChange={(event) =>
                              setAgendaDraft({
                                ...agendaDraft,
                                horariosPorDia: agendaDraft.horariosPorDia.map((item) =>
                                  item.diaSemana === schedule.diaSemana
                                    ? { ...item, horaInicio: event.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                        </span>
                        <span className="settings-hours-row__separator" aria-hidden="true">
                          —
                        </span>
                        <span role="cell">
                          <input
                            className="settings-hours-row__time"
                            aria-label={`Hora de fin del ${DAY_NAMES[schedule.diaSemana - 1]}`}
                            type="time"
                            step={60}
                            disabled={!canEditAgenda || agendaSaving || !schedule.activo}
                            value={schedule.horaFin}
                            onChange={(event) =>
                              setAgendaDraft({
                                ...agendaDraft,
                                horariosPorDia: agendaDraft.horariosPorDia.map((item) =>
                                  item.diaSemana === schedule.diaSemana
                                    ? { ...item, horaFin: event.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <footer className="settings-agenda-dialog__footer">
              <div className="settings-agenda-dialog__feedback" aria-live="polite">
                {agendaError && (
                  <p className="settings-feedback settings-feedback--error" role="alert">
                    {agendaError}
                  </p>
                )}
                {agendaMessage && (
                  <p className="settings-feedback settings-feedback--success" role="status">
                    {agendaMessage}
                  </p>
                )}
                {!canEditAgenda && agendaDraft && (
                  <p className="settings-permission-note">
                    Tu rol no tiene el permiso <code>config.agenda.editar</code>; la configuración
                    es de solo lectura.
                  </p>
                )}
              </div>
              <div className="settings-agenda-dialog__actions">
                <button
                  type="button"
                  className="cancel-button"
                  disabled={agendaSaving}
                  onClick={() => closeAgenda()}
                >
                  Cancelar
                </button>
                {canEditAgenda && (
                  <button
                    type="button"
                    className="new-event-button"
                    disabled={agendaLoading || agendaSaving || !agendaDraft || agendaDraft.id !== editingAgendaId}
                    onClick={validateAndSaveAgenda}
                  >
                    {agendaSaving ? 'Guardando…' : 'Guardar cambios'}
                  </button>
                )}
              </div>
            </footer>
          </section>
        </div>
      )}
    </section>
  )
}
