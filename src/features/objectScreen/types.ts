import type { WorkingEstimate } from '../estimates/types'
import type { CatalogItem } from './useWorkCatalog'
import type { Reply } from '../../domain/objectScreen'

/* Types shared by the object screen parts (moved from ObjectScreen.tsx without changes). */
export type Toast = { text: string; undo?: () => void; userTerms?: string[] }

export type ChatMsg = { who: 'me'; text: string } | ({ who: 'ai' } & Reply)

export type UiState = { closedGroups: Record<string, boolean>; setClosedGroups: React.Dispatch<React.SetStateAction<Record<string, boolean>>>; closedCosts: Record<string, boolean>; setClosedCosts: React.Dispatch<React.SetStateAction<Record<string, boolean>>>; go: (id: string) => void }

export type Edit = (fn: (current: WorkingEstimate) => WorkingEstimate) => boolean

export type Catalog = { items: CatalogItem[]; find: (name: string) => CatalogItem | null; add: (name: string) => Promise<CatalogItem> }

export type Run = (action: 'send' | 'approve' | 'reject' | 'reopen' | 'start' | 'finish', ok: string) => Promise<void>
