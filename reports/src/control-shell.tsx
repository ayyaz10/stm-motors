import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { BarChart3, CircleHelp, FileJson, Flag, LayoutDashboard, LogOut, Menu, MonitorPlay, Settings2, X } from 'lucide-react'
import { canApplyUpdateAction, eligibleActionCounts, productDeploymentStatuses, workflowActionLabel, workflowActions, type DateTimeVisibility, type EditableUpdate, type ProductDeploymentStatus, type UpdateAction, type VisibilityField } from './control-model'
import { readableForeground } from './accent-contrast'

export type ReportToast = { id: number; message: string; kind: 'success' | 'error' | 'info' }

export function UpdateStateLabels({ workStatus, publicationState, workStatusKey, publicationStateKey }: { workStatus: string; publicationState: string; workStatusKey: string; publicationStateKey: string }) {
  return <span className="update-state-pair"><span className={`work-status ${workStatusKey}`}>{workStatus}</span><span aria-hidden="true">·</span><span className={`publication-state ${publicationStateKey}`}>{publicationState}</span></span>
}

const visibilityOptions: { value: DateTimeVisibility; label: string; tooltip: (kind: 'date' | 'time') => string }[] = [
  { value: 'inherit', label: 'Inherit', tooltip: kind => `Follow report ${kind} setting` },
  { value: 'show', label: 'Show', tooltip: kind => `Show this update's ${kind}` },
  { value: 'hide', label: 'Hide', tooltip: kind => `Hide this update's ${kind}` },
]

export function UpdateVisibilityControls({ title, date, time, disabled, onChange }: {
  title: string
  date: DateTimeVisibility
  time: DateTimeVisibility
  disabled?: boolean
  onChange: (field: VisibilityField, value: DateTimeVisibility) => void
}) {
  const control = (kind: 'date' | 'time', field: VisibilityField, value: DateTimeVisibility) => {
    const current = visibilityOptions.find(option => option.value === value) ?? visibilityOptions[0]
    return <label className="row-visibility-control" key={field}>
      <span>{kind === 'date' ? 'Date' : 'Time'}</span>
      <select aria-label={`${kind === 'date' ? 'Date' : 'Time'} visibility for ${title}`} title={current.tooltip(kind)} value={value} disabled={disabled} onChange={event => onChange(field, event.target.value as DateTimeVisibility)}>
        {visibilityOptions.map(option => <option key={option.value} value={option.value} title={option.tooltip(kind)}>{option.label}</option>)}
      </select>
    </label>
  }

  return <div className="row-visibility-controls" aria-label={`Public date and time visibility for ${title}`}>
    {control('date', 'date_visibility', date)}
    {control('time', 'time_visibility', time)}
  </div>
}

export function ProductDeploymentControl({ title, value, disabled, onChange }: {
  title: string
  value: ProductDeploymentStatus
  disabled?: boolean
  onChange: (value: ProductDeploymentStatus) => void
}) {
  const current = productDeploymentStatuses.find(status => status.value === value) ?? productDeploymentStatuses[0]
  return <label className="product-status-control" title={current.tooltip}>
    <span>Product status</span>
    <select aria-label={`Product status for ${title}`} title={current.tooltip} value={value} disabled={disabled} onChange={event => onChange(event.target.value as ProductDeploymentStatus)}>
      {productDeploymentStatuses.map(status => <option key={status.value} value={status.value} title={status.tooltip}>{status.label}</option>)}
    </select>
  </label>
}

export function RowWorkflowActions({ update, onAction }: { update: EditableUpdate; onAction: (action: UpdateAction) => void }) {
  return <>{workflowActions.filter(action => canApplyUpdateAction(update, action)).map(action => <button key={action} className={`text-action ${action === 'archive' ? 'danger' : ''}`} type="button" title={workflowActionLabel(action)} aria-label={`${workflowActionLabel(action)} ${update.title}`} onClick={() => onAction(action)}>{workflowActionLabel(action)}</button>)}</>
}

export function BulkWorkflowActions({ updates, disabled, onAction }: { updates: EditableUpdate[]; disabled: boolean; onAction: (action: UpdateAction) => void }) {
  return <>{eligibleActionCounts(updates).map(({ action, count }) => {
    const skipped = updates.length - count
    const explanation = `${workflowActionLabel(action)} ${count} eligible update${count === 1 ? '' : 's'}${skipped ? `; ${skipped} selected update${skipped === 1 ? ' is' : 's are'} not ready and will stay unchanged` : ''}`
    return <button key={action} className={`text-action ${action === 'archive' ? 'danger' : ''}`} type="button" disabled={disabled} aria-label={explanation} title={explanation} onClick={() => onAction(action)}>{workflowActionLabel(action)} ({count})</button>
  })}{updates.length > 0 && <span className="bulk-action-note">Each action changes eligible updates only.</span>}</>
}

const navigation = [
  { label: 'Overview / Reporting', href: '/control', icon: LayoutDashboard, section: '' },
  { label: 'Updates', href: '/control#updates', icon: BarChart3, section: 'updates' },
  { label: 'Import Updates', href: '/control/import-updates', icon: FileJson, section: '' },
  { label: 'Preview', href: '/control/preview', icon: MonitorPlay, section: '' },
  { label: 'Milestones', href: '/control#milestones', icon: Flag, section: 'milestones' },
  { label: 'Waiting / Blockers', href: '/control#waiting', icon: CircleHelp, section: 'waiting' },
  { label: 'Settings', href: '/control#settings', icon: Settings2, section: 'settings' },
]

export function ControlShell({ path, navigate, signOut, dirty, accent, children }: {
  path: string
  navigate: (href: string) => void
  signOut: () => void
  dirty: boolean
  accent: string
  children: ReactNode
}) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const activeSection = path.includes('#') ? path.split('#')[1] : ''
  const activePath = path.split('#')[0]
  const link = (href: string, label: string, icon: typeof LayoutDashboard, section = '') => {
    const Icon = icon
    const selected = section ? activeSection === section || (section === 'updates' && activePath === '/control/updates') : activePath === href
    return <a key={label} href={href} className={selected ? 'control-nav-link active' : 'control-nav-link'} aria-current={selected ? 'page' : undefined} onClick={event => { event.preventDefault(); setMobileOpen(false); navigate(href) }}><Icon size={17}/><span>{label}</span></a>
  }

  return <div className="control-app-shell" style={{ '--accent': accent, '--accent-ink': readableForeground(accent) } as CSSProperties}>
    <button className="mobile-menu-button" type="button" title={mobileOpen ? 'Close navigation' : 'Open navigation'} aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileOpen} onClick={() => setMobileOpen(value => !value)}>{mobileOpen ? <X size={20} aria-hidden="true"/> : <Menu size={20} aria-hidden="true"/>}</button>
    {mobileOpen && <button className="sidebar-scrim" aria-label="Close navigation overlay" onClick={() => setMobileOpen(false)}/>}
    <aside className={`control-sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Reports navigation">
      <a className="sidebar-brand" href="/control" onClick={event => { event.preventDefault(); setMobileOpen(false); navigate('/control') }}><span className="brand-mark">S</span><span><b>STM Motors</b><small>DEV REPORT</small></span></a>
      <div className="sidebar-caption">WORKSPACE</div>
      <nav aria-label="Reports navigation">{navigation.map(item => link(item.href, item.label, item.icon, item.section))}</nav>
      <div className="sidebar-bottom">
        {dirty && <span className="sidebar-unsaved" role="status">Unsaved settings changes</span>}
        <button className="control-nav-link signout-link" type="button" onClick={signOut}><LogOut size={17}/><span>Sign out</span></button>
      </div>
    </aside>
    <div className="control-workspace">
      <header className="control-header">
        <div className="header-context"><span className="header-context-title">STM Motors Dev Report</span><span className="header-context-subtitle">Private owner workspace</span></div>
        {dirty && <span className="unsaved-pill">Unsaved changes</span>}
        <div className="control-head-right">
          <button className="outline small" onClick={() => navigate('/control/preview')}><MonitorPlay size={14}/> Preview</button>
          <button className="outline small" onClick={() => navigate('/')}><span>Published report</span></button>
        </div>
      </header>
      {children}
    </div>
  </div>
}

export function ToastViewport({ toasts, dismiss }: { toasts: ReportToast[]; dismiss: (id: number) => void }) {
  useEffect(() => {
    const timers = toasts.map(toast => window.setTimeout(() => dismiss(toast.id), 4500))
    return () => timers.forEach(window.clearTimeout)
  }, [toasts, dismiss])
  return <div className="toast-viewport" aria-live="polite" aria-label="Notifications">
    {toasts.map(toast => <div className={`report-toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'} key={toast.id}>
      <span className="toast-mark" aria-hidden="true">{toast.kind === 'success' ? '✓' : toast.kind === 'error' ? '!' : 'i'}</span>
      <span>{toast.message}</span>
      <button type="button" title="Dismiss notification" aria-label={`Dismiss notification: ${toast.message}`} onClick={() => dismiss(toast.id)}>×</button>
    </div>)}
  </div>
}
