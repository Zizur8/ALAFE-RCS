import { api } from '../../services/apiClient'

export interface RolDto { id: number; nombre: string; descripcion: string | null; esSistema: boolean; activo: boolean; totalUsuarios: number; permisos: string[] }
export interface PermisoDto { id: number; clave: string; modulo: string; descripcion: string | null }
export interface CrearRolPayload { nombre: string; descripcion: string | null; permisoClaves: string[] }
export interface ActualizarRolPayload extends CrearRolPayload { activo: boolean }

export const getRoles = () => api.get<RolDto[]>('/api/roles')
export const getPermisos = () => api.get<PermisoDto[]>('/api/roles/permisos')
export const createRol = (payload: CrearRolPayload) => api.post<RolDto>('/api/roles', payload)
export const updateRol = (id: number, payload: ActualizarRolPayload) => api.put<RolDto>(`/api/roles/${id}`, payload)
export const deleteRol = (id: number) => api.delete<void>(`/api/roles/${id}`)
