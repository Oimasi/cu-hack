// Типы по docs/Metrazh_Start_Data/FORMAT.md и docs/CONTRACTS.md
export type Seg = [number, number, number, number]
export type Pt = [number, number]

export interface Wall { id: string; line: Seg; door: Seg | null; load_bearing: boolean }
export interface Furniture { id: string; name: string; size: [number, number]; required: boolean }
// exclusive_room — расширение редактора: предметы стоят вместе, без другой мебели в комнате
export type WishType = 'same_room' | 'separate' | 'near_window' | 'exclusive_room'
export interface Wish { id: string; type: WishType; items: string[] }

export interface Apartment {
  id: string
  name: string
  outline: Pt[]
  entry: Seg
  windows: Seg[]
  walls: Wall[]
  furniture: Furniture[]
  wishes: Wish[]
}

export interface Batch { version: 1; unit: 'cm'; grid: 10; apartments: Apartment[] }

export interface Placed { id: string; x: number; y: number; angle: 0 | 90 | 180 | 270 }
export interface NewWall { line: Seg; door: Seg | null }
export interface BasePlan { items: Placed[] }
export interface RemodelPlan { items: Placed[]; remove: string[]; add: NewWall[] }
export interface Reason { reason: string }

export interface ApartmentResult {
  id: string
  base: BasePlan | Reason
  remodel: RemodelPlan | Reason
}

export interface Violation { code: string; items: string[]; message: string }
export interface WishReport { id: string; met: boolean; message: string }
export interface Report { valid: boolean; violations: Violation[]; wishes: WishReport[] }

export interface SolveResponse {
  result: ApartmentResult
  reports: { base: Report | null; remodel: Report | null }
}
export interface GenerateResponse extends SolveResponse { apartment: Apartment }
export interface InterpretResponse extends GenerateResponse { warnings: string[] }

export type Variant = 'base' | 'remodel'
export type Plan = BasePlan | RemodelPlan

export const isReason = (v: unknown): v is Reason =>
  !!v && typeof v === 'object' && typeof (v as Reason).reason === 'string'
