import type { WorkspaceView } from '../features/estimates'
export type Section = 'overview' | 'projects' | 'shifts' | 'finance' | 'dna' | 'invoices' | 'reports' | 'net' | 'handover' | 'growth'
export const sections: Section[] = ['overview', 'projects', 'shifts', 'finance', 'dna', 'invoices', 'reports', 'net', 'handover', 'growth']
export type NavigationState = { section: Section; projectId: string | null; workspace: WorkspaceView; invalid: boolean }
const workspaceViews: WorkspaceView[] = ['estimate', 'invoice', 'overview', 'schedule', 'risks']
export function parseNavigation(hash: string): NavigationState {
  const [rawSection, rawQuery = ''] = hash.replace(/^#/, '').split('?')
  const section = (sections.includes(rawSection as Section) ? rawSection : 'overview') as Section
  const params = new URLSearchParams(rawQuery), projectId = params.get('project'), workspace = params.get('tab') ?? 'estimate'
  const invalid = section === 'projects' && (params.getAll('project').length > 1 || params.getAll('tab').length > 1 || (!!projectId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)) || (params.has('project') && !projectId) || !workspaceViews.includes(workspace as WorkspaceView) || (!projectId && params.has('tab')))
  return { section, projectId: section === 'projects' ? projectId : null, workspace: workspaceViews.includes(workspace as WorkspaceView) ? workspace as WorkspaceView : 'estimate', invalid }
}
export function navigationHash(route: NavigationState): string {
  if (route.section !== 'projects' || !route.projectId) return `#${route.section}`
  const params = new URLSearchParams({ project: route.projectId, tab: route.workspace })
  return `#projects?${params}`
}

