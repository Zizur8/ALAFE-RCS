import { useOverlayDialog } from '../../hooks/useOverlayDialog'
import { ConfirmationDialog } from '../agenda/EventActionDialog'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../context/AuthContext'
import { getPaises, type PaisCatalogo } from '../../features/catalogos/catalogosService'
import {
  createRol,
  deleteRol,
  getPermisos,
  getRoles,
  updateRol,
  type PermisoDto,
  type RolDto,
} from '../../features/roles/rolesService'
import {
  cambiarPasswordUsuario,
  createUsuario,
  getAgendasAsignables,
  getRolesAsignables,
  getUsuarios,
  updateUsuario,
  type AgendaAsignable,
  type RolAsignableDto,
  type UsuarioDto,
} from '../../features/usuarios/usuariosService'
import { Badge, StatCard } from './ModuleUi'
import { groupPermissions, moduleLabel, permissionLabel } from '../../features/usuarios/permissionLabels'

type Tab = 'usuarios' | 'roles'
type UserDraft = {
  nombreCompleto: string
  correo: string
  password: string
  telefonoPaisCodigo: string
  telefono: string
  rolId: number
  activo: boolean
  agendaIds: number[]
}

const blankUser: UserDraft = {
  nombreCompleto: '',
  correo: '',
  password: '',
  telefonoPaisCodigo: 'MX',
  telefono: '',
  rolId: 0,
  activo: true,
  agendaIds: [],
}
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Ocurrió un error inesperado.'
const lada = (value: string) => (!value ? '' : value.startsWith('+') ? value : `+${value}`)
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toLocaleUpperCase('es-MX')

export default function UsersModule() {
  const { user: authUser, hasPermission, refreshUser } = useAuth()
  const canUsers = hasPermission('usuarios.administrar')
  const canRoles = hasPermission('permisos.administrar')
  const canManageAgendas = Boolean(authUser?.esPropietario || hasPermission('agendas.administrar'))
  const [selectedTab, setTab] = useState<Tab>(canUsers ? 'usuarios' : 'roles')
  const tab: Tab =
    canUsers && !canRoles ? 'usuarios' : canRoles && !canUsers ? 'roles' : selectedTab
  const [users, setUsers] = useState<UsuarioDto[]>([])
  const [roles, setRoles] = useState<RolDto[]>([])
  const [rolesAsignables, setRolesAsignables] = useState<RolAsignableDto[]>([])
  const [permissions, setPermissions] = useState<PermisoDto[]>([])
  const [userStats, setUserStats] = useState({ totalUsuarios: 0, activos: 0, inactivos: 0 })
  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [totalItems, setTotalItems] = useState(0)
  const [hasPrevious, setHasPrevious] = useState(false)
  const [hasNext, setHasNext] = useState(false)
  const [usersLoading, setUsersLoading] = useState(false)
  const [countries, setCountries] = useState<PaisCatalogo[]>([])
  const [agendas, setAgendas] = useState<AgendaAsignable[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [status, setStatus] = useState<'Todos' | 'Activos' | 'Inactivos'>('Todos')
  const [roleFilter, setRoleFilter] = useState('Todos')
  const [queryVersion, setQueryVersion] = useState(0)
  const [userDraft, setUserDraft] = useState<UserDraft>(blankUser)
  const [userDialogOpen, setUserDialogOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<UsuarioDto | null>(null)
  const [passwordUser, setPasswordUser] = useState<UsuarioDto | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showUserPassword, setShowUserPassword] = useState(false)
  const [roleDraft, setRoleDraft] = useState<{
    id?: number
    nombre: string
    descripcion: string
    activo: boolean
    permisoClaves: string[]
  }>({ nombre: '', descripcion: '', activo: true, permisoClaves: [] })
  const [pendingRole, setPendingRole] = useState<RolDto | null>(null)
  const [roleDialog, setRoleDialog] = useState(false)

  useEffect(() => {
    let alive = true
    const loadCatalogs = async () => {
      setError('')
      try {
        const tasks: Promise<void>[] = []
        if (canRoles) {
          tasks.push(
            getRoles().then((data) => {
              if (alive) setRoles(data)
            }),
          )
          tasks.push(
            getPermisos().then((data) => {
              if (alive) setPermissions(data)
            }),
          )
        }
        if (canUsers) {
          tasks.push(getRolesAsignables().then((data) => { if (alive) setRolesAsignables(data) }))
          tasks.push(
            getPaises().then((data) => {
              if (alive) setCountries(data)
            }),
          )
        }
        await Promise.all(tasks)
      } catch (reason: unknown) {
        if (alive) setError(messageOf(reason))
      }
    }
    void loadCatalogs()
    return () => {
      alive = false
    }
  }, [canUsers, canRoles])

  useEffect(() => {
    if (!canUsers || tab !== 'usuarios') return
    let alive = true
    const loadUsers = async () => {
      setUsersLoading(true)
      setError('')
      try {
        const result = await getUsuarios({
          pagina: currentPage,
          tamanoPagina: 20,
          busqueda: appliedSearch,
          activo: status === 'Todos' ? undefined : status === 'Activos',
          rolId: roleFilter === 'Todos' ? undefined : Number(roleFilter),
        })
        if (!alive) return
        setUsers(result.items)
        setUserStats(result.estadisticas)
        setTotalItems(result.totalItems)
        setTotalPages(result.totalPaginas)
        setHasPrevious(result.tieneAnterior)
        setHasNext(result.tieneSiguiente)
        if (currentPage !== result.pagina) setCurrentPage(result.pagina)
      } catch (reason: unknown) {
        if (alive) setError(messageOf(reason))
      } finally {
        if (alive) setUsersLoading(false)
      }
    }
    void loadUsers()
    return () => {
      alive = false
    }
  }, [canUsers, tab, currentPage, appliedSearch, status, roleFilter, queryVersion])

  const availableRoles = rolesAsignables
  const assignableAgendaIds = new Set(agendas.map((agenda) => agenda.id))
  const preservedAgendas = editingUser?.agendas.filter((agenda) => !assignableAgendaIds.has(agenda.id)) ?? []

  const groupedPermissions = useMemo(() => groupPermissions(permissions, roleDraft.permisoClaves), [permissions, roleDraft.permisoClaves])
  const readOnlyRole = Boolean(roles.find((role) => role.id === roleDraft.id)?.esSistema)

  const userOpener = useRef<HTMLButtonElement | null>(null)
  const userRequest = useRef(0)
  const selectedUserRequest = useRef<number | null | undefined>(undefined)
  useEffect(() => () => { userRequest.current++ }, [])

  async function openUser(button: HTMLButtonElement, item?: UsuarioDto) {
    userOpener.current = button
    const requestId = ++userRequest.current
    const selectedId = item?.id ?? null
    selectedUserRequest.current = selectedId
    setError('')
    setNotice('')
    try {
      const assignable = await getAgendasAsignables(
        canManageAgendas,
        authUser?.agendas ?? [],
      )
      if (userRequest.current !== requestId || selectedUserRequest.current !== selectedId) return
      setAgendas(assignable)
      setEditingUser(item ?? null)
      setUserDraft(
        item
          ? {
              nombreCompleto: item.nombreCompleto,
              correo: item.correo,
              password: '',
              telefonoPaisCodigo: item.telefonoPaisCodigo,
              telefono: item.telefono,
              rolId: item.rolId,
              activo: item.activo,
              agendaIds: item.agendas.map((agenda) => agenda.id),
            }
          : { ...blankUser, agendaIds: [] },
      )
      setShowUserPassword(false)
      setUserDialogOpen(true)
    } catch (reason) {
      if (userRequest.current === requestId && selectedUserRequest.current === selectedId && !(reason instanceof Error && reason.name === 'AbortError')) setError(messageOf(reason))
    }
  }

  async function saveUser(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (editingUser) {
        await updateUsuario(editingUser.id, {
          nombreCompleto: userDraft.nombreCompleto,
          telefonoPaisCodigo: userDraft.telefonoPaisCodigo,
          telefono: userDraft.telefono,
          rolId: userDraft.rolId,
          activo: userDraft.activo,
          agendaIds: userDraft.agendaIds,
        })
      } else {
        await createUsuario({
          nombreCompleto: userDraft.nombreCompleto,
          correo: userDraft.correo,
          password: userDraft.password,
          telefonoPaisCodigo: userDraft.telefonoPaisCodigo,
          telefono: userDraft.telefono,
          rolId: userDraft.rolId,
          agendaIds: userDraft.agendaIds,
        })
      }
      setNotice(editingUser ? 'Usuario actualizado.' : 'Usuario creado.')
      setEditingUser(null)
      setUserDialogOpen(false)
      setUserDraft(blankUser)
      if (!editingUser) setCurrentPage(1)
      setQueryVersion((version) => version + 1)
      if (editingUser) await refreshUser()
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }

  async function toggleUser(item: UsuarioDto) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await updateUsuario(item.id, {
        nombreCompleto: item.nombreCompleto,
        telefonoPaisCodigo: item.telefonoPaisCodigo,
        telefono: item.telefono,
        rolId: item.rolId,
        activo: !item.activo,
        agendaIds: item.agendas.map((agenda) => agenda.id),
      })
      setNotice(`${item.nombreCompleto} ${item.activo ? 'desactivado' : 'activado'}.`)
      setQueryVersion((version) => version + 1)
      if (item.esPropietario) await refreshUser()
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault()
    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden.')
      return
    }
    if (!passwordUser) return
    setBusy(true)
    setError('')
    try {
      await cambiarPasswordUsuario(passwordUser.id, newPassword)
      setPasswordUser(null)
      setNewPassword('')
      setConfirmPassword('')
      setNotice('La contraseña cambió y sus sesiones activas fueron cerradas.')
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }

  function openRole(role?: RolDto) {
    setError('')
    setRoleDraft(
      role
        ? {
            id: role.id,
            nombre: role.nombre,
            descripcion: role.descripcion ?? '',
            activo: role.activo,
            permisoClaves: [...role.permisos],
          }
        : { nombre: '', descripcion: '', activo: true, permisoClaves: [] },
    )
    setRoleDialog(true)
  }

  async function saveRole(event: FormEvent) {
    event.preventDefault()
    if (readOnlyRole) return
    setBusy(true)
    setError('')
    try {
      const base = {
        nombre: roleDraft.nombre,
        descripcion: roleDraft.descripcion || null,
        permisoClaves: roleDraft.permisoClaves,
      }
      if (roleDraft.id) await updateRol(roleDraft.id, { ...base, activo: roleDraft.activo })
      else await createRol(base)
      setRoles(await getRoles())
      if (canUsers) setRolesAsignables(await getRolesAsignables())
      await refreshUser()
      setRoleDialog(false)
      setNotice('Rol guardado.')
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }

  async function removeRole(role: RolDto) {
    if (role.esSistema || role.totalUsuarios > 0) return
    setBusy(true)
    setError('')
    try {
      await deleteRol(role.id)
      setRoles(await getRoles())
      if (canUsers) setRolesAsignables(await getRolesAsignables())
      setNotice('Rol eliminado.')
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }

  const togglePermission = (key: string) =>
    setRoleDraft((draft) => ({
      ...draft,
      permisoClaves: draft.permisoClaves.includes(key)
        ? draft.permisoClaves.filter((item) => item !== key)
        : [...draft.permisoClaves, key],
    }))

  const toggleModule = (items: PermisoDto[]) => {
    const keys = items.map((item) => item.clave)
    const selected = keys.every((key) => roleDraft.permisoClaves.includes(key))
    setRoleDraft((draft) => ({
      ...draft,
      permisoClaves: selected
        ? draft.permisoClaves.filter((key) => !keys.includes(key))
        : [...new Set([...draft.permisoClaves, ...keys])],
    }))
  }

  function searchUsers(event: FormEvent) {
    event.preventDefault()
    setAppliedSearch(searchInput.trim())
    setCurrentPage(1)
    setQueryVersion((version) => version + 1)
  }

  const closeUser = () => {
    userRequest.current++
    selectedUserRequest.current = undefined
    setEditingUser(null)
    setUserDialogOpen(false)
    setUserDraft(blankUser)
  }

  const userRef = useOverlayDialog(() => { if (!busy) closeUser() }, userOpener)
  const passwordRef = useOverlayDialog(() => { if (!busy) setPasswordUser(null) })
  const roleRef = useOverlayDialog(() => { if (!busy) setRoleDialog(false) })
  if (!canUsers && !canRoles) {
    return (
      <section className="module-page users-module">
        <div className="module-empty">Tu rol no tiene acceso a usuarios, roles ni permisos.</div>
      </section>
    )
  }

  return (
    <section className="module-page users-module" aria-label="Usuarios, roles y permisos">
      <header className="module-page-header">
        <div>
          <span className="section-kicker">ADMINISTRACIÓN</span>
          <h1>Usuarios y roles</h1>
          <p>Administra las cuentas y los permisos del equipo.</p>
        </div>
        {tab === 'usuarios' && canUsers && (
          <button className="module-primary-action" type="button" onClick={event => void openUser(event.currentTarget)}>
            ＋ Nuevo usuario
          </button>
        )}
        {tab === 'roles' && canRoles && (
          <button className="module-primary-action" type="button" onClick={() => openRole()}>
            ＋ Nuevo rol
          </button>
        )}
      </header>

      {canUsers && canRoles && (
        <div className="users-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'usuarios'}
            onClick={() => setTab('usuarios')}
          >
            Usuarios
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'roles'}
            onClick={() => setTab('roles')}
          >
            Roles y permisos
          </button>
        </div>
      )}

      {error && !userDialogOpen && (
        <div className="users-feedback users-feedback--error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="users-feedback" role="status">
          {notice}
        </div>
      )}
      {busy && (
        <p className="users-saving" role="status">
          Guardando…
        </p>
      )}

      {tab === 'usuarios' && canUsers && (
        <>
          <div className="module-stats">
            <StatCard icon="♙" label="Usuarios" value={String(userStats.totalUsuarios)} />
            <StatCard icon="✓" label="Activos" value={String(userStats.activos)} tone="success" />
            <StatCard icon="◷" label="Inactivos" value={String(userStats.inactivos)} tone="neutral" />
          </div>

          <div className="users-toolbar">
            <form className="users-search-form" onSubmit={searchUsers}>
              <label className="module-search users-search">
                <span aria-hidden="true">⌕</span>
                <input
                  type="search"
                  inputMode="search"
                  enterKeyHint="search"
                  aria-label="Buscar usuarios por nombre o correo"
                  placeholder="Buscar por nombre o correo"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                />
              </label>
              <button className="users-search-button" type="submit" disabled={usersLoading}>
                {usersLoading ? 'Buscando…' : 'Buscar'}
              </button>
            </form>

            <div className="module-filter-row">
              {(['Todos', 'Activos', 'Inactivos'] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  className={`module-filter-chip${status === value ? ' is-active' : ''}`}
                  onClick={() => {
                    setCurrentPage(1)
                    setStatus(value)
                  }}
                >
                  {value}
                </button>
              ))}
            </div>

            <label className="users-role-filter">
              Rol
              <select
                value={roleFilter}
                onChange={(event) => {
                  setCurrentPage(1)
                  setRoleFilter(event.target.value)
                }}
              >
                <option value="Todos">Todos</option>
                {(canRoles
                  ? roles.map((role) => ({ id: role.id, nombre: role.nombre }))
                  : [
                      ...new Map(
                        users.map((item) => [item.rolId, { id: item.rolId, nombre: item.rolNombre }]),
                      ).values(),
                    ]
                ).map((role) => (
                  <option key={role.id} value={String(role.id)}>
                    {role.nombre}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="module-table-card users-table-card">
            <div className="users-table-scroll">
              <table className="module-table users-table">
                <thead>
                  <tr>
                    <th>Usuario</th>
                    <th>Teléfono</th>
                    <th>Rol</th>
                    <th>Agendas</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((item) => {
                    const country = countries.find(
                      (candidate) => candidate.codigo === item.telefonoPaisCodigo,
                    )
                    const allAgendas = item.agendas.map((agenda) => agenda.nombre).join(', ')
                    const visible = item.agendas.slice(0, 2)
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="user-identity">
                            <span className="user-avatar" aria-hidden="true">
                              {initials(item.nombreCompleto)}
                            </span>
                            <span className="user-identity__copy">
                              <span className="user-identity__name">
                                <strong title={item.nombreCompleto}>{item.nombreCompleto}</strong>
                                {item.esPropietario && <Badge tone="accent">Titular</Badge>}
                              </span>
                              <small title={item.correo}>{item.correo}</small>
                            </span>
                          </div>
                        </td>
                        <td className="user-phone">
                          {lada(country?.codigoLada ?? '')} {item.telefono}
                        </td>
                        <td>
                          <Badge title={item.rolNombre}>{item.rolNombre}</Badge>
                        </td>
                        <td>
                          <div className="user-agenda-chips">
                            {item.esPropietario && item.agendas.length === 0 ? (
                              <Badge tone="success">Todas las agendas</Badge>
                            ) : item.agendas.length ? (
                              <>
                                {visible.map((agenda) => (
                                  <Badge key={agenda.id} tone="info">
                                    <span title={agenda.nombre}>{agenda.nombre}</span>
                                  </Badge>
                                ))}
                                {item.agendas.length > 2 && (
                                  <Badge tone="neutral">
                                    <span title={allAgendas}>+{item.agendas.length - 2}</span>
                                  </Badge>
                                )}
                              </>
                            ) : (
                              <Badge tone="neutral">Sin agendas</Badge>
                            )}
                          </div>
                        </td>
                        <td>
                          <Badge tone={item.activo ? 'success' : 'neutral'}>
                            {item.activo ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </td>
                        <td>
                          <div className="user-actions">
                            <button type="button" onClick={event => void openUser(event.currentTarget, item)}>
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPasswordUser(item)
                                setError('')
                              }}
                            >
                              Clave
                            </button>
                            {!item.esPropietario && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void toggleUser(item)}
                              >
                                {item.activo ? 'Desactivar' : 'Activar'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <footer className="module-table-footer users-pagination">
              <span>
                {totalItems === 0
                  ? 'Mostrando 0 de 0 usuarios'
                  : `Mostrando ${(currentPage - 1) * 20 + 1}–${Math.min(currentPage * 20, totalItems)} de ${totalItems} usuarios`}
              </span>
              <nav aria-label="Paginación de usuarios">
                <button
                  type="button"
                  disabled={!hasPrevious || usersLoading}
                  onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                >
                  Anterior
                </button>
                <span>
                  Página {currentPage} de {totalPages}
                </span>
                <button
                  type="button"
                  disabled={!hasNext || usersLoading}
                  onClick={() => setCurrentPage((page) => page + 1)}
                >
                  Siguiente
                </button>
              </nav>
            </footer>
          </div>

          {userDialogOpen && (
            <div
              data-overlay-backdrop className="agenda-modal-backdrop users-modal-backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) closeUser()
              }}
            >
              <form ref={userRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="user-dialog-title"
                className="event-dialog users-dialog users-form user-dialog"
                onSubmit={(event) => void saveUser(event)}
              >
                <header className="users-dialog__header">
                  <div>
                    <span className="section-kicker">CUENTA DEL EQUIPO</span>
                    <h2 id="user-dialog-title">{editingUser ? 'Editar usuario' : 'Nuevo usuario'}</h2>
                    <p>
                      {editingUser
                        ? 'Actualiza los datos y accesos de esta cuenta.'
                        : 'Crea una cuenta y define sus accesos al espacio.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="users-close"
                    aria-label="Cerrar"
                    onClick={closeUser}
                  >
                    ×
                  </button>
                </header>

                <div className="users-dialog__body">
                  {error && <div className="users-feedback users-feedback--error" role="alert">{error}</div>}
                  <div className="user-form-grid">
                    <label>
                      Nombre completo
                      <input
                        required
                        value={userDraft.nombreCompleto}
                        onChange={(event) =>
                          setUserDraft({ ...userDraft, nombreCompleto: event.target.value })
                        }
                      />
                    </label>
                    <label>
                      Correo electrónico
                      <input
                        required
                        type="email"
                        readOnly={Boolean(editingUser)}
                        className={editingUser ? 'is-readonly' : ''}
                        value={userDraft.correo}
                        onChange={(event) =>
                          setUserDraft({ ...userDraft, correo: event.target.value })
                        }
                      />
                    </label>
                    {!editingUser && (
                      <label className="user-password-field">
                        Contraseña
                        <div className="password-input">
                          <input
                            required
                            minLength={8}
                            type={showUserPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                            value={userDraft.password}
                            onChange={(event) =>
                              setUserDraft({ ...userDraft, password: event.target.value })
                            }
                          />
                          <button
                            type="button"
                            onClick={() => setShowUserPassword(!showUserPassword)}
                          >
                            {showUserPassword ? 'Ocultar' : 'Mostrar'}
                          </button>
                        </div>
                        <small>Usa al menos 8 caracteres.</small>
                      </label>
                    )}
                    <label>
                      País / lada
                      <select
                        value={userDraft.telefonoPaisCodigo}
                        onChange={(event) =>
                          setUserDraft({ ...userDraft, telefonoPaisCodigo: event.target.value })
                        }
                      >
                        {countries.map((country) => (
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
                        type="tel"
                        value={userDraft.telefono}
                        onChange={(event) =>
                          setUserDraft({ ...userDraft, telefono: event.target.value })
                        }
                      />
                    </label>
                    <label className="user-role-field">
                      Rol asignado
                      <select
                        required
                        value={userDraft.rolId || ''}
                        disabled={Boolean(editingUser?.esPropietario)}
                        onChange={(event) =>
                          setUserDraft({ ...userDraft, rolId: Number(event.target.value) })
                        }
                      >
                        <option value="">Selecciona un rol</option>
                        {editingUser && (editingUser.esPropietario || !availableRoles.some((role) => role.id === editingUser.rolId)) && (
                          <option value={editingUser.rolId} disabled>{editingUser.rolNombre} (actual)</option>
                        )}
                        {!editingUser?.esPropietario && availableRoles.map((role) => (
                          <option key={role.id} value={role.id}>
                            {role.nombre}
                          </option>
                        ))}
                      </select>
                      {!availableRoles.length && (
                        <small>No hay roles asignables disponibles.</small>
                      )}
                    </label>
                  </div>

                  <section className="user-agenda-section">
                    <div className="user-section-heading">
                      <div>
                        <h3>Agendas asignadas</h3>
                        <p>Elige las agendas a las que podrá acceder.</p>
                      </div>
                    </div>
                    {editingUser?.esPropietario && (
                      <p className="owner-note">
                        El titular tiene acceso a todas las agendas del espacio de trabajo.
                      </p>
                    )}
                    <div className="agenda-option-grid">
                      {agendas.map((agenda) => (
                        <label
                          className={`agenda-option${userDraft.agendaIds.includes(agenda.id) ? ' is-selected' : ''}`}
                          key={agenda.id}
                          title={agenda.nombre}
                        >
                          <input
                            type="checkbox"
                            checked={userDraft.agendaIds.includes(agenda.id)}
                            onChange={(event) =>
                              setUserDraft({
                                ...userDraft,
                                agendaIds: event.target.checked
                                  ? [...userDraft.agendaIds, agenda.id]
                                  : userDraft.agendaIds.filter((id) => id !== agenda.id),
                              })
                            }
                          />
                          <span>{agenda.nombre}</span>
                        </label>
                      ))}
                      {preservedAgendas.map((agenda) => (
                        <label className="agenda-option is-selected" key={agenda.id}>
                          <input type="checkbox" checked disabled />
                          <span>{agenda.nombre} · se conserva</span>
                        </label>
                      ))}
                      {!agendas.length && <small>No hay agendas disponibles para asignar.</small>}
                    </div>
                  </section>

                  {editingUser && (
                    <label
                      className={`users-status-control${editingUser.esPropietario ? ' is-disabled' : ''}`}
                    >
                      <span>
                        <strong>Cuenta activa</strong>
                        <small>
                          {editingUser.esPropietario
                            ? 'La cuenta titular siempre permanece activa.'
                            : 'Permite que esta persona inicie sesión.'}
                        </small>
                      </span>
                      <input
                        type="checkbox"
                        disabled={editingUser.esPropietario}
                        checked={userDraft.activo}
                        onChange={(event) =>
                          setUserDraft({ ...userDraft, activo: event.target.checked })
                        }
                      />
                    </label>
                  )}
                </div>

                <footer className="users-dialog__footer">
                  <button className="users-button-secondary" type="button" onClick={closeUser}>
                    Cancelar
                  </button>
                  <button
                    className="users-button-primary"
                    type="submit"
                    disabled={busy || !userDraft.rolId}
                  >
                    {busy ? 'Guardando…' : editingUser ? 'Guardar cambios' : 'Crear usuario'}
                  </button>
                </footer>
              </form>
            </div>
          )}

          {passwordUser && (
            <div data-overlay-backdrop className="agenda-modal-backdrop users-modal-backdrop">
              <form ref={passwordRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="password-dialog-title"
                className="event-dialog users-dialog users-form password-dialog"
                onSubmit={(event) => void savePassword(event)}
              >
                <header className="users-dialog__header">
                  <div>
                    <span className="section-kicker">SEGURIDAD</span>
                    <h2 id="password-dialog-title">Cambiar contraseña</h2>
                    <p>Actualiza la clave de acceso de {passwordUser.nombreCompleto}.</p>
                  </div>
                  <button
                    type="button"
                    className="users-close"
                    aria-label="Cerrar"
                    onClick={() => setPasswordUser(null)}
                  >
                    ×
                  </button>
                </header>
                <div className="users-dialog__body password-fields">
                  <label>
                    Nueva contraseña
                    <input
                      required
                      minLength={8}
                      type="password"
                      autoComplete="new-password"
                      enterKeyHint="next"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                  </label>
                  <label>
                    Confirmar contraseña
                    <input
                      required
                      type="password"
                      autoComplete="new-password"
                      enterKeyHint="done"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                  </label>
                </div>
                <footer className="users-dialog__footer">
                  <button
                    className="users-button-secondary"
                    type="button"
                    onClick={() => setPasswordUser(null)}
                  >
                    Cancelar
                  </button>
                  <button className="users-button-primary" type="submit" disabled={busy}>
                    {busy ? 'Actualizando…' : 'Actualizar contraseña'}
                  </button>
                </footer>
              </form>
            </div>
          )}
        </>
      )}

      {tab === 'roles' && canRoles && (
        <div className="rbac-roles-grid">
          {roles.map((role) => {
            const groups = groupPermissions(permissions, role.permisos).filter((group) => group.selected.length > 0)
            const missing = role.permisos.filter((key) => !permissions.some((permission) => permission.clave === key))
            return (
              <article className="rbac-role-card" key={role.id}>
                <header className="rbac-role-header">
                  <div className="rbac-role-title"><h2>{role.nombre}</h2>{role.esSistema && <Badge>Sistema</Badge>}<Badge tone={role.activo ? 'success' : 'neutral'}>{role.activo ? 'Activo' : 'Inactivo'}</Badge></div>
                  <p>{role.descripcion || 'Sin descripción'}</p>
                  <p className="rbac-role-metrics">{role.totalUsuarios} {role.totalUsuarios === 1 ? 'usuario' : 'usuarios'} · {role.permisos.length} {role.permisos.length === 1 ? 'permiso' : 'permisos'}</p>
                </header>
                <div className="rbac-role-groups">
                  {groups.map((group) => <div className="rbac-role-group" key={group.module}>
                    <div className="rbac-group-heading"><strong>{moduleLabel(group.module)} · {group.selected.length}/{group.items.length}</strong>{group.selected.length === group.items.length && <span>Acceso total</span>}</div>
                    {group.selected.length !== group.items.length && <p>{group.selected.map((item) => permissionLabel(item).title).join(' · ')}</p>}
                  </div>)}
                  {missing.length > 0 && <div className="rbac-role-group"><strong>Otros permisos</strong><p>{missing.join(' · ')}</p></div>}
                  {!role.permisos.length && <p className="rbac-role-empty">Sin permisos asignados</p>}
                </div>
                <div className="rbac-role-actions">
                  <button type="button" onClick={() => openRole(role)}>{role.esSistema ? 'Ver permisos' : 'Editar'}</button>
                  {!role.esSistema && <button type="button" disabled={busy || role.totalUsuarios > 0} title={role.totalUsuarios > 0 ? `No se puede eliminar: asignado a ${role.totalUsuarios} ${role.totalUsuarios === 1 ? 'usuario' : 'usuarios'}` : 'Eliminar rol'} onClick={() => setPendingRole(role)}>Eliminar</button>}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {roleDialog && (
        <div
          data-overlay-backdrop className="agenda-modal-backdrop users-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setRoleDialog(false)
          }}
        >
          <form ref={roleRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="role-dialog-title"
            className="event-dialog users-dialog users-form role-dialog"
            onSubmit={(event) => void saveRole(event)}
          >
            <header className="users-dialog__header">
              <div>
                <span className="section-kicker">ACCESO Y PERMISOS</span>
                <h2 id="role-dialog-title">{readOnlyRole ? 'Permisos del rol' : roleDraft.id ? 'Editar rol' : 'Crear rol'}</h2>
                <p>Define el alcance de acceso para este grupo.</p>
              </div>
              <button
                type="button"
                className="users-close"
                aria-label="Cerrar"
                onClick={() => setRoleDialog(false)}
              >
                ×
              </button>
            </header>

            <div className="users-dialog__body">
              {readOnlyRole && <p className="rbac-readonly-note">Rol del sistema protegido. Puedes consultar sus permisos, pero no modificarlos.</p>}
              <div className="role-form-grid">
                <label>
                  Nombre del rol
                  <input
                    required
                    maxLength={50}
                    disabled={readOnlyRole}
                    value={roleDraft.nombre}
                    onChange={(event) =>
                      setRoleDraft({ ...roleDraft, nombre: event.target.value })
                    }
                  />
                </label>
                <label>
                  Descripción
                  <input
                    maxLength={200}
                    disabled={readOnlyRole}
                    value={roleDraft.descripcion}
                    onChange={(event) =>
                      setRoleDraft({ ...roleDraft, descripcion: event.target.value })
                    }
                  />
                </label>
                {roleDraft.id && (
                  <label className="rbac-active-control">
                    <span><strong>Rol activo</strong><small>Permite el acceso a los usuarios asignados.</small></span>
                    <input
                      type="checkbox"
                      checked={roleDraft.activo}
                      disabled={readOnlyRole}
                      onChange={(event) =>
                        setRoleDraft({ ...roleDraft, activo: event.target.checked })
                      }
                    />
                  </label>
                )}
              </div>

              <section className="permission-section">
                <div className="user-section-heading">
                  <div>
                    <h3>Permisos</h3>
                    <p>Selecciona las acciones disponibles para este rol.</p>
                  </div>
                  <span className="permission-total">
                    {roleDraft.permisoClaves.length} seleccionados
                  </span>
                </div>
                <div className="permission-grid">
                  {groupedPermissions.map(({ module, items, selected }) => (
                    <section className="rbac-permission-module" key={module}>
                      <header><h4>{moduleLabel(module)} · {selected.length} de {items.length}</h4>
                        {!readOnlyRole && <button type="button" onClick={() => toggleModule(items)}>{selected.length === items.length ? 'Quitar todo' : 'Seleccionar todo'}</button>}
                      </header>
                      <div className="rbac-permission-options">
                        {items.map((permission) => {
                          const label = permissionLabel(permission)
                          return <label className="rbac-permission-option" key={permission.id} title={permission.clave}>
                            <input type="checkbox" disabled={readOnlyRole} checked={roleDraft.permisoClaves.includes(permission.clave)} onChange={() => togglePermission(permission.clave)} />
                            <span><strong>{label.title}</strong>{label.description && <small>{label.description}</small>}</span>
                          </label>
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              </section>
            </div>

            <footer className="users-dialog__footer">
              <button
                className="users-button-secondary"
                type="button"
                onClick={() => setRoleDialog(false)}
              >
                {readOnlyRole ? 'Cerrar' : 'Cancelar'}
              </button>
              {!readOnlyRole && <button className="users-button-primary" type="submit" disabled={busy}>
                {busy ? 'Guardando…' : 'Guardar rol'}
              </button>}
            </footer>
          </form>
        </div>
      )}
      {pendingRole && (
        <ConfirmationDialog title="Eliminar rol" message={`¿Eliminar el rol “${pendingRole.nombre}”?`} confirmLabel="Eliminar rol"
          onClose={() => setPendingRole(null)}
          onConfirm={() => { setPendingRole(null); void removeRole(pendingRole) }}
        />
      )}
    </section>
  )
}
