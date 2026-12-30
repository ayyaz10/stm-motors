import { saveIndividualVisibility } from './visibility-save'
import type { EditableUpdate } from './control-model'

const update: EditableUpdate = {
  id: 'update-1', title: 'Published update', summary: 'Summary', why_it_matters: '', internal_notes: '', category: 'Platform',
  status: 'completed', workflow_state: 'published', visibility: 'management', featured: true, display_order: 1,
  created_at: '2026-12-27T10:00:00Z', completed_at: '2026-12-27', completed_time: '14:35:00', published_at: '2026-12-27T11:00:00Z',
  date_visibility: 'inherit', time_visibility: 'hide', deployment_status: 'local', source_type: 'manual',
}

describe('individual update visibility persistence', () => {
  test('applies the new setting immediately and reports a successful date save', async () => {
    const apply = jest.fn()
    const notify = jest.fn()
    const persist = jest.fn().mockResolvedValue({ error: null })

    await saveIndividualVisibility(update, 'date_visibility', 'hide', { apply, notify, persist })

    expect(apply).toHaveBeenNthCalledWith(1, 'update-1', 'date_visibility', 'hide')
    expect(persist).toHaveBeenCalledWith('update-1', 'date_visibility', 'hide')
    expect(notify).toHaveBeenCalledWith('Date visibility updated.', 'success')
  })

  test('rolls back a failed time save and reports an error', async () => {
    const apply = jest.fn()
    const notify = jest.fn()
    const persist = jest.fn().mockResolvedValue({ error: { message: 'Write denied' } })

    await saveIndividualVisibility(update, 'time_visibility', 'show', { apply, notify, persist })

    expect(apply).toHaveBeenNthCalledWith(1, 'update-1', 'time_visibility', 'show')
    expect(apply).toHaveBeenNthCalledWith(2, 'update-1', 'time_visibility', 'hide')
    expect(notify).toHaveBeenCalledWith('Could not update time visibility. Write denied', 'error')
  })

  test('does not persist an unchanged setting', async () => {
    const apply = jest.fn()
    const notify = jest.fn()
    const persist = jest.fn()

    await saveIndividualVisibility(update, 'time_visibility', 'hide', { apply, notify, persist })

    expect(apply).not.toHaveBeenCalled()
    expect(persist).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })
})
