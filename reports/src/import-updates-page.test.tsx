import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ImportUpdatesPage } from './import-updates-page'

const json = JSON.stringify({ updates: [{ title: 'Pricing update', summary: 'A clear service price list is being prepared.', why_it_matters: 'It will help customers understand service costs.', category: 'Platform Improvements', status: 'next', deployment_status: 'ready_for_deployment', external_event_id: 'report-event-003' }] })

describe('Reports Import Updates page', () => {
  test('validates, previews drafts, skips known duplicates, imports and offers Review drafts', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: { imported: 1, skipped: 0, batch_id: 'batch-1' }, error: null })
    const client = { rpc } as unknown as SupabaseClient
    const onImported = jest.fn().mockResolvedValue(undefined)
    const onToast = jest.fn()
    const onReviewDrafts = jest.fn()
    render(<ImportUpdatesPage client={client} existingEventIds={['report-event-003']} onImported={onImported} onToast={onToast} onReviewDrafts={onReviewDrafts}/> )

    fireEvent.change(screen.getByLabelText('Updates in JSON format'), { target: { value: json } })
    fireEvent.click(screen.getByRole('button', { name: /Validate JSON/ }))
    expect(await screen.findByText(/1 update ready/)).toBeInTheDocument()
    expect(screen.getByText(/1 duplicate event ID will be skipped/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 0 updates as drafts' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Back to edit' }))
    expect(screen.queryByText('Review the drafts')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Validate JSON/ }))
    expect(await screen.findByText('Review the drafts')).toBeInTheDocument()
    expect(screen.getByText('Product status: Ready for Deployment')).toBeInTheDocument()

    // A fresh payload without a prior duplicate is imported through the owner-only RPC.
    fireEvent.change(screen.getByLabelText('Updates in JSON format'), { target: { value: json.replace('report-event-003', 'report-event-004') } })
    fireEvent.click(screen.getByRole('button', { name: /Validate JSON/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 update as drafts' }))
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('import_reporting_updates', { payload: [expect.objectContaining({ source: 'Manual', deployment_status: 'ready_for_deployment', external_event_id: 'report-event-004' })] }))
    expect(onImported).toHaveBeenCalledTimes(1)
    expect(onToast).toHaveBeenCalledWith('1 update imported as drafts.', 'success')
    fireEvent.click(screen.getByRole('button', { name: 'Review drafts' }))
    expect(onReviewDrafts).toHaveBeenCalledTimes(1)
  })

  test('shows field-specific validation errors and can clear the editor', async () => {
    const client = { rpc: jest.fn() } as unknown as SupabaseClient
    render(<ImportUpdatesPage client={client} existingEventIds={[]} onImported={jest.fn()} onToast={jest.fn()} onReviewDrafts={jest.fn()}/> )
    fireEvent.change(screen.getByLabelText('Updates in JSON format'), { target: { value: '{"updates":[{"title":"","status":"active"}]}' } })
    fireEvent.click(screen.getByRole('button', { name: /Validate JSON/ }))
    expect(await screen.findByText('title is required.')).toBeInTheDocument()
    expect(screen.getByText('title is required.').closest('li')).toHaveTextContent('Update 1')
    fireEvent.click(screen.getByRole('button', { name: /Clear/ }))
    expect(screen.getByLabelText('Updates in JSON format')).toHaveValue('')
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  test('copies the ready-to-use example and maps validation failures to a safe message', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const rpc = jest.fn().mockResolvedValue({ data: null, error: { code: '22023', message: 'unsupported import field; private SQL detail' } })
    const client = { rpc } as unknown as SupabaseClient
    const onToast = jest.fn()
    render(<ImportUpdatesPage client={client} existingEventIds={[]} onImported={jest.fn()} onToast={onToast} onReviewDrafts={jest.fn()}/> )
    fireEvent.click(screen.getByRole('button', { name: 'Copy example' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Automated service pricing')))
    expect(onToast).toHaveBeenCalledWith('Example copied.', 'success')

    fireEvent.change(screen.getByLabelText('Updates in JSON format'), { target: { value: json } })
    fireEvent.click(screen.getByRole('button', { name: /Validate JSON/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 update as drafts' }))
    await waitFor(() => expect(onToast).toHaveBeenCalledWith('The import was rejected. Review the update fields and try again.', 'error'))
    expect(onToast).not.toHaveBeenCalledWith(expect.stringContaining('private SQL detail'), 'error')
  })

  test('shows an owner-session message for authorization failures', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: null, error: { code: '42501', message: 'reporting owner access required' } })
    const client = { rpc } as unknown as SupabaseClient
    const onToast = jest.fn()
    render(<ImportUpdatesPage client={client} existingEventIds={[]} onImported={jest.fn()} onToast={onToast} onReviewDrafts={jest.fn()}/> )
    fireEvent.change(screen.getByLabelText('Updates in JSON format'), { target: { value: json } })
    fireEvent.click(screen.getByRole('button', { name: /Validate JSON/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 update as drafts' }))
    await waitFor(() => expect(onToast).toHaveBeenCalledWith('Your Reports owner session could not be verified. Sign in again and retry.', 'error'))
  })

  test('prevents duplicate RPC calls while one import is in progress', async () => {
    let resolveImport: (value: { data: { imported: number; skipped: number }; error: null }) => void = () => undefined
    const rpc = jest.fn().mockReturnValue(new Promise(resolve => { resolveImport = resolve }))
    const client = { rpc } as unknown as SupabaseClient
    render(<ImportUpdatesPage client={client} existingEventIds={[]} onImported={jest.fn()} onToast={jest.fn()} onReviewDrafts={jest.fn()}/> )
    fireEvent.change(screen.getByLabelText('Updates in JSON format'), { target: { value: json } })
    fireEvent.click(screen.getByRole('button', { name: /Validate JSON/ }))
    const importButton = await screen.findByRole('button', { name: 'Import 1 update as drafts' })
    fireEvent.click(importButton)
    fireEvent.click(importButton)
    expect(rpc).toHaveBeenCalledTimes(1)
    resolveImport({ data: { imported: 1, skipped: 0 }, error: null })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Review drafts' })).toBeInTheDocument())
  })
})
