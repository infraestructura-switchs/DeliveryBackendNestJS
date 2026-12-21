import type { Request } from 'express'

export type Role = 1 | 2 | 3 | 4 | 5
export type Principal = { id: number; role: Role }
export type Session = { principal: Principal; fingerprint: string; csrf: string; expires: number }
export type AuthenticatedRequest = Request & { principal: Principal; adminSession: Session }
export type AdminRow = { id: number; password: string; rol_id: number; status: number }
