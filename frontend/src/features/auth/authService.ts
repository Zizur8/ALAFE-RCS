import { api } from '../../services/apiClient'

export interface RegisterOwnerRequest {
  nombreCompleto: string
  correo: string
  password: string
  nombreEspacioTrabajo: string
  paisCodigo: string
  telefonoPaisCodigo: string
  telefono: string
  planId: number
  nombreAgenda: string
  monedaCodigo?: string | null
  zonaHoraria?: string | null
  nombreEventoDefault?: string | null
}

export interface AccessTokenResponse {
  accessToken: string
  accessTokenExpiraEn: string
}

export const registerOwner = (request: RegisterOwnerRequest) =>
  api.post<AccessTokenResponse>('/api/auth/register-owner', request)
