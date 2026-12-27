import { act, fireEvent, render, screen } from '@testing-library/react'
import { ControlShell, ToastViewport, UpdateStateLabels, type ReportToast } from './control-shell'

describe('Reports owner dashboard shell', () => {
  test('shows the labelled dashboard navigation and reports brand', () => {
    render(<ControlShell path="/control" navigate={jest.fn()} signOut={jest.fn()} dirty={false} accent="#315b50"><main>Dashboard</main></ControlShell>)

    expect(screen.getByText('STM Motors')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Reports navigation' })).toBeInTheDocument()
    for (const label of ['Overview / Reporting', 'Updates', 'Milestones', 'Waiting / Blockers', 'Settings', 'Sign out']) {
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
