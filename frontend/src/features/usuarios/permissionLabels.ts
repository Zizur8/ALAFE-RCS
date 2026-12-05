import type { PermisoDto } from '../roles/rolesService'

const labels: Record<string, { title: string; description: string }> = {
  'eventos.consultar': { title: 'Ver agenda y eventos', description: 'Consultar agenda, disponibilidad y detalle de eventos.' },
  'eventos.crear': { title: 'Agendar eventos', description: 'Agendar nuevos eventos en las agendas asignadas.' },
  'eventos.editar': { title: 'Editar eventos', description: 'Editar horarios, notas y datos de un evento.' },
  'eventos.eliminar': { title: 'Cancelar y eliminar eventos', description: 'Cancelar o eliminar eventos existentes.' },
  'movimientos.consultar': { title: 'Ver pagos y devoluciones', description: 'Consultar el historial de movimientos y saldos de los eventos.' },
  'movimientos.registrar': { title: 'Registrar pagos y anticipos', description: 'Registrar pagos, abonos y el anticipo inicial al agendar un evento.' },
  'movimientos.devoluciones': { title: 'Registrar devoluciones', description: 'Registrar la devolución de importes ya pagados.' },
  'movimientos.anular': { title: 'Anular movimientos', description: 'Anular pagos o devoluciones ya registrados.' },
  'clientes.consultar': { title: 'Ver clientes', description: 'Buscar y consultar la cartera de clientes.' },
  'clientes.gestionar': { title: 'Gestionar clientes', description: 'Registrar, editar y desactivar clientes.' },
  'usuarios.administrar': { title: 'Gestionar usuarios', description: 'Crear, editar, asignar agendas y activar/desactivar usuarios.' },
  'permisos.administrar': { title: 'Gestionar roles y permisos', description: 'Administrar roles y su matriz de permisos.' },
  'agendas.administrar': { title: 'Administrar agendas', description: 'Crear, renombrar y desactivar agendas.' },
  'config.agenda.editar': { title: 'Configurar cada agenda', description: 'Editar moneda, nombre predeterminado y reglas de cada agenda.' },
  'config.cuenta.editar': { title: 'Configuración global', description: 'Editar la configuración general del espacio de trabajo y suscripción.' },
}

const moduleOrder = ['Eventos', 'Movimientos', 'Clientes', 'Usuarios', 'Configuracion']
export const moduleLabel = (module: string) => module === 'Configuracion' ? 'Configuración' : module
export const permissionLabel = (permission: PermisoDto) => labels[permission.clave] ?? {
  title: permission.descripcion || permission.clave,
  description: '',
}

export function groupPermissions(permissions: PermisoDto[], selectedKeys: string[]) {
  const selected = new Set(selectedKeys)
  const groups = new Map<string, PermisoDto[]>()
  for (const permission of permissions) groups.set(permission.modulo, [...(groups.get(permission.modulo) ?? []), permission])
  return [...groups.entries()].sort(([a], [b]) => {
    const aOrder = moduleOrder.indexOf(a)
    const bOrder = moduleOrder.indexOf(b)
    return (aOrder < 0 ? moduleOrder.length : aOrder) - (bOrder < 0 ? moduleOrder.length : bOrder) || a.localeCompare(b, 'es')
  }).map(([module, items]) => ({ module, items, selected: items.filter((item) => selected.has(item.clave)) }))
}
