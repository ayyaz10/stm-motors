export const REPORT_CATEGORIES = [
  'Customer Experience',
  'Security & Reliability',
  'Staff Operations',
  'Mechanic Operations',
  'Monitoring',
  'Platform Improvements',
  'Payments',
] as const

export type ImportStatus = 'completed' | 'in_progress' | 'next' | 'waiting'
export type ImportSource = 'Manual' | 'Historical' | 'Automated' | 'Unclassified'
export type ImportVisibility = 'inherit' | 'show' | 'hide'
export type ImportDeploymentStatus = 'local' | 'in_development' | 'ready_for_deployment' | 'deployed' | 'live_verified'
export type ImportUpdate = {
  title: string
  summary: string
  why_it_matters: string
  category: typeof REPORT_CATEGORIES[number]
  status: ImportStatus
  completed_date?: string
  completed_time?: string
  highlight?: boolean
  featured?: boolean
  display_order?: number
  date_visibility?: ImportVisibility
  time_visibility?: ImportVisibility
  deployment_status?: ImportDeploymentStatus
  source?: ImportSource
  notes?: string
  external_event_id?: string
}

export type ImportIssue = { update: number | null; message: string }
export type ValidationResult = { updates: ImportUpdate[]; issues: ImportIssue[]; inputCount: number }

const statuses: ImportStatus[] = ['completed', 'in_progress', 'next', 'waiting']
const sources: ImportSource[] = ['Manual', 'Historical', 'Automated', 'Unclassified']
const visibilities: ImportVisibility[] = ['inherit', 'show', 'hide']
const deploymentStatuses: ImportDeploymentStatus[] = ['local', 'in_development', 'ready_for_deployment', 'deployed', 'live_verified']
const fields = new Set([
  'title', 'summary', 'why_it_matters', 'category', 'status', 'completed_date', 'completed_time',
  'highlight', 'featured', 'display_order', 'date_visibility', 'time_visibility', 'deployment_status', 'source', 'notes', 'external_event_id',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const [, year, month, day] = match
  const parsed = new Date(0)
  parsed.setUTCHours(0, 0, 0, 0)
  parsed.setUTCFullYear(Number(year), Number(month) - 1, Number(day))
  return parsed.getUTCFullYear() === Number(year) && parsed.getUTCMonth() === Number(month) - 1 && parsed.getUTCDate() === Number(day)
}

function validTime(value: string): boolean {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value)
  return Boolean(match && Number(match[1]) < 24 && Number(match[2]) < 60 && Number(match[3] ?? '0') < 60)
}

export function validateImportJson(text: string): ValidationResult {
  if (text.length > 400_000) return { updates: [], issues: [{ update: null, message: 'This paste is too large. Import up to 100 updates at a time.' }], inputCount: 0 }
  let value: unknown
  try { value = JSON.parse(text) } catch { return { updates: [], issues: [{ update: null, message: 'The JSON format is not valid.' }], inputCount: 0 } }
  if (!isRecord(value)) return { updates: [], issues: [{ update: null, message: 'The JSON must start with an object containing an updates list.' }], inputCount: 0 }
  if (!Array.isArray(value.updates)) return { updates: [], issues: [{ update: null, message: 'Add an updates list using an array.' }], inputCount: 0 }
  const issues: ImportIssue[] = []
  const updates: ImportUpdate[] = []
  const eventIds = new Set<string>()
  for (const key of Object.keys(value)) if (key !== 'updates') issues.push({ update: null, message: `“${key}” is not supported at the top level.` })
  if (value.updates.length > 100) issues.push({ update: null, message: 'Import up to 100 updates at a time.' })
  value.updates.forEach((candidate, index) => {
    const row = index + 1
    const issue = (message: string) => issues.push({ update: row, message })
    if (!isRecord(candidate)) { issue('Each update must be an object.'); return }
    for (const key of Object.keys(candidate)) if (!fields.has(key)) issue(`“${key}” is not a supported field.`)
    for (const key of ['title', 'summary', 'why_it_matters', 'category', 'status']) {
      if (typeof candidate[key] !== 'string' || !candidate[key].trim()) issue(`${key.replaceAll('_', ' ')} is required.`)
    }
    for (const [key, max] of [['title', 140], ['summary', 500], ['why_it_matters', 500], ['notes', 2000], ['external_event_id', 120]] as const) {
      const field = candidate[key]
      if (field !== undefined && typeof field === 'string' && field.length > max) issue(`${key.replaceAll('_', ' ')} must be ${max} characters or fewer.`)
      else if (field !== undefined && typeof field !== 'string') issue(`${key.replaceAll('_', ' ')} must be text.`)
    }
    if (typeof candidate.category === 'string' && !REPORT_CATEGORIES.includes(candidate.category as typeof REPORT_CATEGORIES[number])) issue(`Category “${candidate.category}” is not recognised.`)
    if (typeof candidate.status === 'string' && !statuses.includes(candidate.status as ImportStatus)) issue(`Status “${candidate.status}” is not recognised.`)
    if (candidate.completed_date !== undefined && (typeof candidate.completed_date !== 'string' || !validDate(candidate.completed_date))) issue('Completion date must be a real date in YYYY-MM-DD format.')
    if (candidate.completed_time !== undefined && (typeof candidate.completed_time !== 'string' || !validTime(candidate.completed_time))) issue('Completion time must be a valid time in HH:MM or HH:MM:SS format.')
    if (candidate.status !== 'completed' && (candidate.completed_date !== undefined || candidate.completed_time !== undefined)) issue('Completion date and time can only be added to a completed update.')
    for (const key of ['highlight', 'featured'] as const) if (candidate[key] !== undefined && typeof candidate[key] !== 'boolean') issue(`${key} must be true or false.`)
    if (candidate.highlight !== undefined && candidate.featured !== undefined && candidate.highlight !== candidate.featured) issue('Highlight and featured must use the same value when both are provided.')
    if (candidate.display_order !== undefined && (!Number.isInteger(candidate.display_order) || Number(candidate.display_order) < 0 || Number(candidate.display_order) > 2147483647)) issue('Display order must be a whole number of 0 or higher.')
    for (const key of ['date_visibility', 'time_visibility'] as const) if (candidate[key] !== undefined && (typeof candidate[key] !== 'string' || !visibilities.includes(candidate[key] as ImportVisibility))) issue(`${key.replaceAll('_', ' ')} must be inherit, show, or hide.`)
    if (candidate.deployment_status !== undefined && (typeof candidate.deployment_status !== 'string' || !deploymentStatuses.includes(candidate.deployment_status as ImportDeploymentStatus))) issue('Deployment status must be local, in_development, ready_for_deployment, deployed, or live_verified.')
    if (candidate.source !== undefined && (typeof candidate.source !== 'string' || !sources.includes(candidate.source as ImportSource))) issue('Source must be Manual, Historical, Automated, or Unclassified.')
    if (typeof candidate.external_event_id === 'string') {
      const eventId = candidate.external_event_id.trim()
      if (eventId.length < 3) issue('External event ID must be at least 3 characters.')
      if (eventId.startsWith('reports-test-')) issue('Test event IDs cannot be imported.')
      if (eventIds.has(eventId)) issue(`External event ID “${eventId}” appears more than once.`)
      eventIds.add(eventId)
    }
    if (candidate.status === 'completed' && candidate.completed_time !== undefined && candidate.completed_date === undefined) issue('Add a completion date when a completion time is provided.')
    if (!issues.some(item => item.update === row)) {
      const source = (candidate.source as ImportSource | undefined) ?? 'Manual'
      updates.push({
        title: (candidate.title as string).trim(), summary: (candidate.summary as string).trim(), why_it_matters: (candidate.why_it_matters as string).trim(),
        category: candidate.category as ImportUpdate['category'], status: candidate.status as ImportStatus,
        completed_date: candidate.completed_date as string | undefined, completed_time: candidate.completed_time as string | undefined,
        highlight: Boolean(candidate.highlight ?? candidate.featured ?? false), featured: Boolean(candidate.featured ?? candidate.highlight ?? false),
        display_order: candidate.display_order as number | undefined, date_visibility: (candidate.date_visibility as ImportVisibility | undefined) ?? 'inherit',
        time_visibility: (candidate.time_visibility as ImportVisibility | undefined) ?? 'inherit', source,
        deployment_status: (candidate.deployment_status as ImportDeploymentStatus | undefined) ?? 'local',
        notes: (candidate.notes as string | undefined)?.trim() ?? '', external_event_id: (candidate.external_event_id as string | undefined)?.trim(),
      })
    }
  })
  if (value.updates.length === 0) issues.push({ update: null, message: 'Add at least one update before continuing.' })
  return { updates, issues, inputCount: value.updates.length }
}

export const importExample = JSON.stringify({ updates: [{ title: 'Automated service pricing', summary: 'A more consistent pricing system is being prepared for labour, parts and vehicle-specific services.', why_it_matters: 'This will make customer pricing easier to manage as STM Motors grows.', category: 'Platform Improvements', status: 'next', deployment_status: 'local' }] }, null, 2)
