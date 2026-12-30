import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { BulkWorkflowActions, ControlShell, ProductDeploymentControl, RowWorkflowActions, ToastViewport, UpdateStateLabels, UpdateVisibilityControls, type ReportToast } from './control-shell'
import type { EditableUpdate } from './control-model'

const workflowUpdate = (id: string, workflow_state: EditableUpdate['workflow_state'], source_type: EditableUpdate['source_type'] = 'manual'): EditableUpdate => ({
  id, title: `Update ${id}`, summary: 'Summary', why_it_matters: '', internal_notes: '', category: 'Platform Improvements', status: 'in_progress', workflow_state,
  visibility: 'management', featured: false, display_order: 1, created_at: '2026-12-27T10:00:00Z', completed_at: null, completed_time: null,
  published_at: null, date_visibility: 'inherit', time_visibility: 'inherit', deployment_status: 'local', source_type,
})

describe('Reports owner dashboard shell', () => {
  test('shows the labelled dashboard navigation and reports brand', () => {
    render(<ControlShell path="/control" navigate={jest.fn()} signOut={jest.fn()} dirty={false} accent="#315b50"><main>Dashboard</main></ControlShell>)

    expect(screen.getByText('STM Motors')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Reports navigation' })).toBeInTheDocument()
    for (const label of ['Overview / Reporting', 'Updates', 'Import Updates', 'Milestones', 'Waiting / Blockers', 'Settings', 'Sign out']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'Preview' })).toBeInTheDocument()
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
  })

  test('navigates to preview without a full-page link and shows dirty settings', () => {
    const navigate = jest.fn()
    const { container } = render(<ControlShell path="/control" navigate={navigate} signOut={jest.fn()} dirty accent="#843d32"><main>Dashboard</main></ControlShell>)

    fireEvent.click(screen.getByRole('link', { name: 'Preview' }))
    expect(navigate).toHaveBeenCalledWith('/control/preview')
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(container.querySelector('.control-app-shell')).toHaveStyle({ '--accent': '#843d32' })
  })

  test('mobile navigation opens and closes with labelled controls', () => {
    const navigate = jest.fn()
    render(<ControlShell path="/control" navigate={navigate} signOut={jest.fn()} dirty={false} accent="#315b50"><main>Dashboard</main></ControlShell>)

    const open = screen.getByRole('button', { name: 'Open navigation' })
    fireEvent.click(open)
    expect(screen.getByRole('button', { name: 'Close navigation' })).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('link', { name: 'Milestones' }))
    expect(navigate).toHaveBeenCalledWith('/control#milestones')
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'false')
  })

  test('keeps work status separate from publication state', () => {
    render(<UpdateStateLabels workStatus="Completed" publicationState="Pending approval" workStatusKey="completed" publicationStateKey="pending_approval"/>)

    expect(screen.getByText('Completed')).toHaveClass('work-status', 'completed')
    expect(screen.getByText('Pending approval')).toHaveClass('publication-state', 'pending_approval')
  })

  test('row actions use exact workflow labels and accessible tooltips', () => {
    const onAction = jest.fn()
    render(<RowWorkflowActions update={workflowUpdate('draft', 'draft')} onAction={onAction}/> )

    const submit = screen.getByRole('button', { name: 'Submit for approval Update draft' })
    expect(submit).toHaveTextContent('Submit for approval')
    expect(submit).toHaveAttribute('title', 'Submit for approval')
    expect(screen.getByRole('button', { name: 'Archive Update draft' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve Update draft' })).not.toBeInTheDocument()
  })

  test('per-update date and time controls expose each current state and save selection', () => {
    const onChange = jest.fn()
    render(<UpdateVisibilityControls title="Release update" date="inherit" time="hide" onChange={onChange}/> )

    const date = screen.getByRole('combobox', { name: 'Date visibility for Release update' })
    const time = screen.getByRole('combobox', { name: 'Time visibility for Release update' })
    expect(date).toHaveValue('inherit')
    expect(date).toHaveAttribute('title', 'Follow report date setting')
    expect(time).toHaveValue('hide')
    expect(time).toHaveAttribute('title', "Hide this update's time")
    expect(within(date).getByRole('option', { name: 'Show' })).toHaveAttribute('title', "Show this update's date")

    fireEvent.change(date, { target: { value: 'show' } })
    fireEvent.change(time, { target: { value: 'inherit' } })
    expect(onChange).toHaveBeenNthCalledWith(1, 'date_visibility', 'show')
    expect(onChange).toHaveBeenNthCalledWith(2, 'time_visibility', 'inherit')
  })

  test('mixed selection shows every eligible bulk workflow action with accurate counts', () => {
    const onAction = jest.fn()
    render(<BulkWorkflowActions updates={[
      workflowUpdate('draft', 'draft'), workflowUpdate('pending', 'pending_approval'), workflowUpdate('approved', 'approved'),
      workflowUpdate('published', 'published'), workflowUpdate('archived', 'archived'), workflowUpdate('test', 'draft', 'test'),
    ]} disabled={false} onAction={onAction}/> )

    expect(screen.getByText('Submit for approval (1)')).toBeInTheDocument()
    expect(screen.getByText('Approve (1)')).toBeInTheDocument()
    expect(screen.getByText('Return for editing (2)')).toBeInTheDocument()
    expect(screen.getByText('Publish (1)')).toBeInTheDocument()
    expect(screen.getByText('Unpublish (1)')).toBeInTheDocument()
    expect(screen.getByText('Archive (4)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Publish 1 eligible update; 5 selected updates are not ready/ })).toHaveAttribute('title', expect.stringContaining('5 selected updates'))
    expect(screen.getByText('Each action changes eligible updates only.')).toBeInTheDocument()
  })

  test('Test rows do not receive standard publication actions', () => {
    render(<RowWorkflowActions update={workflowUpdate('test', 'approved', 'test')} onAction={jest.fn()}/> )
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Archive/ })).not.toBeInTheDocument()
  })

  test('product status control is accessible and offers each supported value with a tooltip', () => {
    const onChange = jest.fn()
    render(<ProductDeploymentControl title="Published update" value="ready_for_deployment" onChange={onChange}/> )

    const control = screen.getByRole('combobox', { name: 'Product status for Published update' })
    expect(control).toHaveValue('ready_for_deployment')
    expect(control).toHaveAttribute('title', 'Implementation is complete and ready to release.')
    expect(within(control).getAllByRole('option')).toHaveLength(5)
    fireEvent.change(control, { target: { value: 'deployed' } })
    expect(onChange).toHaveBeenCalledWith('deployed')
  })
})

describe('Reports toast notifications', () => {
  const success: ReportToast = { id: 1, message: 'Report settings saved', kind: 'success' }

  afterEach(() => jest.useRealTimers())

  test('dismiss button removes its notification immediately', () => {
    const dismiss = jest.fn()
    render(<ToastViewport toasts={[success]} dismiss={dismiss}/>)

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification: Report settings saved' }))
    expect(dismiss).toHaveBeenCalledWith(1)
  })

  test('renders multiple notices and supports automatic expiry', () => {
    jest.useFakeTimers()
    const dismiss = jest.fn()
    const view = render(<ToastViewport toasts={[success, { id: 2, message: 'Could not save settings', kind: 'error' }]} dismiss={dismiss}/>)
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save settings')

    act(() => jest.advanceTimersByTime(4500))
    expect(dismiss).toHaveBeenCalledWith(1)
    expect(dismiss).toHaveBeenCalledWith(2)
    view.unmount()
  })
})
