import { buildUpdateSavePayload, buildVisibilityBulkPatch, canApplyUpdateAction, controlScreen, eligibleDeploymentStatusUpdates, eligibleActionCounts, eligibleTestArchive, eligibleTestDeletion, eligibleUpdates, filterUpdatesByDeploymentStatus, filterUpdatesByPublication, filterUpdatesBySource, isOnlyPublicationIndependentChange, isOnlyVisibilityChange, ownerUpdateTimestamps, productDeploymentStatuses, removeSelectedUpdates, resolvesVisible, selectVisibleUpdates, testDeletionConfirmation, toggleUpdateSelection, updateSourceLabel, workflowActionLabel, workflowActions, workflowConfirmationMessage, workflowTargetState, type EditableUpdate } from './control-model'
import { mapPublishedRows } from './report-model'

const update = (id: string, overrides: Partial<EditableUpdate> = {}): EditableUpdate => ({
  id, title: `Update ${id}`, summary: `Summary for ${id}`, why_it_matters: `Impact for ${id}`, internal_notes: 'Owner only',
  category: 'Customer Experience', status: 'in_progress', workflow_state: 'draft', visibility: 'management', featured: false,
  priority: 0, display_order: 1, created_at: '2026-12-27T10:00:00Z', completed_at: null, completed_time: null, published_at: null, date_visibility: 'inherit', time_visibility: 'inherit', deployment_status: 'local',
  ...overrides,
})

describe('control update selection and actions', () => {
  test('selects multiple updates and selects or clears all visible updates', () => {
    const selected = toggleUpdateSelection(toggleUpdateSelection(new Set(), 'one'), 'two')
    expect([...selected]).toEqual(['one', 'two'])
    expect([...selectVisibleUpdates(selected, ['one', 'two', 'three'], true)]).toEqual(['one', 'two', 'three'])
    expect([...selectVisibleUpdates(selected, ['one', 'two', 'three'], false)]).toEqual([])
  })

  test('uses one exact workflow model for row actions and transitions', () => {
    const cases: [EditableUpdate, string[], string[]][] = [
      [update('draft'), ['submit', 'archive'], ['pending_approval', 'archived']],
      [update('pending', { workflow_state: 'pending_approval' }), ['approve', 'return', 'archive'], ['approved', 'draft', 'archived']],
      [update('approved', { workflow_state: 'approved' }), ['return', 'publish', 'archive'], ['draft', 'published', 'archived']],
      [update('published', { workflow_state: 'published' }), ['unpublish', 'archive'], ['draft', 'archived']],
      [update('archived', { workflow_state: 'archived' }), [], []],
    ]
    for (const [item, expectedActions, expectedTargets] of cases) {
      const actions = workflowActions.filter(action => canApplyUpdateAction(item, action))
      expect(actions).toEqual(expectedActions)
      expect(actions.map(workflowTargetState)).toEqual(expectedTargets)
    }
    expect(workflowActionLabel('submit')).toBe('Submit for approval')
    expect(workflowActionLabel('return')).toBe('Return for editing')
    expect(workflowTargetState('unpublish')).toBe('draft')
  })

  test('mixed-state bulk actions include every eligible transition and affect only eligible rows', () => {
    const selected = [
      update('draft-one'), update('draft-two'),
      update('pending', { workflow_state: 'pending_approval' }),
      update('approved-a', { workflow_state: 'approved' }), update('approved-b', { workflow_state: 'approved' }),
      update('published', { workflow_state: 'published' }),
      update('archived', { workflow_state: 'archived' }),
      update('test', { source_type: 'test' }),
    ]
    expect(eligibleActionCounts(selected)).toEqual([
      { action: 'submit', count: 2 }, { action: 'approve', count: 1 }, { action: 'return', count: 3 },
      { action: 'publish', count: 2 }, { action: 'unpublish', count: 1 }, { action: 'archive', count: 6 },
    ])
    expect(eligibleUpdates(selected, 'submit').map(item => item.id)).toEqual(['draft-one', 'draft-two'])
    expect(eligibleUpdates(selected, 'approve').map(item => item.id)).toEqual(['pending'])
    expect(eligibleUpdates(selected, 'publish').map(item => item.id)).toEqual(['approved-a', 'approved-b'])
    expect(eligibleUpdates(selected, 'unpublish').map(item => item.id)).toEqual(['published'])
    expect(eligibleUpdates(selected, 'archive').map(item => item.id)).toEqual(['draft-one', 'draft-two', 'pending', 'approved-a', 'approved-b', 'published'])
    expect(workflowConfirmationMessage('publish', 2, 6)).toBe('Publish 2 selected updates?\n\n6 selected updates are not ready for this action and will remain unchanged.')
  })

  test('removes only changed rows from selection after a partial bulk action', () => {
    expect(removeSelectedUpdates(new Set(['draft', 'pending', 'published']), ['draft', 'pending'])).toEqual(new Set(['published']))
  })

  test('approves only pending approval updates in a mixed selection', () => {
    const mixed = [update('pending', { workflow_state: 'pending_approval' }), update('draft'), update('published', { workflow_state: 'published' })]
    expect(eligibleUpdates(mixed, 'approve').map(item => item.id)).toEqual(['pending'])
  })

  test('archives only non-archived updates in a mixed selection', () => {
    const mixed = [update('draft'), update('archived', { workflow_state: 'archived' }), update('published', { workflow_state: 'published' }), update('test', { source_type: 'test' })]
    expect(eligibleUpdates(mixed, 'archive').map(item => item.id)).toEqual(['draft', 'published'])
    expect(canApplyUpdateAction(mixed[1], 'archive')).toBe(false)
  })

  test('allows publish only for approved management-visible updates', () => {
    const mixed = [
      update('approved', { workflow_state: 'approved' }),
      update('draft'),
      update('internal', { workflow_state: 'approved', visibility: 'internal_only' }),
    ]
    expect(eligibleUpdates(mixed, 'publish').map(item => item.id)).toEqual(['approved'])
    expect(eligibleUpdates(mixed, 'unpublish')).toEqual([])
  })

  test('rejects bulk actions that do not apply to a selected state', () => {
    const published = update('published', { workflow_state: 'published' })
    const archived = update('archived', { workflow_state: 'archived' })
    const draft = update('draft')
    expect(canApplyUpdateAction(published, 'publish')).toBe(false)
    expect(canApplyUpdateAction(archived, 'archive')).toBe(false)
    expect(canApplyUpdateAction(draft, 'approve')).toBe(false)
  })

  test('archives only selected Test records and permits permanent deletion only for Test records', () => {
    const selected = [
      update('test-draft', { source_type: 'test' }),
      update('test-archived', { source_type: 'test', workflow_state: 'archived' }),
      update('test-ingest', { source_type: 'test', external_event_id: 'reports-test-001', source_repository: 'owner/reports', source_reference: 'workflow run' }),
      update('history', { source_type: 'historical' }),
      update('automated', { source_type: 'automated', external_event_id: 'pr-42' }),
      update('manual', { source_type: 'manual' }),
    ]
    expect(eligibleTestArchive(selected).map(item => item.id)).toEqual(['test-draft', 'test-ingest'])
    expect(eligibleTestDeletion(selected).map(item => item.id)).toEqual(['test-draft', 'test-archived', 'test-ingest'])
    expect(eligibleTestDeletion(selected).some(item => ['history', 'automated', 'manual'].includes(item.id))).toBe(false)
    expect(canApplyUpdateAction(update('test-approved', { source_type: 'test', workflow_state: 'approved' }), 'publish')).toBe(false)
  })

  test('permanent deletion confirmation lists the affected count and titles and requires typed confirmation', () => {
    const confirmation = testDeletionConfirmation([
      update('test-1', { title: 'reports-test-001', source_type: 'test' }),
      update('real', { title: 'Real history', source_type: 'historical' }),
      update('test-2', { title: 'Second test item', source_type: 'test' }),
    ])
    expect(confirmation.message).toContain('Permanently delete 2 Test updates?')
    expect(confirmation.message).toContain('reports-test-001')
    expect(confirmation.message).toContain('Second test item')
    expect(confirmation.requiredText).toBe('DELETE 2')
    expect(testDeletionConfirmation([update('real', { source_type: 'automated' })]).requiredText).toBe('DELETE 0')
  })

  test('source filters include only matching visible updates and leave selection helpers reusable', () => {
    const items = [
      update('history', { source_type: 'historical' }),
      update('automation', { source_type: 'automated' }),
      update('manual', { source_type: 'manual' }),
      update('test', { source_type: 'test' }),
      update('unknown', { source_type: null }),
    ]
    expect(filterUpdatesBySource(items, 'all').map(item => item.id)).toEqual(['history', 'automation', 'manual', 'test', 'unknown'])
    expect(filterUpdatesBySource(items, 'historical').map(item => item.id)).toEqual(['history'])
    expect(filterUpdatesBySource(items, 'automated').map(item => item.id)).toEqual(['automation'])
    expect(filterUpdatesBySource(items, 'manual').map(item => item.id)).toEqual(['manual'])
    expect(filterUpdatesBySource(items, 'test').map(item => item.id)).toEqual(['test'])
    expect(filterUpdatesBySource(items, 'unclassified').map(item => item.id)).toEqual(['unknown'])
    expect(selectVisibleUpdates(new Set(), filterUpdatesBySource(items, 'automated').map(item => item.id), true)).toEqual(new Set(['automation']))
    expect(updateSourceLabel('test')).toBe('TEST')
    expect(updateSourceLabel('historical')).toBe('Historical')
  })

  test('publication filters distinguish every state and group unpublished items without archived updates', () => {
    const items = [
      update('draft', { workflow_state: 'draft' }),
      update('pending', { workflow_state: 'pending_approval' }),
      update('approved', { workflow_state: 'approved' }),
      update('published', { workflow_state: 'published' }),
      update('archived', { workflow_state: 'archived' }),
    ]
    expect(filterUpdatesByPublication(items, 'all').map(item => item.id)).toEqual(['draft', 'pending', 'approved', 'published', 'archived'])
    expect(filterUpdatesByPublication(items, 'draft').map(item => item.id)).toEqual(['draft'])
    expect(filterUpdatesByPublication(items, 'pending_approval').map(item => item.id)).toEqual(['pending'])
    expect(filterUpdatesByPublication(items, 'approved').map(item => item.id)).toEqual(['approved'])
    expect(filterUpdatesByPublication(items, 'published').map(item => item.id)).toEqual(['published'])
    expect(filterUpdatesByPublication(items, 'unpublished').map(item => item.id)).toEqual(['draft', 'pending', 'approved'])
    expect(filterUpdatesByPublication(items, 'archived').map(item => item.id)).toEqual(['archived'])
    expect(filterUpdatesByPublication(filterUpdatesBySource(items, 'all'), 'published').map(item => item.id)).toEqual(['published'])
  })
})

describe('private product deployment status', () => {
  test('filters product status in combination with source and publication state', () => {
    const items = [
      update('deployed', { deployment_status: 'deployed', workflow_state: 'published', source_type: 'manual' }),
      update('local', { deployment_status: 'local', workflow_state: 'draft', source_type: 'manual' }),
      update('test', { deployment_status: 'deployed', workflow_state: 'published', source_type: 'test' }),
    ]
    expect(filterUpdatesByDeploymentStatus(filterUpdatesByPublication(filterUpdatesBySource(items, 'manual'), 'published'), 'deployed').map(item => item.id)).toEqual(['deployed'])
    expect(filterUpdatesByDeploymentStatus([update('legacy', { deployment_status: undefined })], 'local')).toHaveLength(1)
  })

  test('bulk eligibility skips Test records while keeping other workflow states eligible', () => {
    expect(eligibleDeploymentStatusUpdates([update('draft'), update('test', { source_type: 'test' }), update('published', { workflow_state: 'published' })]).map(item => item.id)).toEqual(['draft', 'published'])
  })

  test('exposes the five product values with labels and tooltips', () => {
    expect(productDeploymentStatuses.map(status => status.value)).toEqual(['local', 'in_development', 'ready_for_deployment', 'deployed', 'live_verified'])
    expect(productDeploymentStatuses.map(status => status.label)).toEqual(['Local', 'In Development', 'Ready for Deployment', 'Deployed', 'Live & Verified'])
    expect(productDeploymentStatuses.every(status => status.tooltip.length > 0)).toBe(true)
  })
})

describe('control update editor', () => {
  test('saves edited management wording, category, status, and completion date', () => {
    const previous = update('one')
    const payload = buildUpdateSavePayload({
      ...previous, title: 'Clear title', summary: 'A concise management summary.', why_it_matters: 'This gives managers a clear outcome.',
      category: 'Staff Operations', status: 'completed', completed_at: '2026-12-26', completed_time: '14:35', visibility: 'management', featured: true, display_order: 7,
    }, previous, 4, new Date('2026-12-27T12:00:00.000Z'))
    expect(payload).toMatchObject({ title: 'Clear title', summary: 'A concise management summary.', why_it_matters: 'This gives managers a clear outcome.', category: 'Staff Operations', status: 'completed', completed_at: '2026-12-26', completed_time: '14:35', visibility: 'management', featured: true, display_order: 7 })
    expect(buildUpdateSavePayload({ ...previous, status: 'completed', completed_at: '2026-12-26', completed_time: null }, previous, 4).completed_time).toBeNull()
  })

  test('marks owner-created updates Manual and preserves a known existing source', () => {
    expect(buildUpdateSavePayload({ title: 'New owner update' }, null, 0).source_type).toBe('manual')
    expect(buildUpdateSavePayload({ ...update('auto', { source_type: 'automated' }), title: 'Edited' }, update('auto', { source_type: 'automated' }), 0).source_type).toBe('automated')
    expect(buildUpdateSavePayload({ ...update('unknown', { source_type: null }), title: 'Edited' }, update('unknown', { source_type: null }), 0).source_type).toBeNull()
  })

  test('keeps internal notes editable but outside the public projection', () => {
    const payload = buildUpdateSavePayload({ ...update('one'), internal_notes: 'Keep this in owner control.' }, null, 0)
    expect(payload.internal_notes).toBe('Keep this in owner control.')
    const [published] = mapPublishedRows([{
      id: 'one', title: 'Public title', summary: 'Public summary', why_it_matters: 'Public impact', category: 'Customer Experience',
      status: 'next', featured: false, priority: 0, display_order: 0, created_at: null, completed_at: null, published_at: null,
      display_date: null, display_time: null, internal_notes: payload.internal_notes,
    } as Parameters<typeof mapPublishedRows>[0][number]])
    expect(published).not.toHaveProperty('internal_notes')
    expect(published).not.toHaveProperty('source_type')
    expect(published).not.toHaveProperty('source_repository')
  })

  test('editing approved or published content returns it to draft for review', () => {
    for (const workflow_state of ['approved', 'published'] as const) {
      const previous = update('one', { workflow_state, published_at: '2026-12-20T12:00:00Z' })
      const payload = buildUpdateSavePayload({ ...previous, title: 'Edited title' }, previous, 0)
      expect(payload.workflow_state).toBe('draft')
      expect(payload.published_at).toBeNull()
    }
  })

  test('visibility-only edits preserve publication, but content edits still require review', () => {
    const previous = update('published', { workflow_state: 'published', published_at: '2026-12-27T12:00:00Z' })
    const visibilityDraft = { ...previous, date_visibility: 'hide' as const }
    expect(isOnlyVisibilityChange(previous, visibilityDraft)).toBe(true)
    expect(buildUpdateSavePayload(visibilityDraft, previous, 0)).toMatchObject({ workflow_state: 'published', published_at: previous.published_at, date_visibility: 'hide' })
    const contentDraft = { ...visibilityDraft, summary: 'Content changed too.' }
    expect(isOnlyVisibilityChange(previous, contentDraft)).toBe(false)
    expect(buildUpdateSavePayload(contentDraft, previous, 0)).toMatchObject({ workflow_state: 'draft', published_at: null })
  })

  test.each(['draft', 'pending_approval', 'approved', 'published', 'archived'] as const)('product status-only edits preserve %s publication state', workflow_state => {
    const previous = update('product-status', { workflow_state, published_at: workflow_state === 'published' ? '2026-12-27T12:00:00Z' : null })
    const statusDraft = { ...previous, deployment_status: 'deployed' as const }
    expect(isOnlyPublicationIndependentChange(previous, statusDraft)).toBe(true)
    expect(buildUpdateSavePayload(statusDraft, previous, 0)).toMatchObject({ deployment_status: 'deployed', workflow_state, published_at: previous.published_at })
  })
})

describe('date and time visibility', () => {
  test('uses report-level date and time settings for inherited updates', () => {
    expect(resolvesVisible('inherit', true)).toBe(true)
    expect(resolvesVisible('inherit', false)).toBe(false)
  })

  test('individual show and hide overrides take precedence over the report default', () => {
    expect(resolvesVisible('show', false)).toBe(true)
    expect(resolvesVisible('hide', true)).toBe(false)
  })

  test('bulk controls apply show, hide, and reset to report defaults', () => {
    expect(buildVisibilityBulkPatch('date_visibility', 'show')).toEqual({ date_visibility: 'show' })
    expect(buildVisibilityBulkPatch('time_visibility', 'hide')).toEqual({ time_visibility: 'hide' })
    expect(buildVisibilityBulkPatch('date_visibility', 'inherit')).toEqual({ date_visibility: 'inherit', time_visibility: 'inherit' })
    expect(buildVisibilityBulkPatch('date_visibility', 'show')).not.toHaveProperty('workflow_state')
  })

  test('milestone date visibility follows its override or the report date setting', () => {
    expect(resolvesVisible('inherit', false)).toBe(false)
    expect(resolvesVisible('show', false)).toBe(true)
    expect(resolvesVisible('hide', true)).toBe(false)
  })

  test('owner timing remains available independently of public visibility settings', () => {
    const item = update('one', { created_at: '2026-12-27T10:00:00Z', completed_at: '2026-12-26', completed_time: '14:35:00', published_at: '2026-12-27T12:20:00Z', date_visibility: 'hide', time_visibility: 'hide' })
    expect(ownerUpdateTimestamps(item)).toEqual({ created_at: item.created_at, completed_at: item.completed_at, completed_time: item.completed_time, published_at: item.published_at })
  })
})

describe('control authentication screen state', () => {
  test('shows a neutral loading screen while session restoration is unresolved', () => {
    expect(controlScreen('/control', 'resolving')).toBe('loading')
    expect(controlScreen('/control/updates', 'resolving')).toBe('loading')
  })

  test('shows login for signed-out or non-owner sessions', () => {
    expect(controlScreen('/control', 'signed_out')).toBe('login')
    expect(controlScreen('/control/preview', 'denied')).toBe('login')
  })

  test('preserves owner access while navigating control routes and returns login after expiry', () => {
    expect(controlScreen('/control', 'owner')).toBe('control')
    expect(controlScreen('/control/updates', 'owner')).toBe('control')
    expect(controlScreen('/control/preview', 'owner')).toBe('preview')
    expect(controlScreen('/control/preview', 'signed_out')).toBe('login')
  })
})
