import { saveIndividualDeploymentStatus } from './deployment-status-save'
import type { EditableUpdate } from './control-model'

const update: EditableUpdate = {
  id: 'update-1', title: 'Published update', summary: 'Summary', why_it_matters: '', internal_notes: '', category: 'Platform',
  status: 'completed', workflow_state: 'published', visibility: 'management', featured: true, display_order: 1,
  created_at: '2026-12-27T10:00:00Z', completed_at: '2026-12-27', completed_time: '14:35:00', published_at: '2026-12-27T11:00:00Z',
  date_visibility: 'inherit', time_visibility: 'hide', deployment_status: 'local', source_type: 'manual',
}

describe('individual product deployment status persistence', () => {
  test('applies a change and reports success', async () => {
    const apply = jest.fn()
    const notify = jest.fn()
    const persist = jest.fn().mockResolvedValue({ error: null })

    await saveIndividualDeploymentStatus(update, 'deployed', { apply, notify, persist })

    expect(apply).toHaveBeenCalledWith('update-1', 'deployed')
    expect(persist).toHaveBeenCalledWith('update-1', 'deployed')
    expect(notify).toHaveBeenCalledWith('Product status updated.', 'success')
  })

  test('rolls back when persistence fails', async () => {
    const apply = jest.fn()
    const notify = jest.fn()
    const persist = jest.fn().mockResolvedValue({ error: { message: 'Write denied' } })

    await saveIndividualDeploymentStatus(update, 'live_verified', { apply, notify, persist })

    expect(apply).toHaveBeenNthCalledWith(1, 'update-1', 'live_verified')
    expect(apply).toHaveBeenNthCalledWith(2, 'update-1', 'local')
    expect(notify).toHaveBeenCalledWith('Could not update product status. Write denied', 'error')
  })

  test('does not allow Test records or unchanged values to be written', async () => {
    const persist = jest.fn()
    const options = { apply: jest.fn(), notify: jest.fn(), persist }

    await saveIndividualDeploymentStatus(update, 'local', options)
    await saveIndividualDeploymentStatus({ ...update, source_type: 'test' }, 'deployed', options)

    expect(persist).not.toHaveBeenCalled()
    expect(options.apply).not.toHaveBeenCalled()
  })
})
