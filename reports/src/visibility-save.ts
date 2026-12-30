import type { DateTimeVisibility, EditableUpdate, VisibilityField } from './control-model'

type VisibilityNoticeKind = 'success' | 'error'

export async function saveIndividualVisibility(update: EditableUpdate, field: VisibilityField, value: DateTimeVisibility, options: {
  persist: (id: string, field: VisibilityField, value: DateTimeVisibility) => Promise<{ error: { message?: string } | null }>
  apply: (id: string, field: VisibilityField, value: DateTimeVisibility) => void
  notify: (message: string, kind: VisibilityNoticeKind) => void
}): Promise<boolean> {
  if (update[field] === value) return false

  const previous = update[field]
  const label = field === 'date_visibility' ? 'Date' : 'Time'
  options.apply(update.id, field, value)

  try {
    const { error } = await options.persist(update.id, field, value)
    if (error) {
      options.apply(update.id, field, previous)
      options.notify(`Could not update ${label.toLowerCase()} visibility. ${error.message ?? 'Please try again.'}`, 'error')
      return false
    }
    options.notify(`${label} visibility updated.`, 'success')
    return true
  } catch (error) {
    options.apply(update.id, field, previous)
    const detail = error instanceof Error ? error.message : 'Please try again.'
    options.notify(`Could not update ${label.toLowerCase()} visibility. ${detail}`, 'error')
    return false
  }
}
