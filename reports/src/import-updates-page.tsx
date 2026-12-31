import { useMemo, useRef, useState } from 'react'
import { Clipboard, FileCheck2, RotateCcw } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { importExample, validateImportJson, type ImportUpdate, type ValidationResult } from './import-updates'
import { productDeploymentStatuses } from './control-model'

type Props = {
  client: SupabaseClient
  existingEventIds: string[]
  onImported: () => Promise<void>
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void
  onReviewDrafts: () => void
}

export function ImportUpdatesPage({ client, existingEventIds, onImported, onToast, onReviewDrafts }: Props) {
  const [json, setJson] = useState('')
  const [validation, setValidation] = useState<ValidationResult | null>(null)
  const [duplicates, setDuplicates] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const importInProgress = useRef(false)
  const [result, setResult] = useState<{ imported: number; skipped: number } | null>(null)
  const existingIds = useMemo(() => new Set(existingEventIds), [existingEventIds])
  const validUpdates = validation && validation.issues.length === 0 ? validation.updates : []
  const newUpdates = validUpdates.filter(update => !update.external_event_id || !duplicates.has(update.external_event_id))
  const attentionCount = validation?.issues.some(issue => issue.update === null) ? validation.inputCount : (validation?.inputCount ?? 0) - (validation?.updates.length ?? 0)
  const validationHeading = !validation ? '' : validation.issues.length
    ? validation.inputCount === 0 ? 'The JSON needs attention' : `${validation.updates.length} ${validation.updates.length === 1 ? 'update' : 'updates'} ready · ${attentionCount} ${attentionCount === 1 ? 'update needs' : 'updates need'} attention`
    : `${validation.updates.length} ${validation.updates.length === 1 ? 'update' : 'updates'} ready`

  const validate = () => {
    const checked = validateImportJson(json)
    setValidation(checked)
    setDuplicates(new Set())
    setResult(null)
    if (checked.issues.length) {
      onToast('The JSON could not be validated.', 'error')
      return
    }
    const matched = checked.updates.filter(item => item.external_event_id && existingIds.has(item.external_event_id)).map(item => item.external_event_id as string)
    setDuplicates(new Set(matched))
    onToast(matched.length ? 'JSON validated. Existing event IDs will be skipped.' : 'JSON validated successfully.', 'success')
  }

  const copyExample = async () => {
    try {
      await navigator.clipboard.writeText(importExample)
      onToast('Example copied.', 'success')
    } catch {
      setJson(importExample)
      setValidation(null)
      onToast('The example is ready in the editor.', 'info')
    }
  }

  const clear = () => { setJson(''); setValidation(null); setDuplicates(new Set()); setResult(null) }

  const importDrafts = async () => {
    if (importInProgress.current || !newUpdates.length || validation?.issues.length) return
    importInProgress.current = true
    setBusy(true)
    const payload = newUpdates.map(update => ({
      title: update.title, summary: update.summary, why_it_matters: update.why_it_matters,
      category: update.category, status: update.status,
      ...(update.completed_date ? { completed_date: update.completed_date } : {}),
      ...(update.completed_time ? { completed_time: update.completed_time } : {}),
      featured: update.featured, ...(update.display_order !== undefined ? { display_order: update.display_order } : {}),
      date_visibility: update.date_visibility, time_visibility: update.time_visibility,
      deployment_status: update.deployment_status ?? 'local',
      source: update.source, notes: update.notes ?? '', ...(update.external_event_id ? { external_event_id: update.external_event_id } : {}),
    }))
    try {
      const { data, error } = await client.rpc('import_reporting_updates', { payload })
      if (error) {
        onToast(importErrorMessage(error.code), 'error')
        return
      }
      if (!data || typeof data.imported !== 'number') {
        onToast('The import response was incomplete. Please retry; if the issue continues, contact your Reports administrator.', 'error')
        return
      }
      const imported = data.imported as number
      const skipped = (data.skipped as number | undefined ?? 0) + duplicates.size
      setResult({ imported, skipped })
      onToast(imported ? `${imported} ${imported === 1 ? 'update' : 'updates'} imported as drafts.` : 'No updates were imported. Duplicate event IDs were skipped.', imported ? 'success' : 'info')
      try { await onImported() } catch { onToast('The import completed, but the updates list could not be refreshed.', 'info') }
    } catch {
      onToast('The import could not be completed. Check your connection and retry; if the issue continues, contact your Reports administrator.', 'error')
    } finally {
      importInProgress.current = false
      setBusy(false)
    }
  }

  return <main className="page import-page">
    <header className="import-page-header"><div><p className="eyebrow">OWNER WORKSPACE</p><h1>Import updates</h1><p className="muted">Paste report updates here. We’ll check them before anything is added to your report.</p></div></header>
    <section className="import-editor-card" aria-labelledby="import-json-title">
      <div className="import-card-heading"><div><span className="eyebrow">STEP 1</span><h2 id="import-json-title">Paste your updates</h2></div><div className="import-tools"><button className="outline small" type="button" title="Copy a ready-to-use JSON example" onClick={()=>void copyExample()}><Clipboard size={15} aria-hidden="true"/> Copy example</button><button className="text-action" type="button" title="Clear the JSON editor" onClick={clear}><RotateCcw size={14} aria-hidden="true"/> Clear</button></div></div>
      <label className="import-json-label" htmlFor="import-json">Updates in JSON format</label>
      <textarea id="import-json" className="import-json-editor" spellCheck={false} value={json} onChange={event=>{setJson(event.target.value);setValidation(null);setResult(null)}} placeholder={'{\n  "updates": [\n    {\n      "title": "A new report update",\n      "summary": "What changed.",\n      "why_it_matters": "Why this matters.",\n      "category": "Platform Improvements",\n      "status": "next"\n    }\n  ]\n}'} aria-describedby="import-json-help" />
      <div className="import-editor-footer"><p id="import-json-help">Your updates will be added as private drafts for owner review.</p><button className="primary" type="button" title="Check the JSON before importing" disabled={!json.trim() || busy} onClick={validate}><FileCheck2 size={16} aria-hidden="true"/> Validate JSON</button></div>
    </section>

    {validation && <section className={`import-validation ${validation.issues.length ? 'has-issues' : 'is-valid'}`} aria-live="polite">
      <div><h2>{validationHeading}</h2>
        {validation.issues.length ? <ul>{validation.issues.map((issue,index)=><li key={`${issue.update}-${index}`}><b>{issue.update === null ? 'JSON' : `Update ${issue.update}`}</b><span>{issue.message}</span></li>)}</ul> : <p>All updates passed the checks. Review the preview before importing.</p>}
      </div>
    </section>}

    {validUpdates.length > 0 && <section className="import-preview-section"><div className="import-preview-heading"><div><span className="eyebrow">STEP 2</span><h2>Review the drafts</h2><p>These updates are not published. They will be added as Drafts for your review.</p></div><span className="import-count-pill">Import {newUpdates.length} {newUpdates.length === 1 ? 'update' : 'updates'}</span></div>
      {duplicates.size > 0 && <div className="import-duplicate-note" role="status"><b>{duplicates.size} duplicate {duplicates.size === 1 ? 'event ID' : 'event IDs'} will be skipped.</b><span>Existing updates are kept as they are. No published or archived content will be replaced.</span></div>}
      <div className="import-preview-grid">{validUpdates.map((update,index)=><ImportPreviewCard key={`${update.external_event_id ?? update.title}-${index}`} update={update} duplicate={Boolean(update.external_event_id && duplicates.has(update.external_event_id))}/>)}</div>
      <div className="import-action-bar">{result ? <><div className="import-result" role="status"><b>{result.imported} {result.imported === 1 ? 'update' : 'updates'} imported</b><span>{result.skipped ? `${result.skipped} duplicate ${result.skipped === 1 ? 'was' : 'were'} skipped.` : 'All added as drafts for review.'}</span></div><button className="primary" type="button" onClick={onReviewDrafts}>Review drafts</button></> : <><button className="outline" type="button" title="Return to the editor" onClick={()=>setValidation(null)}>Back to edit</button><button className="primary" type="button" disabled={!newUpdates.length || busy} onClick={()=>void importDrafts()}>{busy ? 'Importing…' : `Import ${newUpdates.length} ${newUpdates.length === 1 ? 'update' : 'updates'} as drafts`}</button></>}</div>
      <p className="import-safety-copy">All updates will remain Drafts. Duplicate event IDs are skipped, and the import is saved as one transaction.</p>
    </section>}
  </main>
}

function importErrorMessage(code?: string) {
  if (code === '42501') return 'Your Reports owner session could not be verified. Sign in again and retry.'
  if (code === '22023' || code === '23514') return 'The import was rejected. Review the update fields and try again.'
  return 'The import failed. Please retry; if the issue continues, contact your Reports administrator.'
}

function ImportPreviewCard({ update, duplicate }: { update: ImportUpdate; duplicate: boolean }) {
  const dateLabel = [update.completed_date, update.completed_time].filter(Boolean).join(' · ')
  return <article className={`update-card import-preview-card ${update.featured ? 'featured-card' : ''} ${duplicate ? 'is-duplicate' : ''}`}>
    <div className="public-card-labels">{update.featured && <span className="feature-label">HIGHLIGHT</span>}<span className="category-label">{update.category}</span><span className={`public-work-status ${update.status}`}>{update.status.replaceAll('_',' ')}</span></div>
    <h3>{update.title}</h3><p>{update.summary}</p><div className="why"><span>WHY IT MATTERS</span>{update.why_it_matters}</div>
    <div className="import-preview-meta"><span>Source: {update.source ?? 'Manual'}</span><span>{update.featured ? 'Highlight' : 'Normal'}</span><span>Product status: {productDeploymentStatuses.find(status => status.value === (update.deployment_status ?? 'local'))?.label ?? 'Local'}</span>{dateLabel && <span>{dateLabel}</span>}{duplicate && <strong>Duplicate · will skip</strong>}</div>
  </article>
}
