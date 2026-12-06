import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { createCliente, getClientesOpciones, type ClienteDto, type ClienteOptionDto, type CrearClientePayload } from '../../features/clientes/clientesService'
import { getEventoErrorMessage, type EventoAgendaError } from '../../features/eventos/useEventosAgenda'

const emptyClient: CrearClientePayload = {
  nombreCompleto: '',
  telefonoPaisCodigo: 'MX',
  telefono: '',
  correo: '',
  direccion: '',
  notas: '',
  etiquetaIds: [],
}

const getClientInitials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase()
}

export interface EventClientSectionProps {
  searchIdentity: string
  selected: ClienteOptionDto | undefined
  canConsultClients: boolean
  canManageClients: boolean
  saving: boolean
  errorMessage?: string
  onSelectClient: (client: ClienteOptionDto | null) => void
  onClientCreated: (client: ClienteDto) => void
  onError: (error: EventoAgendaError | null) => void
}

export default function EventClientSection({
  searchIdentity,
  selected,
  canConsultClients,
  canManageClients,
  saving,
  errorMessage,
  onSelectClient,
  onClientCreated,
  onError,
}: EventClientSectionProps) {
  const [creatingClient, setCreatingClient] = useState(false)
  const creatingClientRef = useRef(false)
  const mountedRef = useRef(false)
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false } }, [])
  const [query, setQuery] = useState('')
  const [clients, setClients] = useState<ClienteOptionDto[]>([])
  const [searchLoading, setSearchLoading] = useState(true)
  const [searchError, setSearchError] = useState(false)
  const searchSequence = useRef(0)
  useEffect(() => {
    const sequenceRef = searchSequence
    const sequence = ++sequenceRef.current
    if (!canConsultClients) return
    const controller = new AbortController()
    queueMicrotask(() => {
      if (controller.signal.aborted || sequence !== sequenceRef.current) return
      setSearchLoading(true)
      setSearchError(false)
      setClients([])
    })
    const timer = setTimeout(() => {
      getClientesOpciones({ busqueda: query }, controller.signal)
        .then((items) => { if (sequence === sequenceRef.current) setClients(items) })
        .catch(() => { if (!controller.signal.aborted && sequence === sequenceRef.current) setSearchError(true) })
        .finally(() => { if (sequence === sequenceRef.current) setSearchLoading(false) })
    }, query ? 250 : 0)
    return () => { clearTimeout(timer); controller.abort(); sequenceRef.current++ }
  }, [query, canConsultClients, searchIdentity])
  const [clientSearchOpen, setClientSearchOpen] = useState(false)
  const [dropdownHeight, setDropdownHeight] = useState<number>()
  const [clientDropdownUp, setClientDropdownUp] = useState(false)
  const [activeClientIndex, setActiveClientIndex] = useState(0)
  const [newClientOpen, setNewClientOpen] = useState(false)
  const [newClient, setNewClient] = useState<CrearClientePayload>(emptyClient)
  const [newClientFocus, setNewClientFocus] = useState<'name' | 'phone'>('name')

  const clientComboboxRef = useRef<HTMLDivElement>(null)
  const clientSearchInputRef = useRef<HTMLInputElement>(null)
  const clientOptionsRef = useRef<HTMLDivElement>(null)
  const focusClientSearchRef = useRef(false)
  const newClientNameRef = useRef<HTMLInputElement>(null)
  const newClientPhoneRef = useRef<HTMLInputElement>(null)

  const normalizedQuery = query.trim()
  const candidates = clients
  const visibleCandidates = candidates.slice(0, 30)
  const safeActiveClientIndex = visibleCandidates.length
    ? Math.min(activeClientIndex, visibleCandidates.length - 1)
    : -1
  const exactClientMatch = clients.some(
    (c) =>
      c.nombreCompleto.trim().toLocaleLowerCase() === normalizedQuery.toLocaleLowerCase() ||
      c.telefono?.trim() === normalizedQuery,
  )
  const looksLikePhone =
    (normalizedQuery.match(/\d/g) ?? []).length >= 4 && /^[\d\s+()-]+$/.test(normalizedQuery)
  const canOfferClientCreation = Boolean(normalizedQuery) && !exactClientMatch && canManageClients && !searchLoading && !searchError

  useEffect(() => {
    if (!newClientOpen) return
    const target = newClientFocus === 'phone' ? newClientPhoneRef.current : newClientNameRef.current
    target?.focus()
  }, [newClientOpen, newClientFocus])

  useEffect(() => {
    if (selected || newClientOpen || !focusClientSearchRef.current) return
    focusClientSearchRef.current = false
    clientSearchInputRef.current?.focus()
  }, [selected, newClientOpen])

  useEffect(() => {
    if (!clientSearchOpen) return
    const updateDropdownPlacement = () => {
      const box = clientComboboxRef.current
      if (!box) return
      const rect = box.getBoundingClientRect()
      const container = box.closest('.composer-sections')
      const bounds = container ? container.getBoundingClientRect() : { top: 0, bottom: window.innerHeight }
      const viewport = window.visualViewport
      const top = viewport?.offsetTop ?? 0
      const bottom = top + (viewport?.height ?? window.innerHeight)
      const spaceBelow = Math.min(bounds.bottom, bottom) - rect.bottom
      const spaceAbove = rect.top - Math.max(bounds.top, top)
      const above = spaceBelow < 210 && spaceAbove > spaceBelow
      setClientDropdownUp(above)
      setDropdownHeight(Math.max(0, (above ? spaceAbove : spaceBelow) - 8))
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!clientComboboxRef.current?.contains(event.target as Node)) setClientSearchOpen(false)
    }
    updateDropdownPlacement()
    const scrollContainer = clientComboboxRef.current?.closest('.composer-sections')
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('resize', updateDropdownPlacement)
    window.visualViewport?.addEventListener('resize', updateDropdownPlacement)
    window.visualViewport?.addEventListener('scroll', updateDropdownPlacement)
    scrollContainer?.addEventListener('scroll', updateDropdownPlacement, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('resize', updateDropdownPlacement)
      window.visualViewport?.removeEventListener('resize', updateDropdownPlacement)
      window.visualViewport?.removeEventListener('scroll', updateDropdownPlacement)
      scrollContainer?.removeEventListener('scroll', updateDropdownPlacement)
    }
  }, [clientSearchOpen])

  useEffect(() => {
    if (!clientSearchOpen || safeActiveClientIndex < 0) return
    const option = clientOptionsRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${safeActiveClientIndex}"]`,
    )
    option?.scrollIntoView({ block: 'nearest' })
  }, [clientSearchOpen, safeActiveClientIndex])

  const openQuickClientForm = (source: string, fromSearch: boolean) => {
    const value = fromSearch ? source.trim() : ''
    const isPhone = Boolean(value) && (value.match(/\d/g) ?? []).length >= 4 && /^[\d\s+()-]+$/.test(value)
    onError(null)
    setNewClient({
      ...emptyClient,
      ...(value ? (isPhone ? { telefono: value } : { nombreCompleto: value }) : {}),
    })
    setNewClientFocus(fromSearch && value && !isPhone ? 'phone' : 'name')
    setNewClientOpen(true)
    setClientSearchOpen(false)
  }

  const saveClient = async () => {
    if (creatingClientRef.current) return
    creatingClientRef.current = true
    setCreatingClient(true)
    try {
      const created = await createCliente({
        ...newClient,
        nombreCompleto: newClient.nombreCompleto.trim(),
        telefono: newClient.telefono.trim(),
        correo: newClient.correo?.trim() || null,
        direccion: newClient.direccion?.trim() || null,
        notas: newClient.notas?.trim() || null,
      })
      if (!mountedRef.current) return
      onClientCreated(created)
      setQuery('')
      setClientSearchOpen(false)
      setActiveClientIndex(0)
      setNewClientOpen(false)
      setNewClient({ ...emptyClient })
      onError(null)
    } catch (e) {
      if (mountedRef.current) onError(getEventoErrorMessage(e))
    } finally {
      creatingClientRef.current = false
      if (mountedRef.current) setCreatingClient(false)
    }
  }

  const selectCandidate = (client: ClienteOptionDto) => {
    onSelectClient(client)
    setQuery('')
    setClientSearchOpen(false)
    setActiveClientIndex(0)
  }

  const removeSelectedClient = () => {
    focusClientSearchRef.current = false
    onSelectClient(null)
    setQuery('')
    setClientSearchOpen(false)
    setActiveClientIndex(0)
  }

  const changeSelectedClient = () => {
    focusClientSearchRef.current = true
    onSelectClient(null)
    setQuery('')
    setActiveClientIndex(0)
    setClientSearchOpen(true)
  }

  const clearClientQuery = () => {
    setQuery('')
    setActiveClientIndex(0)
    clientSearchInputRef.current?.focus()
  }

  const toggleClientDropdown = () => {
    if (clientSearchOpen) {
      setClientSearchOpen(false)
      return
    }
    setClientSearchOpen(true)
    clientSearchInputRef.current?.focus()
  }

  const handleClientComboboxBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setClientSearchOpen(false)
  }

  const handleClientKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setClientSearchOpen(true)
      if (visibleCandidates.length) {
        setActiveClientIndex((index) => Math.min(index + 1, visibleCandidates.length - 1))
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (visibleCandidates.length) setActiveClientIndex((index) => Math.max(0, index - 1))
    } else if (
      event.key === 'Enter' &&
      clientSearchOpen &&
      safeActiveClientIndex >= 0 &&
      visibleCandidates[safeActiveClientIndex]
    ) {
      event.preventDefault()
      selectCandidate(visibleCandidates[safeActiveClientIndex])
    } else if (event.key === 'Enter' && clientSearchOpen && !visibleCandidates.length && canOfferClientCreation) {
      event.preventDefault()
      openQuickClientForm(query, true)
    } else if (event.key === 'Escape' && clientSearchOpen) {
      event.preventDefault()
      event.stopPropagation()
      setClientSearchOpen(false)
    }
  }

  return (
    <section className="composer-section">
      <div className="composer-section__heading">
        <div>
          <h3>Cliente (opcional)</h3>
          <p>Elige quién reservó o deja el evento sin cliente.</p>
        </div>
        {!newClientOpen && canConsultClients && canManageClients && (
          <button
            type="button"
            className="new-client-trigger"
            onClick={() => openQuickClientForm(query, false)}
          >
            + Nuevo cliente
          </button>
        )}
      </div>

      {!canConsultClients && <p>{selected ? `Cliente actual: ${selected.nombreCompleto}. ` : 'Evento sin cliente. '}No tienes permiso para consultar el directorio de clientes.</p>}
      {canConsultClients && !newClientOpen &&
        (selected ? (
          <div className="selected-client">
            <div className="selected-client__identity">
              <span className="client-avatar client-avatar--selected" aria-hidden="true">
                {getClientInitials(selected.nombreCompleto)}
              </span>
              <div className="selected-client__meta">
                <strong>{selected.nombreCompleto}</strong>
                <span>{selected.telefono || 'Sin teléfono'}</span>
              </div>
            </div>
            <div className="selected-client__actions">
              <button type="button" className="selected-client__change" onClick={changeSelectedClient}>
                Cambiar
              </button>
              <button
                type="button"
                className="selected-client__remove"
                aria-label="Quitar cliente"
                title="Quitar cliente"
                onClick={removeSelectedClient}
              >
                <svg aria-hidden="true" viewBox="0 0 16 16">
                  <path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8" />
                </svg>
                <span>Quitar</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="client-combobox" ref={clientComboboxRef} onBlur={handleClientComboboxBlur}>
            <div className="composer-field">
              <label htmlFor="client-search-input">Buscar cliente</label>
              <div className={`client-search-field${clientSearchOpen ? ' is-open' : ''}`}>
                <svg className="client-search-field__icon" aria-hidden="true" viewBox="0 0 20 20">
                  <circle cx="9" cy="9" r="5.5" />
                  <path d="m13.2 13.2 3.3 3.3" />
                </svg>
                <input
                  id="client-search-input"
                  ref={clientSearchInputRef}
                  role="combobox"
                  inputMode="search"
                  enterKeyHint="search"
                  aria-expanded={clientSearchOpen}
                  aria-controls="client-options"
                  aria-autocomplete="list"
                  aria-activedescendant={
                    clientSearchOpen && safeActiveClientIndex >= 0
                      ? `client-option-${visibleCandidates[safeActiveClientIndex].id}`
                      : undefined
                  }
                  value={query}
                  onFocus={() => setClientSearchOpen(true)}
                  onClick={() => setClientSearchOpen(true)}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setClientSearchOpen(true)
                    setActiveClientIndex(0)
                  }}
                  onKeyDown={handleClientKeys}
                  placeholder="Nombre o teléfono"
                  autoComplete="off"
                />
                {query && (
                  <button
                    type="button"
                    className="client-search-field__clear"
                    aria-label="Limpiar búsqueda"
                    title="Limpiar búsqueda"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={clearClientQuery}
                  >
                    <svg aria-hidden="true" viewBox="0 0 16 16">
                      <path d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5" />
                    </svg>
                  </button>
                )}
                <button
                  type="button"
                  className="client-search-field__toggle"
                  aria-label={clientSearchOpen ? 'Cerrar lista de clientes' : 'Mostrar lista de clientes'}
                  aria-expanded={clientSearchOpen}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={toggleClientDropdown}
                >
                  <svg aria-hidden="true" viewBox="0 0 16 16">
                    <path d="M4.2 6.2 8 10l3.8-3.8" />
                  </svg>
                </button>
              </div>
            </div>
            {clientSearchOpen && (
              <div
                id="client-options"
                ref={clientOptionsRef}
                style={{ maxHeight: dropdownHeight }}
                className={`client-options${clientDropdownUp ? ' client-options--up' : ''}`}
                role="listbox"
                aria-label="Clientes"
              >
                <div className="client-options__header">
                  <span>
                    {searchLoading ? 'Buscando clientes…' : searchError ? 'No se pudo cargar la búsqueda.' : `Resultados mostrados (${visibleCandidates.length})`}
                  </span>
                  <button
                    type="button"
                    className="client-options__close"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setClientSearchOpen(false)}
                  >
                    Cerrar
                  </button>
                </div>
                <div className="client-options__list">
                  {visibleCandidates.map((c, index) => (
                    <button
                      id={`client-option-${c.id}`}
                      data-option-index={index}
                      type="button"
                      role="option"
                      aria-selected={safeActiveClientIndex === index}
                      className={`client-option${safeActiveClientIndex === index ? ' is-active' : ''}`}
                      key={c.id}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActiveClientIndex(index)}
                      onClick={() => selectCandidate(c)}
                    >
                      <span className="client-avatar" aria-hidden="true">
                        {getClientInitials(c.nombreCompleto)}
                      </span>
                      <span className="client-option__body">
                        <strong>{c.nombreCompleto}</strong>
                        <span>{c.telefono || 'Sin teléfono'}</span>
                      </span>
                    </button>
                  ))}
                  {!searchLoading && !searchError && !visibleCandidates.length && !normalizedQuery && (
                    <p className="client-options__empty">
                      Aún no hay clientes registrados. Usa “+ Nuevo cliente” para crear uno.
                    </p>
                  )}
                  {!searchLoading && !searchError && !visibleCandidates.length && normalizedQuery && (
                    <p className="client-options__empty">
                      No se encontraron clientes para “{normalizedQuery}”.
                    </p>
                  )}
                </div>
                {canOfferClientCreation && (
                  <button
                    type="button"
                    className="client-options__create"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => openQuickClientForm(query, true)}
                  >
                    {looksLikePhone
                      ? `+ Crear cliente con teléfono “${normalizedQuery}”`
                      : `+ Crear cliente “${normalizedQuery}”`}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

      {newClientOpen && canManageClients && (
        <div className="new-client-form">
          <label className="composer-field">
            Nombre completo
            <input
              ref={newClientNameRef}
              autoComplete="off"
              enterKeyHint="next"
              required
              minLength={2}
              maxLength={150}
              value={newClient.nombreCompleto}
              onChange={(e) => setNewClient((c) => ({ ...c, nombreCompleto: e.target.value }))}
            />
          </label>
          <label className="composer-field">
            Teléfono
            <input
              ref={newClientPhoneRef}
              type="tel"
              autoComplete="off"
              enterKeyHint="next"
              required
              minLength={4}
              maxLength={30}
              value={newClient.telefono}
              onChange={(e) => setNewClient((c) => ({ ...c, telefono: e.target.value }))}
            />
          </label>
          <details className="new-client-optional">
            <summary>Datos opcionales</summary>
            <label className="composer-field">
              Correo
              <input
                type="email"
                autoComplete="off"
                enterKeyHint="next"
                maxLength={180}
                value={newClient.correo ?? ''}
                onChange={(e) => setNewClient((c) => ({ ...c, correo: e.target.value }))}
              />
            </label>
            <label className="composer-field">
              Dirección
              <input
                maxLength={250}
                autoComplete="off"
                enterKeyHint="next"
                value={newClient.direccion ?? ''}
                onChange={(e) => setNewClient((c) => ({ ...c, direccion: e.target.value }))}
              />
            </label>
            <label className="composer-field new-client-form__wide">
              Notas
              <textarea
                rows={2}
                autoComplete="off"
                maxLength={500}
                value={newClient.notas ?? ''}
                onChange={(e) => setNewClient((c) => ({ ...c, notas: e.target.value }))}
              />
            </label>
          </details>
          {errorMessage && (
            <p className="new-client-error" role="alert">
              {errorMessage}
            </p>
          )}
          <div className="new-client-actions">
            <button
              type="button"
              className="cancel-button"
              disabled={creatingClient}
              onClick={() => {
                setNewClientOpen(false)
                setNewClient({ ...emptyClient })
                onError(null)
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="new-client-save"
              disabled={
                saving || creatingClient ||
                newClient.nombreCompleto.trim().length < 2 ||
                newClient.telefono.trim().length < 4
              }
              onClick={() => void saveClient()}
            >
              Guardar cliente
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
