export type WorkflowState = 'draft' | 'pending_approval' | 'approved' | 'published' | 'archived'
export type ReportStatus = 'completed' | 'in_progress' | 'next' | 'waiting'
export type UpdateAction = 'submit' | 'approve' | 'return' | 'publish' | 'unpublish' | 'archive'
export type DateTimeVisibility = 'inherit' | 'show' | 'hide'
export type UpdateSource = 'historical' | 'automated' | 'manual' | 'test'
export type UpdateSourceFilter = 'all' | UpdateSource | 'unclassified'
export type PublicationFilter = 'all' | 'unpublished' | WorkflowState
export type ProductDeploymentStatus = 'local' | 'in_development' | 'ready_for_deployment' | 'deployed' | 'live_verified'
export type ProductDeploymentStatusFilter = 'all' | ProductDeploymentStatus
export const productDeploymentStatuses: { value: ProductDeploymentStatus; label: string; tooltip: string }[] = [
  { value: 'local', label: 'Local', tooltip: 'Implemented locally but not deployed.' },
  { value: 'in_development', label: 'In Development', tooltip: 'Currently being implemented or changed.' },
  { value: 'ready_for_deployment', label: 'Ready for Deployment', tooltip: 'Implementation is complete and ready to release.' },
  { value: 'deployed', label: 'Deployed', tooltip: 'Released to the live environment, but not yet fully live-verified.' },
  { value: 'live_verified', label: 'Live & Verified', tooltip: 'Deployed and confirmed working in the live environment.' },
]
export type VisibilityField = 'date_visibility' | 'time_visibility'
export type VisibilityPatch = Partial<Pick<EditableUpdate, VisibilityField>>
export type ControlAuthState = 'resolving' | 'signed_out' | 'denied' | 'owner'
export type ControlScreen = 'public' | 'loading' | 'login' | 'control' | 'preview'

export type EditableUpdate = {
  id: string
  title: string
  summary: string
  why_it_matters: string
  internal_notes: string
  category: string
  status: ReportStatus
  workflow_state: WorkflowState
  visibility: 'management' | 'internal_only'
  featured: boolean
  priority?: number
  display_order: number
  created_at: string
  completed_at: string | null
  completed_time: string | null
  published_at: string | null
  date_visibility: DateTimeVisibility
  time_visibility: DateTimeVisibility
  deployment_status: ProductDeploymentStatus
  source_type?: UpdateSource | null
  external_event_id?: string | null
  source_repository?: string | null
  source_reference?: string | null
}

export function canApplyUpdateAction(update: EditableUpdate, action: UpdateAction): boolean {
  if (update.source_type === 'test') return false
  switch (action) {
    case 'submit': return update.workflow_state === 'draft'
    case 'approve': return update.workflow_state === 'pending_approval'
    case 'return': return update.workflow_state === 'pending_approval' || update.workflow_state === 'approved'
    case 'archive': return update.workflow_state !== 'archived'
    case 'publish': return update.workflow_state === 'approved' && update.visibility === 'management'
    case 'unpublish': return update.workflow_state === 'published'
  }
}

export const workflowActions: UpdateAction[] = ['submit', 'approve', 'return', 'publish', 'unpublish', 'archive']

export function workflowActionLabel(action: UpdateAction): string {
  switch (action) {
    case 'submit': return 'Submit for approval'
    case 'approve': return 'Approve'
    case 'return': return 'Return for editing'
    case 'publish': return 'Publish'
    case 'unpublish': return 'Unpublish'
    case 'archive': return 'Archive'
  }
}

export function workflowActionResultLabel(action: UpdateAction): string {
  switch (action) {
    case 'submit': return 'submitted for approval'
    case 'approve': return 'approved'
    case 'return': return 'returned for editing'
    case 'publish': return 'published'
    case 'unpublish': return 'unpublished'
    case 'archive': return 'archived'
  }
}

export function workflowConfirmationMessage(action: UpdateAction, count: number, skipped = 0): string {
  const noun = count === 1 ? 'update' : 'updates'
  const phrase = action === 'submit'
    ? `Submit ${count} selected ${noun} for approval?`
    : action === 'return'
      ? `Return ${count} selected ${noun} for editing?`
      : `${workflowActionLabel(action)} ${count} selected ${noun}?`
  return skipped > 0
    ? `${phrase}\n\n${skipped} selected ${skipped === 1 ? 'update is' : 'updates are'} not ready for this action and will remain unchanged.`
    : phrase
}

export function workflowTargetState(action: UpdateAction): WorkflowState {
  switch (action) {
    case 'submit': return 'pending_approval'
    case 'approve': return 'approved'
    case 'return': return 'draft'
    case 'publish': return 'published'
    case 'unpublish': return 'draft'
    case 'archive': return 'archived'
  }
}

export function eligibleActionCounts(updates: EditableUpdate[]): { action: UpdateAction; count: number }[] {
  return workflowActions
    .map(action => ({ action, count: eligibleUpdates(updates, action).length }))
    .filter(item => item.count > 0)
}

export function eligibleUpdates(updates: EditableUpdate[], action: UpdateAction): EditableUpdate[] {
  return updates.filter(update => canApplyUpdateAction(update, action))
}

export function toggleUpdateSelection(selected: Set<string>, id: string): Set<string> {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

export function selectVisibleUpdates(selected: Set<string>, visibleIds: string[], select: boolean): Set<string> {
  const next = new Set(selected)
  for (const id of visibleIds) {
    if (select) next.add(id)
    else next.delete(id)
  }
  return next
}

export function removeSelectedUpdates(selected: Set<string>, changedIds: string[]): Set<string> {
  const changed = new Set(changedIds)
  return new Set([...selected].filter(id => !changed.has(id)))
}

export function filterUpdatesBySource(updates: EditableUpdate[], source: UpdateSourceFilter): EditableUpdate[] {
  if (source === 'all') return updates
  if (source === 'unclassified') return updates.filter(update => !update.source_type)
  return updates.filter(update => update.source_type === source)
}

export function filterUpdatesByPublication(updates: EditableUpdate[], publication: PublicationFilter): EditableUpdate[] {
  if (publication === 'all') return updates
  if (publication === 'unpublished') {
    return updates.filter(update => ['draft', 'pending_approval', 'approved'].includes(update.workflow_state))
  }
  return updates.filter(update => update.workflow_state === publication)
}

export function filterUpdatesByDeploymentStatus(updates: EditableUpdate[], status: ProductDeploymentStatusFilter): EditableUpdate[] {
  return status === 'all' ? updates : updates.filter(update => (update.deployment_status ?? 'local') === status)
}

export function eligibleDeploymentStatusUpdates(updates: EditableUpdate[]): EditableUpdate[] {
  return updates.filter(update => update.source_type !== 'test')
}

export function isTestUpdate(update: EditableUpdate): boolean {
  return update.source_type === 'test'
}

export function updateSourceLabel(source?: UpdateSource | null): string {
  if (source === 'test') return 'TEST'
  if (!source) return 'Unclassified'
  return source[0].toUpperCase() + source.slice(1)
}

export function eligibleTestArchive(updates: EditableUpdate[]): EditableUpdate[] {
  return updates.filter(update => isTestUpdate(update) && update.workflow_state !== 'archived')
}

export function eligibleTestDeletion(updates: EditableUpdate[]): EditableUpdate[] {
  return updates.filter(isTestUpdate)
}

export function testDeletionConfirmation(updates: EditableUpdate[]): { message: string; requiredText: string; titles: string[] } {
  const eligible = eligibleTestDeletion(updates)
  const titles = eligible.map(update => update.title)
  const count = eligible.length
  return {
    message: `Permanently delete ${count} Test ${count === 1 ? 'update' : 'updates'}?\n\n${titles.join('\n')}`,
    requiredText: `DELETE ${count}`,
    titles,
  }
}

export function resolvesVisible(override: DateTimeVisibility, reportDefault: boolean): boolean {
  return override === 'show' || (override === 'inherit' && reportDefault)
}

export function ownerUpdateTimestamps(update: Pick<EditableUpdate, 'created_at' | 'completed_at' | 'completed_time' | 'published_at'>) {
  return {
    created_at: update.created_at,
    completed_at: update.completed_at,
    completed_time: update.completed_time,
    published_at: update.published_at,
  }
}

export function buildVisibilityBulkPatch(field: VisibilityField, value: DateTimeVisibility): VisibilityPatch {
  if (value === 'inherit') return { date_visibility: 'inherit', time_visibility: 'inherit' }
  return { [field]: value }
}

export function isOnlyVisibilityChange(previous: EditableUpdate | null, draft: Partial<EditableUpdate>): boolean {
  if (!previous) return false
  const contentKeys: (keyof EditableUpdate)[] = [
    'title', 'summary', 'why_it_matters', 'internal_notes', 'category', 'status', 'visibility',
    'featured', 'priority', 'display_order', 'completed_at', 'completed_time', 'deployment_status',
  ]
  return !contentKeys.some(key => draft[key] !== previous[key])
    && (draft.date_visibility !== previous.date_visibility || draft.time_visibility !== previous.time_visibility)
}

export function isOnlyPublicationIndependentChange(previous: EditableUpdate | null, draft: Partial<EditableUpdate>): boolean {
  if (!previous) return false
  const contentKeys: (keyof EditableUpdate)[] = [
    'title', 'summary', 'why_it_matters', 'internal_notes', 'category', 'status', 'visibility',
    'featured', 'priority', 'display_order', 'completed_at', 'completed_time',
  ]
  const contentChanged = contentKeys.some(key => draft[key] !== previous[key])
  const independentChanged = draft.date_visibility !== previous.date_visibility || draft.time_visibility !== previous.time_visibility || draft.deployment_status !== previous.deployment_status
  return !contentChanged && independentChanged
}

export function buildUpdateSavePayload(
  draft: Partial<EditableUpdate>,
  previous: EditableUpdate | null,
  defaultDisplayOrder: number,
  now = new Date(),
): Partial<EditableUpdate> & { updated_at: string } {
  const publicationIndependentOnly = isOnlyPublicationIndependentChange(previous, draft)
  const needsReview = Boolean(previous && !publicationIndependentOnly && ['pending_approval', 'approved', 'published'].includes(previous.workflow_state))
  const completedAt = draft.status === 'completed'
    ? draft.completed_at ?? now.toISOString().slice(0, 10)
    : null
  return {
    ...draft,
    source_type: previous ? previous.source_type ?? draft.source_type ?? null : draft.source_type ?? 'manual',
    workflow_state: needsReview ? 'draft' : publicationIndependentOnly ? previous?.workflow_state : draft.workflow_state ?? 'draft',
    published_at: needsReview ? null : publicationIndependentOnly ? previous?.published_at ?? null : draft.published_at ?? null,
    completed_time: draft.status === 'completed' ? draft.completed_time ?? null : null,
    date_visibility: draft.date_visibility ?? 'inherit',
    time_visibility: draft.time_visibility ?? 'inherit',
    deployment_status: draft.deployment_status ?? previous?.deployment_status ?? 'local',
    completed_at: completedAt,
    display_order: draft.display_order ?? defaultDisplayOrder,
    updated_at: now.toISOString(),
  }
}

export function controlScreen(path: string, auth: ControlAuthState): ControlScreen {
  if (!path.startsWith('/control')) return 'public'
  if (auth === 'resolving') return 'loading'
  if (auth !== 'owner') return 'login'
  return path === '/control/preview' ? 'preview' : 'control'
}
