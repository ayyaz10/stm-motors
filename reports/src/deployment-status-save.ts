import type { EditableUpdate, ProductDeploymentStatus } from './control-model'

export async function saveIndividualDeploymentStatus(update: EditableUpdate, value: ProductDeploymentStatus, options: {
  persist: (id: string, value: ProductDeploymentStatus) => Promise<{ error: { message?: string } | null }>
  apply: (id: string, value: ProductDeploymentStatus) => void
  notify: (message: string, kind: 'success' | 'error') => void
}): Promise<boolean> {
  const previous = update.deployment_status ?? 'local'
  if (previous === value || update.source_type === 'test') return false
  options.apply(update.id, value)
  try {
    const { error } = await options.persist(update.id, value)
    if (error) {
      options.apply(update.id, previous)
      options.notify(`Could not update product status. ${error.message ?? 'Please try again.'}`, 'error')
      return false
    }
    options.notify('Product status updated.', 'success')
    return true
  } catch (error) {
    options.apply(update.id, previous)
    const detail = error instanceof Error ? error.message : 'Please try again.'
    options.notify(`Could not update product status. ${detail}`, 'error')
    return false
  }
}
