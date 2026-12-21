export type Language = 'ua' | 'cz'
import type { analysisFinancialSnapshot } from '../utils/estimate'
export type EstimateAnalysisRequest = { projectId: string; revision: number; dirty: boolean; rows: { id: string; name: string }[]; financial: ReturnType<typeof analysisFinancialSnapshot>; origin: HTMLButtonElement | null; reviewRows: { id: string; name: string }[]; openNext: (target: string, rowId?: string) => void }
export type EstimateLeaveGuard = (continueLeaving: () => void) => boolean
export type WorkspaceView = 'estimate' | 'invoice' | 'overview' | 'schedule' | 'risks'
export type CostSection = 'work' | 'labor' | 'materials' | 'transport' | 'other'
export type WorkingRowKind = 'item' | 'section' | 'subtotal' | 'total' | 'note' | 'unresolved'
export type RowCosts = Partial<Record<'materials' | 'delivery' | 'labor' | 'other', string>>
export type MaterialItem = { name: string; quantity: string; unit: string; price: string }
export type MaterialDetail = { items: MaterialItem[]; waste: string; manual?: string }
export type DraftRow = { materialPayer?: 'contractor' | 'client'; testGroup?: string; materialDetail?: MaterialDetail; id: number; stableId?: string; catalogItemId?: string; kind?: WorkingRowKind; category?: string; description: string; quantity: string; unit: string; rate: string; purchaser: string; costs?: RowCosts; customValues?: Record<string, string>; source?: { sheet: string; row: number; type: string; category: string; total: string; groupKey?: string } }
export type EstimateTaxMode = 'STANDARD_12' | 'STANDARD_21' | 'NON_PAYER' | 'REVERSE_CHARGE'
export type WorkingEstimate = { taxMode?: EstimateTaxMode | null; version: 1; source: unknown; contractPrice: string; rows: Record<CostSection, DraftRow[]>; customColumns?: { id: string; name: string }[]; [key: string]: unknown }

export type ProjectBriefSummary = { projectId: string; amount: string; currency: string; area: string; rooms: string; address: string; purchaser: string; delivery: string; start: string; end: string }
