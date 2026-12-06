import { useOverlayDialog } from '../../hooks/useOverlayDialog'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../context/AuthContext'
import { getPaises, type PaisCatalogo } from '../../features/catalogos/catalogosService'
import {
  createCliente,
  createEtiquetaCliente,
  deleteCliente,
  deleteEtiquetaCliente,
  getClientes,
  getClienteById,
  getEtiquetasCliente,
  getEventosCliente,
  updateCliente,
  updateEtiquetaCliente,
  type ClienteDto,
  type ClienteEventoResumenDto,
  type ClienteEventosPaginadosDto,
  type ClientesEstadisticasDto,
  type CrearClientePayload,
  type EtiquetaClienteDto,
  type EtiquetaResumenDto,
} from '../../features/clientes/clientesService'
import { Badge, ModuleHeader, StatCard } from './ModuleUi'
import { useWorkspace } from '../../context/WorkspaceContext'
import { formatCurrencyAmount } from '../../features/eventos/currencyUtils'

type Tab = 'clientes' | 'etiquetas'
type Status = 'Todos' | 'Activos' | 'Inactivos'
type ClientDraft = {
  nombreCompleto: string
  telefonoPaisCodigo: string
  telefono: string
  correo: string
  direccion: string
  notas: string
  activo: boolean
  etiquetaIds: number[]
}
type TagDraft = {
  nombre: string
  descripcion: string
  tono: EtiquetaResumenDto['tono']
  activo: boolean
}

const PAGE_SIZE = 20
const blankClient: ClientDraft = {
  nombreCompleto: '',
  telefonoPaisCodigo: 'MX',
  telefono: '',
  correo: '',
  direccion: '',
  notas: '',
  activo: true,
  etiquetaIds: [],
}
const blankTag: TagDraft = { nombre: '', descripcion: '', tono: 'neutral', activo: true }
const tones: EtiquetaResumenDto['tono'][] = ['accent', 'success', 'warning', 'danger', 'info', 'neutral']
const toneNames: Record<EtiquetaResumenDto['tono'], string> = { accent: 'Naranja', success: 'Verde', warning: 'Ámbar', danger: 'Rojo', info: 'Azul', neutral: 'Gris' }
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Ocurrió un error inesperado.'
const lada = (value?: string) => {
  const digits = (value ?? '').replace(/\D/g, '')
  return digits ? `+${digits}` : ''
}
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase('es-MX') ?? '')
    .join('') || 'CL'
const formatDate = (value: string, format: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD') => {
  const date = new Date(value)
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return format === 'MM/DD/YYYY' ? `${month}/${day}/${year}` : format === 'YYYY-MM-DD' ? `${year}-${month}-${day}` : `${day}/${month}/${year}`
}
const formatDateTime = (value: string, format: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD') =>
  `${formatDate(value, format)} · ${new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' }).format(new Date(value))}`
const money = (value: number, currency: string) => formatCurrencyAmount(value, currency || 'MXN')

export default function ClientsModule() {
  const { hasPermission } = useAuth()
  const { globalConfig } = useWorkspace()
  const dateFormat = globalConfig?.formatoFecha ?? 'DD/MM/YYYY'
  const canManage = hasPermission('clientes.gestionar')
  const [tab, setTab] = useState<Tab>('clientes')
  const [clients, setClients] = useState<ClienteDto[]>([])
  const [statistics, setStatistics] = useState<ClientesEstadisticasDto>({
    totalClientes: 0,
    activos: 0,
    inactivos: 0,
  })
  const [tags, setTags] = useState<EtiquetaClienteDto[]>([])
  const [countries, setCountries] = useState<PaisCatalogo[]>([])
  const [page, setPage] = useState(1)
  const [totalItems, setTotalItems] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [hasPrevious, setHasPrevious] = useState(false)
  const [hasNext, setHasNext] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [status, setStatus] = useState<Status>('Todos')
  const [tagFilter, setTagFilter] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [clientDialogOpen, setClientDialogOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<ClienteDto | null>(null)
  const [clientDraft, setClientDraft] = useState<ClientDraft>(blankClient)
  const [tagDialogOpen, setTagDialogOpen] = useState(false)
  const [editingTag, setEditingTag] = useState<EtiquetaClienteDto | null>(null)
  const [tagDraft, setTagDraft] = useState<TagDraft>(blankTag)
  const [eventClient, setEventClient] = useState<ClienteDto | null>(null)
  const [eventPage, setEventPage] = useState(1)
  const [eventData, setEventData] = useState<ClienteEventosPaginadosDto | null>(null)
  const [eventLoading, setEventLoading] = useState(false)
  const [eventError, setEventError] = useState('')
  const [eventRefresh, setEventRefresh] = useState(0)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [pendingTagId, setPendingTagId] = useState<number | null>(null)
  const clientRequestRef = useRef<AbortController | null>(null)

  useEffect(() => () => clientRequestRef.current?.abort(), [])

  const pageStart = totalItems ? (page - 1) * PAGE_SIZE + 1 : 0
  const pageEnd = Math.min(page * PAGE_SIZE, totalItems)
  const availableTags = useMemo(() => tags.filter((tag) => tag.activo), [tags])

  useEffect(() => {
    let alive = true
    void Promise.all([getEtiquetasCliente(), getPaises()])
      .then(([loadedTags, loadedCountries]) => {
        if (!alive) return
        setTags(loadedTags)
        setCountries(loadedCountries)
      })
      .catch((reason: unknown) => {
        if (alive) setError(messageOf(reason))
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (tab !== 'clientes') return
    let alive = true
    const loadClients = async () => {
      setLoading(true)
      try {
        const result = await getClientes({
          pagina: page,
          tamanoPagina: PAGE_SIZE,
          busqueda: appliedSearch || undefined,
          activo: status === 'Todos' ? undefined : status === 'Activos',
          etiquetaId: tagFilter ? Number(tagFilter) : undefined,
        })
        if (!alive) return
        setClients(result.items)
        setStatistics(result.estadisticas)
        setTotalItems(result.totalItems)
        setTotalPages(result.totalPaginas)
        setHasPrevious(result.tieneAnterior)
        setHasNext(result.tieneSiguiente)
        setPage(result.pagina)
      } catch (reason: unknown) {
        if (alive) setError(messageOf(reason))
      } finally {
        if (alive) setLoading(false)
      }
    }
    void loadClients()
    return () => {
      alive = false
    }
  }, [tab, page, appliedSearch, status, tagFilter, refreshKey])

  useEffect(() => {
    if (!eventClient) return
    let alive = true
    const clientId = eventClient.id
    const loadClientEvents = async () => {
      setEventLoading(true)
      setEventError('')
      try {
        const result = await getEventosCliente(clientId, {
          pagina: eventPage,
          tamanoPagina: PAGE_SIZE,
        })
        if (alive) setEventData(result)
      } catch (reason: unknown) {
        if (alive) setEventError(messageOf(reason))
      } finally {
        if (alive) setEventLoading(false)
      }
    }
    void loadClientEvents()
    return () => {
      alive = false
    }
  }, [eventClient, eventPage, eventRefresh])


  function search(event: FormEvent) {
    event.preventDefault()
    setPage(1)
    setAppliedSearch(searchInput.trim())
    setRefreshKey((value) => value + 1)
    setError('')
  }

  function openClient(client?: ClienteDto) {
    clientRequestRef.current?.abort()
    setError('')
    setNotice('')
    setEditingClient(client ?? null)
    setClientDraft(
      client
        ? {
            nombreCompleto: client.nombreCompleto,
            telefonoPaisCodigo: client.telefonoPaisCodigo,
            telefono: client.telefono,
            correo: client.correo ?? '',
            direccion: client.direccion ?? '',
            notas: client.notas ?? '',
            activo: client.activo,
            etiquetaIds: client.etiquetas.map((tag) => tag.id),
          }
        : { ...blankClient },
    )
    setClientDialogOpen(true)
    if (client) {
      const controller = new AbortController()
      clientRequestRef.current = controller
      void getClienteById(client.id, controller.signal).then((fresh) => {
        if (controller.signal.aborted) return
        setEditingClient((current) => current?.id === fresh.id ? fresh : current)
        setClients((current) => current.map((item) => item.id === fresh.id ? fresh : item))
      }).catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(messageOf(reason))
      })
    }
  }

  function closeClient() {
    clientRequestRef.current?.abort()
    setClientDialogOpen(false)
    setEditingClient(null)
    setClientDraft(blankClient)
  }

  async function saveClient(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload: CrearClientePayload = {
      nombreCompleto: clientDraft.nombreCompleto.trim(),
      telefonoPaisCodigo: clientDraft.telefonoPaisCodigo,
      telefono: clientDraft.telefono.trim(),
      correo: clientDraft.correo.trim() || null,
      direccion: clientDraft.direccion.trim() || null,
      notas: clientDraft.notas.trim() || null,
      etiquetaIds: clientDraft.etiquetaIds,
    }
    try {
      if (editingClient) await updateCliente(editingClient.id, { ...payload, activo: clientDraft.activo })
      else await createCliente(payload)
      closeClient()
      setNotice(editingClient ? 'Cliente actualizado.' : 'Cliente creado.')
      setPage(1)
      setRefreshKey((value) => value + 1)
      setTags(await getEtiquetasCliente())
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }

  async function removeClient() {
    if (!editingClient || editingClient.tieneEventosAsociados) return
    setBusy(true)
    setError('')
    try {
      await deleteCliente(editingClient.id)
      const shouldMoveBack = clients.length === 1 && page > 1
      closeClient()
      setDeleteConfirm(false)
      setNotice('Cliente eliminado.')
      if (shouldMoveBack) setPage((value) => Math.max(1, value - 1))
      setRefreshKey((value) => value + 1)
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }

  function openTag(tag?: EtiquetaClienteDto) {
    setError('')
    setNotice('')
    setEditingTag(tag ?? null)
    setTagDraft(
      tag
        ? {
            nombre: tag.nombre,
            descripcion: tag.descripcion ?? '',
            tono: tag.tono,
            activo: tag.activo,
          }
        : { ...blankTag },
    )
    setTagDialogOpen(true)
  }

  async function saveTag(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const payload = {
      nombre: tagDraft.nombre.trim(),
      descripcion: tagDraft.descripcion.trim() || null,
      tono: tagDraft.tono,
    }
    try {
      if (editingTag) await updateEtiquetaCliente(editingTag.id, { ...payload, activo: tagDraft.activo })
      else await createEtiquetaCliente(payload)
      setTagDialogOpen(false)
      setEditingTag(null)
      setNotice(editingTag ? 'Etiqueta actualizada.' : 'Etiqueta creada.')
      setTags(await getEtiquetasCliente())
      setRefreshKey((value) => value + 1)
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }

  async function removeTag(tag: EtiquetaClienteDto) {
    setBusy(true)
    setError('')
    try {
      await deleteEtiquetaCliente(tag.id)
      setTags(await getEtiquetasCliente())
      if (tagFilter === String(tag.id)) {
        setTagFilter('')
        setPage(1)
      }
      setRefreshKey((value) => value + 1)
      setNotice('Etiqueta eliminada.')
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }

  function openEvents(client: ClienteDto) {
    setEventData(null)
    setEventPage(1)
    setEventClient(client)
  }

  function closeEvents() {
    setEventClient(null)
    setEventData(null)
    setEventPage(1)
  }

  const clientRef = useOverlayDialog(() => { if (!busy) closeClient() })
  const tagRef = useOverlayDialog(() => { if (!busy) setTagDialogOpen(false) })
  const eventsRef = useOverlayDialog(closeEvents)
  const countryOptions = countries.length
    ? countries
    : [{ codigo: 'MX', nombre: 'México', codigoLada: '52', monedaDefaultCodigo: 'MXN' }]

  return (
    <section className="module-page clients-module" aria-label="Clientes y etiquetas">
      {canManage ? (
        <ModuleHeader
          eyebrow="DIRECTORIO"
          title="Clientes"
          description="Administra clientes, etiquetas y su actividad."
          action={tab === 'clientes' ? 'Nuevo cliente' : 'Nueva etiqueta'}
          onAction={() => (tab === 'clientes' ? openClient() : openTag())}
        />
      ) : (
        <header className="module-page-header">
          <div>
            <span className="section-kicker">DIRECTORIO</span>
            <h1>Clientes</h1>
            <p>Administra clientes, etiquetas y su actividad.</p>
          </div>
        </header>
      )}

      <div className="users-tabs" role="tablist" aria-label="Secciones de clientes">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'clientes'}
          onClick={() => {
            setPendingTagId(null)
            setTab('clientes')
            setError('')
          }}
        >
          Clientes
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'etiquetas'}
          onClick={() => {
            setTab('etiquetas')
            setError('')
          }}
        >
          Etiquetas
        </button>
      </div>

      {error && (
        <div className="users-feedback users-feedback--error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="users-feedback" role="status">
          {notice}
        </div>
      )}

      {tab === 'clientes' && (
        <>
          <div className="module-stats">
            <StatCard icon="♙" label="Clientes" value={String(statistics.totalClientes)} />
            <StatCard icon="✓" label="Activos" value={String(statistics.activos)} tone="success" />
            <StatCard icon="◷" label="Inactivos" value={String(statistics.inactivos)} tone="neutral" />
          </div>

          <div className="users-toolbar clients-toolbar">
            <form className="users-search-form" onSubmit={search}>
              <label className="module-search users-search">
                <span aria-hidden="true">⌕</span>
                <input
                  type="search"
                  inputMode="search"
                  enterKeyHint="search"
                  placeholder="Buscar por nombre, teléfono, correo o dirección"
                  aria-label="Buscar clientes"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                />
              </label>
              <button className="users-search-button" type="submit" disabled={loading}>
                {loading ? 'Buscando…' : 'Buscar'}
              </button>
            </form>

            <div className="module-filter-row" aria-label="Filtrar estado">
              {(['Todos', 'Activos', 'Inactivos'] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  className={`module-filter-chip${status === value ? ' is-active' : ''}`}
                  aria-pressed={status === value}
                  onClick={() => {
                    setPage(1)
                    setStatus(value)
                  }}
                >
                  {value}
                </button>
              ))}
            </div>

            <label className="users-role-filter clients-tag-filter">
              Etiqueta
              <select
                value={tagFilter}
                onChange={(event) => {
                  setPage(1)
                  setTagFilter(event.target.value)
                }}
              >
                <option value="">Todas</option>
                {tags.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.nombre}
                    {tag.activo ? '' : ' (inactiva)'}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="module-table-card users-table-card">
            <div className="users-table-scroll">
              <table className="module-table users-table clients-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Teléfono</th>
                    <th>Dirección</th>
                    <th>Etiquetas</th>
                    <th>Alta</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.map((client) => {
                    const country = countries.find((item) => item.codigo === client.telefonoPaisCodigo)
                    const allTags = client.etiquetas.map((tag) => tag.nombre).join(', ')
                    return (
                      <tr key={client.id}>
                        <td>
                          <div className="user-identity">
                            <span className="user-avatar" aria-hidden="true">
                              {initials(client.nombreCompleto)}
                            </span>
                            <span className="user-identity__copy">
                              <strong className="user-identity__name" title={client.nombreCompleto}>
                                {client.nombreCompleto}
                              </strong>
                              <small title={client.correo ?? undefined}>
                                {client.correo || <span className="clients-muted">Sin correo</span>}
                              </small>
                              {client.direccion && <small title={client.direccion}>{client.direccion}</small>}
                            </span>
                          </div>
                        </td>
                        <td className="user-phone clients-phone">
                          {lada(country?.codigoLada)} {client.telefono}
                        </td>
                        <td>
                          <span className="clients-address" title={client.direccion || undefined}>
                            {client.direccion || '—'}
                          </span>
                        </td>
                        <td>
                          <div className="clients-tag-chips">
                            {client.etiquetas.length ? (
                              <>
                                {client.etiquetas.slice(0, 2).map((tag) => (
                                  <Badge key={tag.id} tone={tag.tono} title={tag.nombre}>
                                    {tag.nombre}
                                  </Badge>
                                ))}
                                {client.etiquetas.length > 2 && (
                                  <Badge tone="neutral" title={allTags}>
                                    +{client.etiquetas.length - 2}
                                  </Badge>
                                )}
                              </>
                            ) : (
                              <span className="clients-muted">Sin etiquetas</span>
                            )}
                          </div>
                        </td>
                        <td>{formatDate(client.fechaCreacion, dateFormat)}</td>
                        <td>
                          <Badge tone={client.activo ? 'success' : 'neutral'}>
                            {client.activo ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </td>
                        <td>
                          <div className="user-actions clients-actions">
                            <button type="button" onClick={() => openEvents(client)}>
                              Eventos
                              {client.totalEventos > 0 && (
                                <span className="clients-action-count">{client.totalEventos}</span>
                              )}
                            </button>
                            <button type="button" disabled={busy} onClick={() => openClient(client)}>
                              {canManage ? 'Editar' : 'Ver ficha'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {!loading && clients.length === 0 && (
              <div className="users-empty-state">
                <strong>No encontramos clientes</strong>
                <p>Prueba con otro término o filtro.</p>
              </div>
            )}
            {loading && (
              <div className="clients-loading" role="status">
                Cargando clientes…
              </div>
            )}

            <footer className="module-table-footer users-pagination">
              <span>
                {totalItems ? `Mostrando ${pageStart}–${pageEnd} de ${totalItems} clientes` : '0 clientes'}
              </span>
              <nav aria-label="Paginación de clientes">
                <button
                  type="button"
                  disabled={!hasPrevious || loading}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  Anterior
                </button>
                <span>{totalPages ? `Página ${page} de ${totalPages}` : 'Sin páginas'}</span>
                <button
                  type="button"
                  disabled={!hasNext || loading}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Siguiente
                </button>
              </nav>
            </footer>
          </div>
        </>
      )}

      {tab === 'etiquetas' && (
        <div className="tags-grid">
          {tags.map((tag) => (
            <article className={`tag-card tag-tone--${tag.tono}`} key={tag.id}>
              <header className="tag-card__header">
                <div className="tag-card__identity"><span className="tag-card__dot" aria-hidden="true" /><h2>{tag.nombre}</h2></div>
                <Badge tone={tag.activo ? 'success' : 'neutral'}>{tag.activo ? 'Activo' : 'Inactivo'}</Badge>
              </header>
              <p className="tag-card__description">{tag.descripcion || 'Sin descripción'}</p>
              <footer className="tag-card__footer">
                <span><strong>{tag.totalClientes}</strong> {tag.totalClientes === 1 ? 'cliente' : 'clientes'}</span>
                {canManage && (
                  <div className="tag-card__actions">
                    <button type="button" onClick={() => openTag(tag)}>Editar</button>
                    <button type="button" disabled={busy} aria-expanded={pendingTagId === tag.id}
                      onClick={() => setPendingTagId(pendingTagId === tag.id ? null : tag.id)}>
                      {pendingTagId === tag.id ? 'Conservar' : 'Eliminar'}
                    </button>
                  </div>
                )}
              </footer>
              {canManage && pendingTagId === tag.id && (
                <div className="clients-delete-area">
                  <span role="status" id={`delete-tag-${tag.id}`}>¿Eliminar “{tag.nombre}”? Se desvinculará de {tag.totalClientes} {tag.totalClientes === 1 ? 'cliente' : 'clientes'}.</span>
                  <button type="button" className="clients-delete-button" disabled={busy} aria-describedby={`delete-tag-${tag.id}`}
                    onClick={() => { setPendingTagId(null); void removeTag(tag) }}>Sí, eliminar</button>
                </div>
              )}
            </article>
          ))}
          {tags.length === 0 && <div className="tags-empty"><strong>Aún no hay etiquetas</strong><p>Crea etiquetas para organizar tu cartera de clientes.</p></div>}
        </div>
      )}

      {clientDialogOpen && (
        <div
          data-overlay-backdrop className="agenda-modal-backdrop users-modal-backdrop clients-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeClient()
          }}
        >
          <form ref={clientRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="client-dialog-title"
            className={`event-dialog users-dialog user-dialog clients-dialog ${editingClient ? 'clients-dialog--edit' : 'clients-dialog--new'}`}
            onSubmit={(event) => void saveClient(event)}
          >
            <header className="users-dialog__header">
              <div>
                <span className="section-kicker">DIRECTORIO DE CLIENTES</span>
                <h2 id="client-dialog-title">
                  {editingClient
                    ? canManage
                      ? 'Editar cliente'
                      : 'Ficha del cliente'
                    : 'Nuevo cliente'}
                </h2>
                <p>
                  {editingClient
                    ? 'Consulta su actividad y actualiza sus datos.'
                    : 'Agrega los datos de contacto del cliente.'}
                </p>
              </div>
              <button type="button" className="users-close" aria-label="Cerrar" onClick={closeClient}>
                ×
              </button>
            </header>

            <div className="users-dialog__body clients-edit-body">
              {editingClient && (
                <div className="clients-summary-grid">
                  <article>
                    <span>Alta</span>
                    <strong>{formatDate(editingClient.fechaCreacion, dateFormat)}</strong>
                  </article>
                  <article>
                    <span>Eventos totales</span>
                    <strong>{editingClient.totalEventos}</strong>
                  </article>
                  <article>
                    <span>Último evento</span>
                    <strong>
                      {editingClient.ultimoEventoFecha
                        ? formatDate(editingClient.ultimoEventoFecha, dateFormat)
                        : 'Sin eventos'}
                    </strong>
                  </article>
                  <article className={editingClient.saldosPendientes.length > 0 ? 'has-balance' : ''}>
                    <span>Saldo pendiente</span>
                    <strong className="clients-balance-values">{editingClient.saldosPendientes.length
                      ? editingClient.saldosPendientes.map((balance) => <span key={balance.monedaCodigo}>{money(balance.monto, balance.monedaCodigo)}</span>)
                      : <span>{money(0, globalConfig?.monedaPredeterminadaCodigo ?? 'MXN')}</span>}</strong>
                  </article>
                </div>
              )}

              <section className="clients-edit-section">
                <h3>Datos de contacto</h3>
                <div className="user-form-grid clients-form-grid">
                  <label>
                    Nombre completo
                    <input data-desktop-autofocus
                      required
                      minLength={2}
                      maxLength={150}
                      autoComplete="name"
                      value={clientDraft.nombreCompleto}
                      readOnly={!canManage}
                      onChange={(event) =>
                        setClientDraft({ ...clientDraft, nombreCompleto: event.target.value })
                      }
                    />
                  </label>
                  <label className="clients-email-field">
                    Correo electrónico
                    <input
                      type="email"
                      maxLength={180}
                      autoComplete="email"
                      value={clientDraft.correo}
                      readOnly={!canManage}
                      onChange={(event) =>
                        setClientDraft({ ...clientDraft, correo: event.target.value })
                      }
                      placeholder="nombre@correo.com"
                    />
                  </label>
                  <label>
                    País / lada
                    <select
                      disabled={!canManage}
                      value={clientDraft.telefonoPaisCodigo}
                      onChange={(event) =>
                        setClientDraft({ ...clientDraft, telefonoPaisCodigo: event.target.value })
                      }
                    >
                      {countryOptions.map((country) => (
                        <option key={country.codigo} value={country.codigo}>
                          {country.nombre} ({lada(country.codigoLada)})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Teléfono
                    <input
                      required
                      minLength={4}
                      maxLength={30}
                      type="tel"
                      autoComplete="tel"
                      readOnly={!canManage}
                      value={clientDraft.telefono}
                      onChange={(event) =>
                        setClientDraft({ ...clientDraft, telefono: event.target.value })
                      }
                    />
                  </label>
                  <label className="clients-field-wide">
                    Dirección
                    <input
                      maxLength={250}
                      autoComplete="street-address"
                      value={clientDraft.direccion}
                      readOnly={!canManage}
                      onChange={(event) =>
                        setClientDraft({ ...clientDraft, direccion: event.target.value })
                      }
                    />
                  </label>
                </div>
              </section>

              <section className="clients-edit-section clients-followup">
                <h3>Seguimiento interno</h3>
                <label className="clients-notes-field">
                  Notas
                  <textarea
                    maxLength={500}
                    rows={3}
                    readOnly={!canManage}
                    value={clientDraft.notas}
                    onChange={(event) =>
                      setClientDraft({ ...clientDraft, notas: event.target.value })
                    }
                  />
                </label>
                <div className="clients-assigned-tags">
                  <h3>Etiquetas asignadas</h3>
                  {availableTags.length ? (
                    <div className="clients-tag-options">
                      {availableTags.map((tag) => (
                        <label
                          className={`clients-tag-pill tag-tone--${tag.tono}${clientDraft.etiquetaIds.includes(tag.id) ? ' is-selected' : ''}`}
                          key={tag.id}
                        >
                          <input
                            type="checkbox"
                            disabled={!canManage}
                            checked={clientDraft.etiquetaIds.includes(tag.id)}
                            onChange={(event) =>
                              setClientDraft({
                                ...clientDraft,
                                etiquetaIds: event.target.checked
                                  ? [...clientDraft.etiquetaIds, tag.id]
                                  : clientDraft.etiquetaIds.filter((id) => id !== tag.id),
                              })
                            }
                          />
                          <span className="clients-tag-pill__check" aria-hidden="true">✓</span><span>{tag.nombre}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p className="clients-tags-empty">
                      Aún no hay etiquetas activas. Puedes crearlas en la pestaña Etiquetas.
                    </p>
                  )}
                </div>
              </section>

              {editingClient && (
                <>
                  <section className="clients-edit-section">
                    <h3>Actividad automática</h3>
                    <div className="clients-activity-grid">
                      <article className="clients-activity-card">
                        <strong>Agendas vinculadas</strong>
                        {editingClient.agendasVinculadas.length ? (
                          <div className="clients-agenda-chips">
                            {editingClient.agendasVinculadas.map((agenda) => (
                              <span key={agenda.id}>{agenda.nombre}</span>
                            ))}
                          </div>
                        ) : (
                          <p>Se vincularán automáticamente al registrar eventos en alguna agenda.</p>
                        )}
                      </article>
                      <article className="clients-activity-card clients-activity-card--events">
                        <strong>
                          Eventos asociados <span>{editingClient.totalEventos}</span>
                        </strong>
                        <button type="button" onClick={() => openEvents(editingClient)}>
                          <svg viewBox="0 0 20 20" aria-hidden="true">
                            <rect x="2.5" y="4" width="15" height="13" rx="2" />
                            <path d="M6 2.5v3M14 2.5v3M3 8h14M6 11h3m-3 3h3m2-3h3" />
                          </svg>
                          Ver tabla de eventos
                        </button>
                      </article>
                    </div>
                  </section>
                  <label className="users-status-control">
                    <span>
                      <strong>Cliente activo</strong>
                      <small>Disponible para seleccionarlo al crear nuevos eventos.</small>
                    </span>
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={clientDraft.activo}
                      onChange={(event) =>
                        setClientDraft({ ...clientDraft, activo: event.target.checked })
                      }
                    />
                  </label>
                </>
              )}
            </div>

            <footer
              className={`users-dialog__footer clients-dialog-footer${editingClient ? ' is-editing' : ''}`}
            >
              {editingClient && canManage && (
                <div className="clients-delete-area">
                  {deleteConfirm ? (
                    <>
                      <span>¿Eliminar este cliente?</span>
                      <button
                        className="clients-delete-button"
                        type="button"
                        disabled={busy || editingClient.tieneEventosAsociados}
                        onClick={() => void removeClient()}
                      >
                        Sí, eliminar
                      </button>
                      <button
                        className="users-button-secondary"
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleteConfirm(false)}
                      >
                        Conservar
                      </button>
                    </>
                  ) : (
                    <button
                      className="clients-delete-button"
                      type="button"
                      disabled={busy || editingClient.tieneEventosAsociados}
                      title={
                        editingClient.tieneEventosAsociados
                          ? 'No se puede eliminar porque tiene eventos asociados; puedes desactivarlo.'
                          : undefined
                      }
                      onClick={() => setDeleteConfirm(true)}
                    >
                      Eliminar cliente
                    </button>
                  )}
                </div>
              )}
              <div className="clients-dialog-submit">
                <button className="users-button-secondary" type="button" onClick={closeClient}>
                  Cancelar
                </button>
                {canManage && (
                  <button className="users-button-primary" type="submit" disabled={busy}>
                    {busy ? 'Guardando…' : editingClient ? 'Guardar cambios' : 'Crear cliente'}
                  </button>
                )}
              </div>
            </footer>
          </form>
        </div>
      )}

      {tagDialogOpen && (
        <div
          data-overlay-backdrop className="agenda-modal-backdrop users-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setTagDialogOpen(false)
          }}
        >
          <form ref={tagRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="tag-dialog-title" className="event-dialog users-dialog tag-dialog tags-dialog" onSubmit={(event) => void saveTag(event)}>
            <header className="users-dialog__header">
              <div>
                <span className="section-kicker">ORGANIZACIÓN</span>
                <h2 id="tag-dialog-title">{editingTag ? 'Editar etiqueta' : 'Nueva etiqueta'}</h2>
                <p>Define el nombre, descripción y color para identificar clientes.</p>
              </div>
              <button
                type="button"
                className="users-close"
                aria-label="Cerrar"
                onClick={() => setTagDialogOpen(false)}
              >
                ×
              </button>
            </header>

            <div className="users-dialog__body">
              <div className="clients-tag-form">
                <label>
                  Nombre
                  <input
                    required
                    maxLength={60}
                    value={tagDraft.nombre}
                    onChange={(event) => setTagDraft({ ...tagDraft, nombre: event.target.value })}
                  />
                </label>
                <label>
                  Descripción
                  <input
                    maxLength={200}
                    value={tagDraft.descripcion}
                    onChange={(event) => setTagDraft({ ...tagDraft, descripcion: event.target.value })}
                  />
                </label>
                <fieldset className="tags-tone-field"><legend>Color / tono</legend><div className="tags-tone-options">
                  {tones.map((tone) => <label className={`tags-tone-option tag-tone--${tone}`} key={tone}>
                    <input type="radio" name="tag-tone" value={tone} checked={tagDraft.tono === tone} onChange={() => setTagDraft({ ...tagDraft, tono: tone })} />
                    <span className="tags-tone-swatch" aria-hidden="true" /><span>{toneNames[tone]}</span>
                  </label>)}
                </div></fieldset>
                <div className="clients-tone-preview">
                  <span>Vista previa</span>
                  <Badge tone={tagDraft.tono}>{tagDraft.nombre.trim() || 'Etiqueta'}</Badge>
                </div>
                {editingTag && (
                  <label className="tags-status-control">
                    <span>
                      <strong>Etiqueta activa</strong>
                      <small>Las etiquetas inactivas no se pueden asignar.</small>
                    </span>
                    <input
                      type="checkbox"
                      checked={tagDraft.activo}
                      onChange={(event) => setTagDraft({ ...tagDraft, activo: event.target.checked })}
                    />
                  </label>
                )}
              </div>
            </div>

            <footer className="users-dialog__footer">
              <button
                className="users-button-secondary"
                type="button"
                onClick={() => setTagDialogOpen(false)}
              >
                Cancelar
              </button>
              <button className="users-button-primary" type="submit" disabled={busy}>
                {busy ? 'Guardando…' : editingTag ? 'Guardar cambios' : 'Crear etiqueta'}
              </button>
            </footer>
          </form>
        </div>
      )}

      {eventClient && (
        <div
          data-overlay-backdrop className="agenda-modal-backdrop users-modal-backdrop clients-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeEvents()
          }}
        >
          <section
            className="event-dialog users-dialog clients-dialog clients-dialog--events"
            ref={eventsRef} tabIndex={-1} role="dialog"
            aria-modal="true"
            aria-labelledby="client-events-title"
          >
            <header className="users-dialog__header">
              <div>
                <span className="section-kicker">ACTIVIDAD DEL CLIENTE</span>
                <h2 id="client-events-title">Eventos asociados</h2>
                <p>
                  {eventData?.clienteNombre ?? eventClient.nombreCompleto} ·{' '}
                  {eventData?.totalItems ?? eventClient.totalEventos} eventos encontrados
                </p>
              </div>
              <div className="clients-events-header-actions">
                <button
                  type="button"
                  className="clients-refresh-button"
                  disabled={eventLoading}
                  onClick={() => setEventRefresh((value) => value + 1)}
                >
                  Actualizar
                </button>
                <button type="button" className="users-close" aria-label="Cerrar" onClick={closeEvents}>
                  ×
                </button>
              </div>
            </header>

            <div className="users-dialog__body clients-events-body">
              {eventError && (
                <div className="users-feedback users-feedback--error" role="alert">
                  {eventError}
                </div>
              )}
              {eventLoading ? (
                <div className="clients-loading" role="status">
                  Cargando eventos…
                </div>
              ) : eventData?.items.length ? (
                <div className="module-table-card users-table-card">
                  <div className="users-table-scroll">
                    <table className="module-table users-table clients-events-table">
                      <thead>
                        <tr>
                          <th>Fecha y horario</th>
                          <th>Agenda</th>
                          <th>Evento</th>
                          <th>Estado</th>
                          <th>Total</th>
                          <th>Saldo pendiente</th>
                        </tr>
                      </thead>
                      <tbody>
                        {eventData.items.map((item: ClienteEventoResumenDto) => (
                          <tr key={item.id}>
                            <td>
                              {formatDateTime(item.fechaInicio, dateFormat)}
                              <small>{formatDateTime(item.fechaFin, dateFormat)}</small>
                            </td>
                            <td>{item.agendaNombre}</td>
                            <td>{item.titulo}</td>
                            <td>
                              <Badge tone={item.estado === 'Confirmado' ? 'success' : item.estado === 'Pendiente' ? 'warning' : item.estado === 'Cancelado' ? 'danger' : 'neutral'}>{item.estado}</Badge>
                            </td>
                            <td>{money(item.montoTotal, item.monedaCodigo)}</td>
                            <td>{money(item.saldoPendiente, item.monedaCodigo)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="clients-events-empty">
                  <span aria-hidden="true">◷</span>
                  <strong>Sin eventos asociados</strong>
                  <p>La actividad registrada para este cliente aparecerá aquí.</p>
                </div>
              )}
            </div>

            <footer className="users-dialog__footer clients-events-footer">
              <div className="clients-events-range">
                {eventData?.totalItems
                  ? `Mostrando ${(eventData.pagina - 1) * eventData.tamanoPagina + 1}–${Math.min(eventData.pagina * eventData.tamanoPagina, eventData.totalItems)} de ${eventData.totalItems} eventos`
                  : '0 eventos'}
              </div>
              <nav aria-label="Paginación de eventos">
                <button
                  type="button"
                  className="users-button-secondary"
                  disabled={!eventData?.tieneAnterior || eventLoading}
                  onClick={() => setEventPage((value) => Math.max(1, value - 1))}
                >
                  Anterior
                </button>
                <span>
                  {eventData?.totalPaginas
                    ? `Página ${eventData.pagina} de ${eventData.totalPaginas}`
                    : 'Sin páginas'}
                </span>
                <button
                  type="button"
                  className="users-button-secondary"
                  disabled={!eventData?.tieneSiguiente || eventLoading}
                  onClick={() => setEventPage((value) => value + 1)}
                >
                  Siguiente
                </button>
              </nav>
              <button type="button" className="users-button-primary" onClick={closeEvents}>
                Cerrar
              </button>
            </footer>
          </section>
        </div>
      )}
    </section>
  )
}
