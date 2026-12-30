import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { ArrowDown, ArrowUp, ArrowUpRight, Check, ChevronRight, CircleHelp, Clock3, LockKeyhole, Plus, ShieldCheck, Sparkles, X } from 'lucide-react'
import { calculateProgress, defaultPublicDisplayLimits, expandPublicItems, formatPublicTimestamp, hasPublicWaitingContent, isPubliclyEligibleUpdate, limitPublicItems, mapPublishedRows, normalisePublicDisplayLimits, selectPublicSectionItems, selectRecentPublicItems, selectTimelineItems, waitingDisplayLimit, type PublicDisplayLimit, type PublicDisplayLimits, type PublishedItem } from './report-model'
import { buildUpdateSavePayload, buildVisibilityBulkPatch, canApplyUpdateAction, controlScreen, eligibleDeploymentStatusUpdates, eligibleTestArchive, eligibleTestDeletion, eligibleUpdates, filterUpdatesByDeploymentStatus, filterUpdatesByPublication, filterUpdatesBySource, isOnlyPublicationIndependentChange, ownerUpdateTimestamps, productDeploymentStatuses, removeSelectedUpdates, resolvesVisible, selectVisibleUpdates, testDeletionConfirmation, toggleUpdateSelection, updateSourceLabel, workflowActionLabel, workflowActionResultLabel, workflowConfirmationMessage, workflowTargetState, type ControlAuthState, type DateTimeVisibility, type ProductDeploymentStatus, type ProductDeploymentStatusFilter, type PublicationFilter, type UpdateAction, type UpdateSourceFilter, type VisibilityField } from './control-model'
import { BulkWorkflowActions, ControlShell, ProductDeploymentControl, RowWorkflowActions, ToastViewport, UpdateStateLabels, UpdateVisibilityControls, type ReportToast } from './control-shell'
import { saveIndividualVisibility } from './visibility-save'
import { PublicMilestones, PublicUpdateCard, RecentProgressStrip, SectionExpansionControl } from './public-report-components'
import { HighlightControl } from './highlight-control'
import { PublicDisplayLimitsPanel, type PublicDisplayCounts } from './public-display-limits'
import { readableForeground } from './accent-contrast'
import { ImportUpdatesPage } from './import-updates-page'
import { saveIndividualDeploymentStatus } from './deployment-status-save'

type Update = import('./control-model').EditableUpdate
const emptyUpdateDraft: Partial<Update> = {title:'',summary:'',why_it_matters:'',internal_notes:'',category:'Platform',status:'in_progress',workflow_state:'draft',visibility:'management',featured:false,source_type:'manual',date_visibility:'inherit',time_visibility:'inherit',deployment_status:'local'}
type Milestone = { id: string; title: string; description: string; status: 'planned'|'in_progress'|'completed'|'waiting'; target_date: string|null; completed_at: string|null; visibility: 'management'|'internal_only'; date_visibility: DateTimeVisibility; display_date?: string|null; display_order: number }
type Blocker = { id: string; title: string; explanation: string; internal_notes: string; category: string; severity: 'low'|'medium'|'high'; status: 'waiting'|'in_progress'|'resolved'; approved_for_management: boolean; visibility: 'management'|'internal_only' }
type Settings = { project_title: string; overall_status: string; reporting_level: 'minimal'|'standard'|'detailed'; progress_mode: 'automatic'|'manual'; manual_progress: number|null; visible_sections: Record<string, boolean>; public_display_limits: PublicDisplayLimits; show_last_updated: boolean; show_dates: boolean; show_times: boolean; accent_color: string }
type ReportRow = { project_title: string; overall_status: string; reporting_level: string; progress_mode: string; manual_progress: number|null; visible_sections: Record<string, boolean>; public_display_limits?: Partial<PublicDisplayLimits>|null; show_last_updated: boolean; show_dates: boolean; show_times: boolean; accent_color: string; settings_updated_at: string|null; settings_updated_time: string|null; settings_date: string|null; id: string|null; title: string|null; summary: string|null; why_it_matters: string|null; category: string|null; status: string|null; featured: boolean|null; priority: number|null; display_order: number|null; created_at: string|null; completed_at: string|null; published_at: string|null; display_date: string|null; display_time: string|null }
const client = __REPORTS_SUPABASE_URL__ && __REPORTS_SUPABASE_ANON_KEY__ ? createClient(__REPORTS_SUPABASE_URL__, __REPORTS_SUPABASE_ANON_KEY__, { auth: { detectSessionInUrl: false } }) : null
const defaultSettings: Settings = { project_title:'Project Progress', overall_status:'In progress', reporting_level:'minimal', progress_mode:'automatic', manual_progress:null, visible_sections:{overall:true,recent:true,completed:true,inProgress:true,next:true,waiting:true,blockers:false,milestones:true,timeline:true}, public_display_limits:defaultPublicDisplayLimits, show_last_updated:true, show_dates:true, show_times:false, accent_color:'#1763a6' }
const normaliseSettings = (value: Partial<Settings>): Settings => ({...defaultSettings,...value,visible_sections:{...defaultSettings.visible_sections,...value.visible_sections},public_display_limits:normalisePublicDisplayLimits(value.public_display_limits)})
const sectionLabels: Record<string,string> = { overall:'Overall progress',recent:'Recent progress',completed:'Completed',inProgress:'Currently in progress',next:'Next',waiting:'Waiting',blockers:'Waiting / blockers',milestones:'Milestones',timeline:'Latest update / timeline' }
const dateLabel = (value?: string|null) => formatPublicTimestamp(value??null,null)
const ownerDateTime = (value?: string|null) => value ? new Date(value).toLocaleString('en-GB',{dateStyle:'long',timeStyle:'short'}) : 'Not published'
const ownerCompletedAt = (date?: string|null,time?: string|null) => date ? `${dateLabel(date)}${time?` Â· ${time.slice(0,5)}`:''}` : 'Not set'
const humanStatus = (value: string) => value.replaceAll('_',' ').replace(/^./, c=>c.toUpperCase())

export function ReportsApp() {
  const [path,setPath] = useState(location.pathname)
  const [report,setReport] = useState<ReportRow[]>([])
  const [milestones,setMilestones] = useState<Milestone[]>([])
  const [blockers,setBlockers] = useState<Blocker[]>([])
  const [categories,setCategories] = useState<{id:string;label:string;progress:number;display_order:number;enabled?:boolean}[]>([])
  const [updates,setUpdates] = useState<Update[]>([])
  const [settings,setSettings] = useState<Settings>(defaultSettings)
  const [authState,setAuthState] = useState<ControlAuthState>(client?'resolving':'signed_out')
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [busy,setBusy] = useState(false)
  const [savingVisibilityIds,setSavingVisibilityIds] = useState<Set<string>>(new Set())
  const [savingDeploymentStatusIds,setSavingDeploymentStatusIds] = useState<Set<string>>(new Set())
  const [message,setMessageState] = useState(client ? '' : 'The project report is temporarily unavailable. Please try again later.')
  const [toasts,setToasts] = useState<ReportToast[]>([])
  const [settingsBaseline,setSettingsBaseline] = useState(JSON.stringify(defaultSettings))
  const [editing,setEditing] = useState<Update|null>(null)
  const [newMilestone,setNewMilestone] = useState(false)
  const [newBlocker,setNewBlocker] = useState(false)
  const [blockerDraft,setBlockerDraft] = useState<Partial<Blocker>>({title:'',explanation:'',internal_notes:'',category:'Platform',severity:'medium',status:'waiting',approved_for_management:false,visibility:'internal_only'})
  const [draft,setDraft] = useState<Partial<Update>>(emptyUpdateDraft)
  const [draftBaseline,setDraftBaseline] = useState(JSON.stringify(emptyUpdateDraft))
  const [selectedIds,setSelectedIds] = useState<Set<string>>(new Set())
  const [sourceFilter,setSourceFilter] = useState<UpdateSourceFilter>('all')
  const [publicationFilter,setPublicationFilter] = useState<PublicationFilter>('all')
  const [deploymentFilter,setDeploymentFilter] = useState<ProductDeploymentStatusFilter>('all')
  const [bulkDeploymentStatus,setBulkDeploymentStatus] = useState<ProductDeploymentStatus>('local')
  const [milestoneDraft,setMilestoneDraft] = useState<Partial<Milestone>>({title:'',description:'',status:'planned',visibility:'internal_only',date_visibility:'inherit',completed_at:null})
  const [loading,setLoading] = useState(Boolean(client))
  const isControl = path.startsWith('/control')
  const isPreview = path === '/control/preview'
  const owner = authState === 'owner'

  const settingsDirty=JSON.stringify(settings)!==settingsBaseline
  const editorDirty=path==='/control/updates'&&JSON.stringify(draft)!==draftBaseline
  const setMessage=(text:string)=>{
    setMessageState(text)
    if(!text)return
    const kind:ReportToast['kind']=/could not|temporarily unavailable|failed|error/i.test(text)?'error':/saved|submitted|approved|archived|published|returned|unpublished|deleted/i.test(text)?'success':'info'
    const id=Date.now()+Math.random()
    setToasts(current=>[...current,{id,message:text,kind}])
  }
  useEffect(()=>{ const pop=()=>setPath(location.pathname+(location.hash||'')); addEventListener('popstate',pop); return ()=>removeEventListener('popstate',pop) },[])
  useEffect(()=>{const warn=(event:BeforeUnloadEvent)=>{if(settingsDirty||editorDirty){event.preventDefault();event.returnValue=''}};addEventListener('beforeunload',warn);return()=>removeEventListener('beforeunload',warn)},[settingsDirty,editorDirty])
  const navigate=(next:string,skipDirtyCheck=false)=>{
    const leavingControl=location.pathname.startsWith('/control')&&!next.startsWith('/control')
    if(!skipDirtyCheck&&leavingControl&&(settingsDirty||editorDirty)&&!window.confirm(`You have unsaved ${settingsDirty&&editorDirty?'report and update':settingsDirty?'report settings':'update'} changes. Leave without saving?`))return
    history.pushState({},'',next); setPath(location.pathname+(location.hash||''))
    const hash=location.hash.slice(1)
    if(hash)window.setTimeout(()=>document.getElementById(hash)?.scrollIntoView({behavior:'smooth',block:'start'}),0)
  }
  const startNewUpdate=()=>{setEditing(null);setDraft(emptyUpdateDraft);setDraftBaseline(JSON.stringify(emptyUpdateDraft));navigate('/control/updates')}
  const startEditUpdate=(item:Update)=>{setEditing(item);setDraft(item);setDraftBaseline(JSON.stringify(item));navigate('/control/updates')}
  const load = useCallback(async (db: SupabaseClient, allowOwner: boolean) => {
    setLoading(true)
    const [publicRows, publicMilestones, publicBlockers, publicCategories] = await Promise.all([
      db.from('published_project_report').select('*').order('display_order'),
      db.from('published_project_milestones').select('*').order('display_order'),
      db.from('published_project_blockers').select('*').order('created_at',{ascending:false}),
      db.from('published_progress_categories').select('*').order('display_order'),
    ])
    const error = publicRows.error ?? publicMilestones.error ?? publicBlockers.error ?? publicCategories.error
    if (error) setMessage('The project report is temporarily unavailable. Please try again later.')
    else {
      const rows=(publicRows.data??[]) as ReportRow[]; setReport(rows)
      if(rows[0]) {const loadedSettings={project_title:rows[0].project_title,overall_status:rows[0].overall_status,reporting_level:rows[0].reporting_level as Settings['reporting_level'],progress_mode:rows[0].progress_mode as Settings['progress_mode'],manual_progress:rows[0].manual_progress,visible_sections:rows[0].visible_sections,public_display_limits:normalisePublicDisplayLimits(rows[0].public_display_limits),show_last_updated:rows[0].show_last_updated,show_dates:rows[0].show_dates,show_times:rows[0].show_times,accent_color:rows[0].accent_color};setSettings(loadedSettings);setSettingsBaseline(JSON.stringify(loadedSettings))}
      setMilestones((publicMilestones.data??[]) as Milestone[]); setBlockers((publicBlockers.data??[]) as Blocker[]); setCategories((publicCategories.data??[]) as typeof categories)
    }
    if (allowOwner) {
      const [u,s,m,b,c]=await Promise.all([
        db.from('project_updates').select('*').order('display_order'), db.from('project_settings').select('*').eq('id',true).single(),
        db.from('project_milestones').select('*').order('display_order'), db.from('project_blockers').select('*').order('created_at',{ascending:false}), db.from('progress_categories').select('*').order('display_order'),
      ])
      if(s.data) {const ownerSettings=normaliseSettings(s.data as Partial<Settings>);setSettings(ownerSettings);setSettingsBaseline(JSON.stringify(ownerSettings))}
      if(u.data) setUpdates(u.data as Update[]); if(m.data) setMilestones(m.data as Milestone[]); if(b.data) setBlockers(b.data as Blocker[]); if(c.data) setCategories(c.data as typeof categories)
      const preview=location.pathname==='/control/preview'
      if(preview && s.data) setSettings(normaliseSettings(s.data as Partial<Settings>))
    }
    setLoading(false)
  },[])

  useEffect(()=>{
    if(!client)return
    let live=true
    let generation=0
    let acceptedUser:string|null|undefined
    let resolvingUser:string|null|undefined
    let sessionEventOccurred=false
    const resolve=(session:Awaited<ReturnType<typeof client.auth.getSession>>['data']['session'])=>{
      if(!live)return
      const userId=session?.user.id??null
      if(userId===null){generation++;acceptedUser=null;resolvingUser=undefined;setAuthState('signed_out');setUpdates([]);void load(client,false);return}
      if(userId===acceptedUser||userId===resolvingUser)return
      resolvingUser=userId
      const request=++generation
      setAuthState('resolving')
      queueMicrotask(()=>{void (async()=>{
        const result=await client.rpc('is_reporting_owner')
        const allowed=!result.error&&result.data===true
        if(!live||request!==generation)return
        if(allowed){await load(client,true)}else{setUpdates([]);await load(client,false)}
        if(!live||request!==generation)return
        acceptedUser=userId;resolvingUser=undefined;setAuthState(allowed?'owner':'denied')
      })()})
    }
    const {data:{subscription}}=client.auth.onAuthStateChange((_event,session)=>{sessionEventOccurred=true;resolve(session)})
    void client.auth.getSession().then(({data:{session}})=>{if(!sessionEventOccurred)resolve(session)})
    return ()=>{live=false;generation++;subscription.unsubscribe()}
  },[load])

  const saveSettings=async(next:Settings)=>{ if(!client)return; const {error}=await client.from('project_settings').update({...next,updated_at:new Date().toISOString()}).eq('id',true); if(error)setMessage(error.message); else{await audit('settings_updated','settings',null,{project_title:next.project_title,overall_status:next.overall_status,reporting_level:next.reporting_level});setSettings(next);setSettingsBaseline(JSON.stringify(next));setMessage('Report settings saved.')} }
  const audit=async(action:'published'|'unpublished'|'archived'|'settings_updated',entity_type:'update'|'milestone'|'blocker'|'settings',entity_id:string|null,snapshot:Record<string,unknown>={})=>{if(!client)return;await client.from('reporting_audit').insert({action,entity_type,entity_id,public_snapshot:snapshot})}
  const saveUpdate=async(event:React.FormEvent)=>{event.preventDefault();if(!client)return;setBusy(true);const publicationIndependentOnly=isOnlyPublicationIndependentChange(editing,draft);const needsReview=Boolean(editing&&!publicationIndependentOnly&&['pending_approval','approved','published'].includes(editing.workflow_state));const row=buildUpdateSavePayload(draft,editing,updates.length);const result=editing?await client.from('project_updates').update(row).eq('id',editing.id):await client.from('project_updates').insert(row);setBusy(false);if(result.error)setMessage(result.error.message);else{if(editing?.workflow_state==='published'&&!publicationIndependentOnly)await audit('unpublished','update',editing.id,{title:editing.title,reason:'Content edited; approval required again'});setEditing(null);setDraft(emptyUpdateDraft);setDraftBaseline(JSON.stringify(emptyUpdateDraft));setMessage(publicationIndependentOnly?(draft.deployment_status!==editing?.deployment_status?'Product status saved. Publication status was unchanged.':'Date and time visibility saved. Publication status was unchanged.'):needsReview?'Changes saved as a draft for review.':'Update saved.');await load(client,true)}}
  const runUpdateAction=async(item:Update,action:UpdateAction)=>{if(!client)return;if(!canApplyUpdateAction(item,action)){setMessage(`${workflowActionLabel(action)} is not available for this update.`);return}const state=workflowTargetState(action);const now=new Date().toISOString();let query=client.from('project_updates').update({workflow_state:state,published_at:state==='published'?now:null,updated_at:now}).eq('id',item.id).eq('workflow_state',item.workflow_state);if(action==='publish')query=query.eq('visibility','management').or('source_type.is.null,source_type.neq.test');const {error}=await query;if(error)setMessage(error.message);else{if(action==='publish')await audit('published','update',item.id,{title:item.title,summary:item.summary});if(action==='unpublish'||action==='archive')await audit(action==='archive'?'archived':'unpublished','update',item.id,{title:item.title});await load(client,true)}}
  const feature=async(item:Update)=>{if(!client||item.source_type==='test')return;const before=item.featured;const nextFeatured=!before;setUpdates(current=>current.map(update=>update.id===item.id?{...update,featured:nextFeatured}:update));const {error}=await client.from('project_updates').update({featured:nextFeatured}).eq('id',item.id).or('source_type.is.null,source_type.neq.test');if(error){setUpdates(current=>current.map(update=>update.id===item.id?{...update,featured:before}:update));setMessage(error.message)}else{setMessage(nextFeatured?'Update highlighted on the public report.':'Update returned to normal priority.');await load(client,true)}}
  const moveUpdate=async(item:Update,delta:number)=>{if(!client)return;const ordered=[...updates].sort((a,b)=>(a.display_order??0)-(b.display_order??0));const index=ordered.findIndex(x=>x.id===item.id),other=ordered[index+delta];if(!other)return;await Promise.all([client.from('project_updates').update({display_order:other.display_order}).eq('id',item.id),client.from('project_updates').update({display_order:item.display_order}).eq('id',other.id)]);await load(client,true)}
  const selectedUpdates=updates.filter(item=>selectedIds.has(item.id))
  const selectedTestArchive=eligibleTestArchive(selectedUpdates)
  const selectedTestDeletion=eligibleTestDeletion(selectedUpdates)
  const publicEligibleUpdates=updates.filter(isPubliclyEligibleUpdate)
  const publicDisplayCounts:PublicDisplayCounts={published:publicEligibleUpdates.length,highlighted:publicEligibleUpdates.filter(item=>item.featured).length,recent:publicEligibleUpdates.length,completed:publicEligibleUpdates.filter(item=>item.status==='completed').length,inProgress:publicEligibleUpdates.filter(item=>item.status==='in_progress').length,next:publicEligibleUpdates.filter(item=>item.status==='next').length,milestones:milestones.filter(item=>item.visibility==='management').length,timeline:publicEligibleUpdates.length}
  const batchArchiveTests=async()=>{
    if(!client||!selectedTestArchive.length)return
    const ids=selectedTestArchive.map(item=>item.id)
    if(!window.confirm(`Archive ${ids.length} selected Test ${ids.length===1?'update':'updates'}? Their event history will be retained.`))return
    const {data,error}=await client.from('project_updates').update({workflow_state:'archived',published_at:null,updated_at:new Date().toISOString()}).in('id',ids).eq('source_type','test').neq('workflow_state','archived').select('id')
    if(error){setMessage(`Could not archive the selected test updates. ${error.message}`);return}
    const changed=(data??[]) as {id:string}[]
    if(changed.length)await client.from('reporting_audit').insert(changed.map(({id})=>({action:'archived',entity_type:'update',entity_id:id,public_snapshot:{title:selectedTestArchive.find(item=>item.id===id)?.title??'',source_type:'test'}})))
    setSelectedIds(current=>removeSelectedUpdates(current,changed.map(item=>item.id)));setMessage(`${changed.length} Test ${changed.length===1?'update':'updates'} archived. Source history retained.`);await load(client,true)
  }
  const archiveTestUpdate=async(item:Update)=>{
    if(!client||item.source_type!=='test'||item.workflow_state==='archived')return
    if(!window.confirm(`Archive Test update â€œ${item.title}â€? Its event history will be retained.`))return
    const {data,error}=await client.from('project_updates').update({workflow_state:'archived',published_at:null,updated_at:new Date().toISOString()}).eq('id',item.id).eq('source_type','test').neq('workflow_state','archived').select('id')
    if(error){setMessage(`Could not archive this Test update. ${error.message}`);return}
    if(data?.length)await client.from('reporting_audit').insert({action:'archived',entity_type:'update',entity_id:item.id,public_snapshot:{title:item.title,source_type:'test'}})
    setMessage(data?.length?'Test update archived. Source history retained.':'This Test update was already archived.')
    await load(client,true)
  }
  const deleteTestUpdates=async(items:Update[])=>{
    if(!client)return
    const eligible=eligibleTestDeletion(items)
    if(!eligible.length)return
    const ids=eligible.map(item=>item.id)
    const confirmation=testDeletionConfirmation(eligible)
    if(!window.confirm(`${confirmation.message}\n\nThis cannot be undone.`))return
    const typed=window.prompt(`To confirm, type exactly: ${confirmation.requiredText}`)
    if(typed!==confirmation.requiredText){setMessage('Deletion cancelled. The confirmation text did not match.');return}
    setBusy(true)
    const {data,error}=await client.rpc('delete_reporting_test_updates',{update_ids:ids})
    setBusy(false)
    if(error){setMessage(`Could not permanently delete the selected test updates. ${error.message}`);return}
    const changed=(data??[]) as {id:string;title:string}[]
    setSelectedIds(current=>removeSelectedUpdates(current,changed.map(item=>item.id)));setMessage(`${changed.length} Test ${changed.length===1?'update':'updates'} permanently deleted.`);await load(client,true)
  }
  const visibleUpdates=filterUpdatesByDeploymentStatus(filterUpdatesByPublication(filterUpdatesBySource(updates,sourceFilter),publicationFilter),deploymentFilter)
  const batchAction=async(action:UpdateAction)=>{
    if(!client)return
    const eligible=eligibleUpdates(selectedUpdates,action)
    if(!eligible.length)return
    const count=eligible.length
    if(!window.confirm(workflowConfirmationMessage(action,count,selectedUpdates.length-count)))return
    const states=[...new Set(eligible.map(item=>item.workflow_state))]
    const now=new Date().toISOString()
    const target=workflowTargetState(action)
    let query=client.from('project_updates').update({workflow_state:target,published_at:target==='published'?now:null,updated_at:now}).in('id',eligible.map(item=>item.id)).in('workflow_state',states)
    if(action==='publish')query=query.eq('visibility','management')
    if(action==='publish')query=query.or('source_type.is.null,source_type.neq.test')
    const {data,error}=await query.select('id')
    if(error){setMessage(`Could not ${action} the selected updates. ${error.message}`);return}
    const changed=(data??[]) as {id:string}[]
    if(['archive','publish','unpublish'].includes(action)){
      const auditAction=action==='publish'?'published':action==='archive'?'archived':'unpublished'
      await client.from('reporting_audit').insert(changed.map(({id})=>({action:auditAction,entity_type:'update',entity_id:id,public_snapshot:{title:eligible.find(item=>item.id===id)?.title??''}})))
    }
    setSelectedIds(current=>removeSelectedUpdates(current,changed.map(item=>item.id)))
    setMessage(`${changed.length} ${changed.length===1?'update':'updates'} ${workflowActionResultLabel(action)}.`)
    await load(client,true)
  }
  const batchVisibility=async(field:VisibilityField,value:DateTimeVisibility)=>{
    if(!client)return
    const changed=selectedUpdates.filter(item=>value==='inherit'?item.date_visibility!=='inherit'||item.time_visibility!=='inherit':item[field]!==value)
    if(!changed.length){setMessage('The selected updates already use that date and time setting.');return}
    const publishedCount=changed.filter(item=>item.workflow_state==='published').length
    if(publishedCount&&!window.confirm(`Change date and time visibility for ${changed.length} selected ${changed.length===1?'update':'updates'}? ${publishedCount} published ${publishedCount===1?'item':'items'} will be affected. Publication status will stay the same.`))return
    const {error}=await client.from('project_updates').update({...buildVisibilityBulkPatch(field,value),updated_at:new Date().toISOString()}).in('id',changed.map(item=>item.id))
    if(error){setMessage(`Could not update date and time visibility. ${error.message}`);return}
    setMessage(`Date and time visibility updated for ${changed.length} ${changed.length===1?'update':'updates'}. Publication status was unchanged.`)
    await load(client,true)
  }
  const batchDeploymentStatus=async()=>{
    if(!client)return
    const eligible=eligibleDeploymentStatusUpdates(selectedUpdates)
    if(!eligible.length){setMessage('No eligible selected updates can change product status. Test records remain unchanged.');return}
    const changed=eligible.filter(item=>(item.deployment_status??'local')!==bulkDeploymentStatus)
    if(!changed.length){setMessage('The eligible selected updates already have this product status.');return}
    const skipped=selectedUpdates.length-eligible.length
    const label=bulkDeploymentStatus.replaceAll('_',' ')
    const prompt=`Set product status to ${label} for ${changed.length} selected ${changed.length===1?'update':'updates'}?${skipped?`\n\n${eligible.length} eligible; ${skipped} Test ${skipped===1?'record remains':'records remain'} unchanged.`:''}\n\nWork status, publication status, source, dates and highlights will stay the same.`
    if(!window.confirm(prompt))return
    const {data,error}=await client.from('project_updates').update({deployment_status:bulkDeploymentStatus,updated_at:new Date().toISOString()}).in('id',changed.map(item=>item.id)).or('source_type.is.null,source_type.neq.test').select('id')
    if(error){setMessage(`Could not update product status. ${error.message}`);return}
    const updated=(data??[]) as {id:string}[]
    setMessage(`Product status updated for ${updated.length} eligible ${updated.length===1?'update':'updates'}. Publication status was unchanged.`)
    await load(client,true)
  }
  const saveRowVisibility=async(item:Update,field:VisibilityField,value:DateTimeVisibility)=>{
    if(!client||savingVisibilityIds.size>0)return
    setSavingVisibilityIds(current=>new Set(current).add(item.id))
    try{
      const saved=await saveIndividualVisibility(item,field,value,{
        persist:async(id,changedField,changedValue)=>{
          const {error}=await client.from('project_updates').update({[changedField]:changedValue,updated_at:new Date().toISOString()}).eq('id',id)
          return {error}
        },
        apply:(id,changedField,changedValue)=>setUpdates(current=>current.map(update=>update.id===id?{...update,[changedField]:changedValue}:update)),
        notify:(message,kind)=>{
          setMessageState(message)
          setToasts(current=>[...current,{id:Date.now()+Math.random(),message,kind}])
        },
      })
      if(saved)await load(client,true)
    }finally{
      setSavingVisibilityIds(current=>{const next=new Set(current);next.delete(item.id);return next})
    }
  }
  const saveRowDeploymentStatus=async(item:Update,value:ProductDeploymentStatus)=>{
    if(!client||savingDeploymentStatusIds.size>0)return
    setSavingDeploymentStatusIds(current=>new Set(current).add(item.id))
    try{
      const saved=await saveIndividualDeploymentStatus(item,value,{
        persist:async(id,status)=>{
          const {error}=await client.from('project_updates').update({deployment_status:status,updated_at:new Date().toISOString()}).eq('id',id).or('source_type.is.null,source_type.neq.test')
          return {error}
        },
        apply:(id,status)=>setUpdates(current=>current.map(update=>update.id===id?{...update,deployment_status:status}:update)),
        notify:(message,kind)=>{
          setMessageState(message)
          setToasts(current=>[...current,{id:Date.now()+Math.random(),message,kind}])
        },
      })
      if(saved)await load(client,true)
    }finally{
      setSavingDeploymentStatusIds(current=>{const next=new Set(current);next.delete(item.id);return next})
    }
  }
  const setApproval=async(item:Blocker,approved:boolean)=>{if(!client)return;const {error}=await client.from('project_blockers').update({approved_for_management:approved,visibility:approved?'management':'internal_only'}).eq('id',item.id);if(error)setMessage(error.message);else{if(approved)await audit('published','blocker',item.id,{title:item.title,explanation:item.explanation});await load(client,true)}}
  const saveBlocker=async(e:React.FormEvent)=>{e.preventDefault();if(!client)return;const {error}=await client.from('project_blockers').insert({...blockerDraft,approved_for_management:false,visibility:'internal_only'});if(error)setMessage(error.message);else{setNewBlocker(false);setBlockerDraft({title:'',explanation:'',internal_notes:'',category:'Platform',severity:'medium',status:'waiting',approved_for_management:false,visibility:'internal_only'});await load(client,true)}}
  const saveCategory=async(category:{id:string;label:string;progress:number;display_order:number;enabled?:boolean})=>{if(!client)return;const {error}=await client.from('progress_categories').update({label:category.label,progress:category.progress,enabled:category.enabled,display_order:category.display_order}).eq('id',category.id);if(error)setMessage(error.message);else await load(client,true)}
  const addCategory=async()=>{if(!client)return;const {error}=await client.from('progress_categories').insert({label:'New category',progress:0,enabled:false,display_order:categories.length});if(error)setMessage(error.message);else await load(client,true)}
  const saveMilestone=async(e:React.FormEvent)=>{e.preventDefault();if(!client)return;const {error}=await client.from('project_milestones').insert({...milestoneDraft,display_order:milestones.length,completed_at:milestoneDraft.status==='completed'?milestoneDraft.completed_at??null:null});if(error)setMessage(error.message);else{setNewMilestone(false);setMilestoneDraft({title:'',description:'',status:'planned',visibility:'internal_only',date_visibility:'inherit',completed_at:null});await load(client,true)}}
  const signIn=async(e:React.FormEvent)=>{e.preventDefault();if(!client)return;setBusy(true);const {error}=await client.auth.signInWithPassword({email,password});setBusy(false);setPassword('');setMessage(error?'Sign in failed. Check the owner account details.':'')}
  const signOut=async()=>{if((settingsDirty||editorDirty)&&!window.confirm('You have unsaved report or update changes. Sign out and discard them?'))return;setAuthState('signed_out');setUpdates([]);setSelectedIds(new Set());navigate('/control',true);if(client)await client.auth.signOut()}
  const published=useMemo(()=>mapPublishedRows(report),[report])
  const progress=calculateProgress(settings.progress_mode,settings.manual_progress,published)
  const settingsRow=report[0]
  const lastUpdated=formatPublicTimestamp(settings.show_dates?settingsRow?.settings_date??null:null,settings.show_times?settingsRow?.settings_updated_time??null:null)||undefined
  const draftDateVisible=resolvesVisible(draft.date_visibility??'inherit',settings.show_dates)
  const draftTimeVisible=resolvesVisible(draft.time_visibility??'inherit',settings.show_times)
  const draftTimestamp=formatPublicTimestamp(draftDateVisible?(draft.status==='completed'?draft.completed_at??null:draft.published_at?.slice(0,10)??null):null,draftTimeVisible?(draft.status==='completed'?draft.completed_time??null:draft.published_at?.slice(11,19)??null):null)
  const visible=(key:string)=>settings.visible_sections?.[key]!==false

  if(isControl && controlScreen(path,authState)==='loading') return <main className="auth-screen" aria-live="polite"><div className="auth-brand"><span className="brand-mark">S</span><span>STM Motors</span></div><div className="auth-card auth-loading"><span className="loading-spinner"/><p className="eyebrow">PRIVATE OWNER ACCESS</p><h1>Restoring your session</h1><p className="muted">Checking your secure owner accessâ€¦</p></div><p className="auth-foot"><ShieldCheck size={15}/> Owner access is checked by the reporting database</p></main>
  if(isControl && controlScreen(path,authState)==='login') return <main className="auth-screen"><div className="auth-brand"><span className="brand-mark">S</span><span>STM Motors</span></div><div className="auth-card"><div className="lock-icon"><LockKeyhole size={20}/></div><p className="eyebrow">PRIVATE OWNER ACCESS</p><h1>Reporting control</h1><p className="muted">Sign in with the dedicated project owner account.</p><form className="stack" onSubmit={signIn}><label>Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="primary wide" disabled={busy||!client}>{busy?'Signing in...':'Sign in securely'} <ArrowUpRight size={16}/></button></form>{message&&<p className="notice" role="status">{message}</p>}<a className="back-link" href="/" onClick={e=>{e.preventDefault();navigate('/')}}>Back to published report</a></div><p className="auth-foot"><ShieldCheck size={15}/> Owner access is checked by the reporting database</p></main>

  if(isControl && owner && isPreview) return <ControlShell path={path} navigate={navigate} signOut={signOut} dirty={settingsDirty||editorDirty} accent={settings.accent_color}><main className="page preview-page"><div className="preview-banner"><Sparkles size={18} aria-hidden="true"/><div><b>Preview mode</b><span>This preview includes hidden, draft, and unpublished items visible only to you.</span></div><button className="outline small" onClick={()=>navigate('/control')}>Return to control</button></div><h1>Published report preview</h1><p className="muted">Management view</p><ReportContent settings={settings} updates={published} milestones={milestones.filter(m=>m.visibility==='management').map(m=>({...m,display_date:resolvesVisible(m.date_visibility,settings.show_dates)?m.completed_at??m.target_date:null}))} blockers={blockers.filter(b=>b.visibility==='management'&&b.approved_for_management)} categories={categories.filter(c=>c.enabled)} progress={progress} visible={visible} emptyMessage="This is what management will see after you publish."/><div className="preview-private"><h2>Hidden from management</h2>{updates.filter(u=>u.workflow_state!=='published'||u.visibility!=='management').map(u=><div key={u.id}><b>{u.title}</b><span>{humanStatus(u.workflow_state)} - {u.visibility==='internal_only'?'Internal only':'Management'}</span></div>)}{blockers.filter(b=>!b.approved_for_management||b.visibility!=='management').map(b=><div key={b.id}><b>{b.title}</b><span>Blocker - Not approved for management</span></div>)}{!updates.some(u=>u.workflow_state!=='published'||u.visibility!=='management')&&blockers.every(b=>b.approved_for_management&&b.visibility==='management')&&<span className="muted">No hidden updates or blockers.</span>}</div></main><ToastViewport toasts={toasts} dismiss={id=>setToasts(current=>current.filter(toast=>toast.id!==id))}/></ControlShell>

  if(isControl && owner && path.split('#')[0] === '/control/import-updates' && client) return <ControlShell path={path} navigate={navigate} signOut={signOut} dirty={settingsDirty||editorDirty} accent={settings.accent_color}><ImportUpdatesPage client={client} existingEventIds={updates.map(item=>item.external_event_id).filter((id):id is string=>Boolean(id))} onImported={()=>load(client,true)} onToast={(text,kind='info')=>setToasts(current=>[...current,{id:Date.now()+Math.random(),message:text,kind}])} onReviewDrafts={()=>navigate('/control#updates')}/><ToastViewport toasts={toasts} dismiss={id=>setToasts(current=>current.filter(toast=>toast.id!==id))}/></ControlShell>

  if(isControl && owner) return <ControlShell path={path} navigate={navigate} signOut={signOut} dirty={settingsDirty||editorDirty} accent={settings.accent_color}><main className="page control-page"><div className="control-title"><div><p className="eyebrow">OWNER CONTROL PANEL</p><h1>Project reporting</h1><p className="muted">Decide what management sees and when.</p></div><button className="outline" onClick={()=>navigate('/control/preview')}><Sparkles size={16} aria-hidden="true"/> Preview report</button></div>
    <div className="admin-grid"><section id="updates" className="admin-card wide-card"><div className="card-heading"><div><span className="eyebrow">PROJECT UPDATES</span><h2>Project updates</h2><span className="muted">{updates.filter(item=>item.workflow_state==='pending_approval').length} awaiting review</span></div><button className="primary small" onClick={startNewUpdate}><Plus size={15}/> New update</button></div><div className="source-filters" role="group" aria-label="Filter updates by source">{(['all','historical','automated','manual','test','unclassified'] as UpdateSourceFilter[]).map(source=><button key={source} type="button" className={sourceFilter===source?'active':''} aria-pressed={sourceFilter===source} onClick={()=>setSourceFilter(source)}>{source==='all'?'All':source==='unclassified'?'Unclassified':humanStatus(source)}</button>)}</div><div className="source-filters publication-filters" role="group" aria-label="Filter updates by publication status">{(['all','draft','pending_approval','approved','published','unpublished','archived'] as PublicationFilter[]).map(state=><button key={state} type="button" className={publicationFilter===state?'active':''} aria-pressed={publicationFilter===state} onClick={()=>setPublicationFilter(state)}>{state==='all'?'All publication states':state==='unpublished'?'Unpublished':humanStatus(state)}</button>)}</div><div className="source-filters deployment-filters" role="group" aria-label="Filter updates by product deployment status"><button type="button" className={deploymentFilter==="all"?"active":""} aria-pressed={deploymentFilter==="all"} onClick={()=>setDeploymentFilter("all")}>All product statuses</button>{productDeploymentStatuses.map(status=><button key={status.value} type="button" title={status.tooltip} className={deploymentFilter===status.value?"active":""} aria-pressed={deploymentFilter===status.value} onClick={()=>setDeploymentFilter(status.value)}>{status.label}</button>)}</div><div className="updates-toolbar"><label className="check select-visible"><input type="checkbox" aria-label="Select all visible updates" checked={visibleUpdates.length>0&&visibleUpdates.every(item=>selectedIds.has(item.id))} onChange={event=>setSelectedIds(current=>selectVisibleUpdates(current,visibleUpdates.map(item=>item.id),event.target.checked))}/> Select all visible</label><span className="selected-count" aria-live="polite">{selectedUpdates.length} selected</span><button className="text-action" onClick={()=>setSelectedIds(new Set())} disabled={!selectedIds.size}>Clear selection</button></div>{selectedIds.size>0&&<div className="bulk-toolbar" role="toolbar" aria-label="Selected update actions"><strong>{selectedUpdates.length} selected</strong>{selectedTestArchive.length>0&&<button className="text-action danger" disabled={busy} onClick={()=>void batchArchiveTests()}>Archive tests ({selectedTestArchive.length})</button>}{selectedTestDeletion.length>0&&<button className="text-action danger" disabled={busy} onClick={()=>void deleteTestUpdates(selectedUpdates)}>Delete selected test updates ({selectedTestDeletion.length})</button>}<BulkWorkflowActions updates={selectedUpdates} disabled={busy} onAction={action=>void batchAction(action)}/><label className="bulk-product-status"><span>Product status</span><select aria-label="Bulk product status" value={bulkDeploymentStatus} onChange={event=>setBulkDeploymentStatus(event.target.value as ProductDeploymentStatus)}>{productDeploymentStatuses.map(status=><option key={status.value} value={status.value} title={status.tooltip}>{status.label}</option>)}</select></label><button className="text-action" disabled={busy||eligibleDeploymentStatusUpdates(selectedUpdates).length===0} title={`${eligibleDeploymentStatusUpdates(selectedUpdates).length} eligible selected updates; Test records stay unchanged`} onClick={()=>void batchDeploymentStatus()}>Apply product status ({eligibleDeploymentStatusUpdates(selectedUpdates).length})</button><span className="bulk-separator"/><button className="text-action" disabled={busy} onClick={()=>void batchVisibility('date_visibility','show')}>Show date</button><button className="text-action" disabled={busy} onClick={()=>void batchVisibility('date_visibility','hide')}>Hide date</button><button className="text-action" disabled={busy} onClick={()=>void batchVisibility('time_visibility','show')}>Show time</button><button className="text-action" disabled={busy} onClick={()=>void batchVisibility('time_visibility','hide')}>Hide time</button><button className="text-action" disabled={busy} onClick={()=>void batchVisibility('date_visibility','inherit')}>Use report defaults</button><button className="text-action" onClick={()=>setSelectedIds(new Set())}>Clear</button></div>}{visibleUpdates.length?visibleUpdates.map((u,i)=><article className={`admin-row ${selectedIds.has(u.id)?'selected-row':''}`} key={u.id}><label className="row-select"><input type="checkbox" aria-label={`Select ${u.title}`} checked={selectedIds.has(u.id)} onChange={()=>setSelectedIds(current=>toggleUpdateSelection(current,u.id))}/></label><div className="row-main"><b>{u.title}</b><UpdateStateLabels workStatus={humanStatus(u.status)} publicationState={humanStatus(u.workflow_state)} workStatusKey={u.status} publicationStateKey={u.workflow_state}/><span className="visibility-note">{u.visibility==='internal_only'?'Internal only':'Management visibility'}</span><ProductDeploymentControl title={u.title} value={u.deployment_status??'local'} disabled={u.source_type==='test'||savingDeploymentStatusIds.has(u.id)} onChange={value=>void saveRowDeploymentStatus(u,value)}/><span className={`source-badge ${u.source_type??'unclassified'}`}>{updateSourceLabel(u.source_type)}</span>{(u.external_event_id||u.source_repository||u.source_reference)&&<small>Event {u.external_event_id??'Not provided'}{u.source_repository?` | ${u.source_repository}`:''}{u.source_reference?` / ${u.source_reference}`:''}</small>}<small className="owner-timing">Completed {ownerCompletedAt(ownerUpdateTimestamps(u).completed_at,ownerUpdateTimestamps(u).completed_time)} | Created {ownerDateTime(ownerUpdateTimestamps(u).created_at)} | Published {ownerDateTime(ownerUpdateTimestamps(u).published_at)}</small><UpdateVisibilityControls title={u.title} date={u.date_visibility} time={u.time_visibility} disabled={busy||savingVisibilityIds.size>0} onChange={(field,value)=>void saveRowVisibility(u,field,value)}/></div><div className="row-actions"><button title="Move up" aria-label={`Move ${u.title} up`} onClick={()=>void moveUpdate(u,-1)} disabled={i===0}><ArrowUp size={15}/></button><button title="Move down" aria-label={`Move ${u.title} down`} onClick={()=>void moveUpdate(u,1)} disabled={i===updates.length-1}><ArrowDown size={15}/></button><HighlightControl title={u.title} active={u.featured} disabled={u.source_type==='test'} onToggle={()=>void feature(u)}/><button className="text-action" onClick={()=>startEditUpdate(u)}>Edit</button><RowWorkflowActions update={u} onAction={action=>void runUpdateAction(u,action)}/>{u.source_type==='test'&&u.workflow_state!=='archived'&&<button className="text-action danger" title="Archive" aria-label={`Archive ${u.title}`} onClick={()=>void archiveTestUpdate(u)}>Archive</button>}{u.source_type==='test'&&<button className="text-action danger" disabled={busy} onClick={()=>void deleteTestUpdates([u])}>Delete permanently</button>}</div></article>):<p className="muted">No updates match these filters.</p>}</section>
    <div className="admin-side-column"><section id="settings" className="admin-card"><div className="card-heading"><div><span className="eyebrow">REPORT SETTINGS</span><h2>Management view</h2></div></div><label>Project title<input value={settings.project_title} onChange={e=>setSettings({...settings,project_title:e.target.value})}/></label><label>Overall status<select value={settings.overall_status} onChange={e=>setSettings({...settings,overall_status:e.target.value})}>{['On track','In progress','Waiting','At risk','Complete'].map(v=><option key={v}>{v}</option>)}</select></label><label>Detail level<select value={settings.reporting_level} onChange={e=>setSettings({...settings,reporting_level:e.target.value as Settings['reporting_level']})}><option value="minimal">Minimal</option><option value="standard">Standard</option><option value="detailed">Detailed</option></select></label><label>Progress calculation<select value={settings.progress_mode} onChange={e=>setSettings({...settings,progress_mode:e.target.value as Settings['progress_mode'],manual_progress:e.target.value==='manual'?(settings.manual_progress??0):null})}><option value="automatic">Automatic</option><option value="manual">Manual override</option></select></label>{settings.progress_mode==='manual'&&<label>Progress percentage<input type="number" min="0" max="100" value={settings.manual_progress??0} onChange={e=>setSettings({...settings,manual_progress:Number(e.target.value)})}/></label>}<label>Accent colour<input className="color-input" type="color" value={settings.accent_color} onChange={e=>setSettings({...settings,accent_color:e.target.value})}/></label><div className="date-time-defaults"><b>Date and time visibility</b><p className="muted">Updates and milestone dates inherit these settings unless overridden.</p><label className="check"><input type="checkbox" checked={settings.show_dates} onChange={e=>setSettings({...settings,show_dates:e.target.checked})}/>Show dates</label><label className="check"><input type="checkbox" checked={settings.show_times} onChange={e=>setSettings({...settings,show_times:e.target.checked})}/>Show times</label></div><PublicDisplayLimitsPanel value={settings.public_display_limits} counts={publicDisplayCounts} onChange={(key,limit)=>setSettings(current=>({...current,public_display_limits:{...current.public_display_limits,[key]:limit}}))}/><div className="checks">{Object.entries(sectionLabels).map(([key,label])=><label className="check" key={key}><input type="checkbox" checked={settings.visible_sections?.[key]!==false} onChange={e=>setSettings({...settings,visible_sections:{...settings.visible_sections,[key]:e.target.checked}})}/>{label}</label>)}</div><label className="check settings-check"><input type="checkbox" checked={settings.show_last_updated} onChange={e=>setSettings({...settings,show_last_updated:e.target.checked})}/>Show last updated</label><div className="category-admin"><div className="category-admin-head"><b>Category progress</b><button className="text-action" onClick={()=>void addCategory()}>+ Add category</button></div>{categories.map(category=><div className="category-admin-row" key={category.id}><input aria-label="Category label" value={category.label} onChange={e=>setCategories(categories.map(c=>c.id===category.id?{...c,label:e.target.value}:c))}/><input aria-label={`${category.label} progress`} type="number" min="0" max="100" value={category.progress} onChange={e=>setCategories(categories.map(c=>c.id===category.id?{...c,progress:Number(e.target.value)}:c))}/><label className="check"><input type="checkbox" checked={category.enabled===true} onChange={e=>void saveCategory({...category,enabled:e.target.checked})}/>Show</label><button className="text-action" onClick={()=>void saveCategory(category)}>Save</button></div>)}</div><button className="primary wide" onClick={()=>void saveSettings(settings)}>Save report settings <Check size={16}/></button></section>
    <section id="milestones" className="admin-card"><div className="card-heading"><div><span className="eyebrow">MILESTONES</span><h2>Project markers</h2></div><button className="outline small" onClick={()=>setNewMilestone(!newMilestone)}><Plus size={14}/> Add</button></div>{newMilestone&&<form className="stack compact-form" onSubmit={saveMilestone}><label>Title<input required value={milestoneDraft.title??''} onChange={e=>setMilestoneDraft({...milestoneDraft,title:e.target.value})}/></label><label>Description<textarea value={milestoneDraft.description??''} onChange={e=>setMilestoneDraft({...milestoneDraft,description:e.target.value})}/></label><label>Status<select value={milestoneDraft.status} onChange={e=>setMilestoneDraft({...milestoneDraft,status:e.target.value as Milestone['status']})}>{['planned','in_progress','completed','waiting'].map(v=><option key={v} value={v}>{humanStatus(v)}</option>)}</select></label><label>Target date<input type="date" value={milestoneDraft.target_date??''} onChange={e=>setMilestoneDraft({...milestoneDraft,target_date:e.target.value})}/></label><label>Completed date<input type="date" value={milestoneDraft.completed_at??''} onChange={e=>setMilestoneDraft({...milestoneDraft,completed_at:e.target.value||null})}/><small>Leave blank unless the date is known.</small></label><label>Date visibility<select value={milestoneDraft.date_visibility??'inherit'} onChange={e=>setMilestoneDraft({...milestoneDraft,date_visibility:e.target.value as DateTimeVisibility})}><option value="inherit">Inherit report default</option><option value="show">Show date</option><option value="hide">Hide date</option></select></label><label className="check"><input type="checkbox" checked={milestoneDraft.visibility==='management'} onChange={e=>setMilestoneDraft({...milestoneDraft,visibility:e.target.checked?'management':'internal_only'})}/> Show in report</label><button className="primary small">Save milestone</button></form>}{milestones.map(m=><div className="simple-row" key={m.id}><div><b>{m.title}</b><span>{humanStatus(m.status)}  -  {m.visibility==='management'?'Visible':'Hidden'}</span><small className="owner-timing">Target {m.target_date?dateLabel(m.target_date):'Not set'} | Completed {m.completed_at?dateLabel(m.completed_at):'Not set'} | Date {m.date_visibility==='inherit'?'Inherit':m.date_visibility==='show'?'Show':'Hide'}</small><label className="milestone-completion-date">Completed date<input aria-label={`Completed date for ${m.title}`} type="date" value={m.completed_at??''} onChange={async e=>{if(client){await client.from('project_milestones').update({completed_at:e.target.value||null}).eq('id',m.id);await load(client,true)}}}/></label></div><select aria-label={`Status for ${m.title}`}value={m.status} onChange={async e=>{if(client){await client.from('project_milestones').update({status:e.target.value,completed_at:e.target.value==='completed'?m.completed_at:null}).eq('id',m.id);await load(client,true)}}}>{['planned','in_progress','completed','waiting'].map(v=><option key={v} value={v}>{humanStatus(v)}</option>)}</select><input aria-label="Display order" type="number" value={m.display_order} onChange={async e=>{if(client){await client.from('project_milestones').update({display_order:Number(e.target.value)}).eq('id',m.id);await load(client,true)}}}/><label className="check"><input type="checkbox" checked={m.visibility==='management'} onChange={async e=>{if(client){await client.from('project_milestones').update({visibility:e.target.checked?'management':'internal_only'}).eq('id',m.id);await load(client,true)}}}/>Show</label><select aria-label={`Date visibility for ${m.title}`} value={m.date_visibility} onChange={async e=>{if(client){await client.from('project_milestones').update({date_visibility:e.target.value}).eq('id',m.id);await load(client,true)}}}><option value="inherit">Inherit</option><option value="show">Show</option><option value="hide">Hide</option></select></div>)}</section>
    <section id="waiting" className="admin-card"><div className="card-heading"><div><span className="eyebrow">WAITING / BLOCKERS</span><h2>Visibility approval</h2></div><button className="outline small" onClick={()=>setNewBlocker(!newBlocker)}><Plus size={14}/> Add</button></div>{newBlocker&&<form className="stack compact-form" onSubmit={saveBlocker}><label>Title<input required value={blockerDraft.title??''} onChange={e=>setBlockerDraft({...blockerDraft,title:e.target.value})}/></label><label>Management explanation<textarea required maxLength={500} value={blockerDraft.explanation??''} onChange={e=>setBlockerDraft({...blockerDraft,explanation:e.target.value})}/></label><label>Internal notes<textarea value={blockerDraft.internal_notes??''} onChange={e=>setBlockerDraft({...blockerDraft,internal_notes:e.target.value})}/></label><div className="form-cols"><label>Category<select value={blockerDraft.category} onChange={e=>setBlockerDraft({...blockerDraft,category:e.target.value})}>{['Customer Experience','Security','Staff Operations','Monitoring','Payments','Platform'].map(v=><option key={v}>{v}</option>)}</select></label><label>Severity<select value={blockerDraft.severity} onChange={e=>setBlockerDraft({...blockerDraft,severity:e.target.value as Blocker['severity']})}>{['low','medium','high'].map(v=><option key={v}>{humanStatus(v)}</option>)}</select></label><label>Status<select value={blockerDraft.status} onChange={e=>setBlockerDraft({...blockerDraft,status:e.target.value as Blocker['status']})}>{['waiting','in_progress','resolved'].map(v=><option key={v} value={v}>{humanStatus(v)}</option>)}</select></label></div><p className="muted">New blockers stay hidden until you approve them for management.</p><button className="primary small">Save hidden blocker</button></form>}{blockers.length?blockers.map(b=><div className="simple-row" key={b.id}><div><b>{b.title}</b><span>{b.approved_for_management?'Approved for report':'Hidden from report'}</span></div><select aria-label={`Status for ${b.title}`} value={b.status} onChange={async e=>{if(client){await client.from('project_blockers').update({status:e.target.value,resolved_at:e.target.value==='resolved'?new Date().toISOString().slice(0,10):null}).eq('id',b.id);await load(client,true)}}}>{['waiting','in_progress','resolved'].map(v=><option key={v} value={v}>{humanStatus(v)}</option>)}</select><button className={b.approved_for_management?'text-action danger':'text-action'} onClick={()=>void setApproval(b,!b.approved_for_management)}>{b.approved_for_management?'Hide':'Approve'}</button></div>):<p className="muted">No blockers recorded. Add one only when management needs to know.</p>}</section></div></div>
    {path==='/control/updates'&&<div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)navigate('/control')}}><form className="editor-card stack" onSubmit={saveUpdate}><div className="card-heading"><div><span className="eyebrow">UPDATE CONTENT</span><h2>{editing?'Edit update':'Create update'}</h2></div><button type="button" onClick={()=>navigate('/control')} aria-label="Close"><X/></button></div><section className="editor-section"><div className="editor-section-heading"><h3>Management-facing content</h3><p>These fields may appear in the published report when the update is approved and visible to management.</p></div><label>Title<input required maxLength={140} value={draft.title??''} onChange={e=>setDraft({...draft,title:e.target.value})}/></label><label>Short summary<textarea required maxLength={500} value={draft.summary??''} onChange={e=>setDraft({...draft,summary:e.target.value})}/><small>Explain what changed in plain language.</small></label><label>Why it matters<textarea maxLength={500} value={draft.why_it_matters??''} onChange={e=>setDraft({...draft,why_it_matters:e.target.value})}/><small>Describe the practical effect for customers, staff, or the business.</small></label><div className="form-cols"><label>Category<select value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}>{['Customer Experience','Security & Reliability','Staff Operations','Mechanic Operations','Monitoring','Platform Improvements','Payments'].map(v=><option key={v}>{v}</option>)}</select></label><label>Report section<select value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value as Update['status']})}><option value="completed">Completed</option><option value="in_progress">In progress</option><option value="next">Next</option><option value="waiting">Waiting</option></select></label><label>Completion date<input type="date" value={draft.completed_at??''} onChange={e=>setDraft({...draft,completed_at:e.target.value})}/><small>Used when the section is Completed.</small></label><label>Completion time<input type="time" value={draft.completed_time?.slice(0,5)??''} onChange={e=>setDraft({...draft,completed_time:e.target.value||null})}/><small>Optional. Leave blank if the time is unknown.</small></label><label>Display order<input type="number" value={draft.display_order??updates.length} onChange={e=>setDraft({...draft,display_order:Number(e.target.value)})}/></label></div><label className="check editor-check"><input type="checkbox" checked={draft.featured===true} onChange={e=>setDraft({...draft,featured:e.target.checked})}/> Highlight this update on the public report when published</label></section><section className="editor-preview"><span className="eyebrow">MANAGEMENT PREVIEW</span>{draft.visibility==='internal_only'?<p className="muted">This update is marked internal only and will not appear in the management report.</p>:<article><span>{draft.category||'Category'}</span><h3>{draft.title||'Update title'}</h3><p>{draft.summary||'The short summary will appear here.'}</p>{draftTimestamp&&<small className="public-item-time">{draftTimestamp}</small>}{draft.why_it_matters&&<small>Why it matters: {draft.why_it_matters}</small>}</article>}</section><section className="editor-section internal-section"><div className="editor-section-heading"><h3>Owner-only details</h3><p>Internal notes are private and are never included in the public report.</p></div><label>Internal notes<textarea value={draft.internal_notes??''} onChange={e=>setDraft({...draft,internal_notes:e.target.value})}/></label><label>Visibility<select value={draft.visibility} onChange={e=>setDraft({...draft,visibility:e.target.value as Update['visibility']})}><option value="management">Management</option><option value="internal_only">Internal only</option></select><small>Management visibility still requires the normal approval and publication steps.</small></label><label title={productDeploymentStatuses.find(status=>status.value===(draft.deployment_status??'local'))?.tooltip}>Product status<select aria-label="Product deployment status" value={draft.deployment_status??'local'} onChange={e=>setDraft({...draft,deployment_status:e.target.value as ProductDeploymentStatus})}>{productDeploymentStatuses.map(status=><option key={status.value} value={status.value} title={status.tooltip}>{status.label}</option>)}</select><small>Private product implementation status. It does not change work or publication status and is never shown publicly.</small></label><label>Internal source<select disabled={Boolean(editing&&(editing.external_event_id||editing.source_repository||editing.source_reference))} value={draft.source_type??''} onChange={e=>setDraft({...draft,source_type:(e.target.value||null) as Update['source_type']})}><option value="">Unclassified</option><option value="historical">Historical</option><option value="automated">Automated</option><option value="manual">Manual</option><option value="test">Test</option></select><small>Use a source only when the update origin is known. Ingested updates are locked as Automated automatically.</small></label><div className="form-cols"><label>Date visibility<select value={draft.date_visibility??'inherit'} onChange={e=>setDraft({...draft,date_visibility:e.target.value as DateTimeVisibility})}><option value="inherit">Use report default</option><option value="show">Always show date</option><option value="hide">Hide date</option></select></label><label>Time visibility<select value={draft.time_visibility??'inherit'} onChange={e=>setDraft({...draft,time_visibility:e.target.value as DateTimeVisibility})}><option value="inherit">Use report default</option><option value="show">Always show time</option><option value="hide">Hide time</option></select></label></div><div className="owner-timing editor-timing"><span>Created: {editing?ownerDateTime(ownerUpdateTimestamps(editing).created_at):'Set automatically when saved'}</span><span>Published: {editing?ownerDateTime(ownerUpdateTimestamps(editing).published_at):'Not published'}</span></div></section>{editing&&['pending_approval','approved','published'].includes(editing.workflow_state)&&!isOnlyPublicationIndependentChange(editing,draft)&&<p className="editor-review-note">Saving changes returns this update to draft for review. It will no longer be published until it goes through approval again.</p>}<div className="editor-actions"><button type="button" className="outline" onClick={()=>navigate('/control')}>Cancel</button><button className="primary" disabled={busy}>{busy?'Saving...':'Save update'}</button></div></form></div>}
  </main><ToastViewport toasts={toasts} dismiss={id=>setToasts(current=>current.filter(toast=>toast.id!==id))}/></ControlShell>

  return <main className="report-shell" style={{'--accent':settings.accent_color,'--accent-ink':readableForeground(settings.accent_color)} as React.CSSProperties}><header className="public-header"><a className="brand" href="/" onClick={e=>e.preventDefault()}><span className="brand-mark">S</span><span>STM Motors</span></a><span className="header-caption">PROJECT REPORT</span>{settings.show_last_updated&&lastUpdated&&<div className="updated"><Clock3 size={15} aria-hidden="true"/> Updated {lastUpdated}</div>}</header>{message&&<div className="public-message" role="status">{message}</div>}{loading?<div className="loading-state" role="status" aria-live="polite">Loading project report...</div>:<><section className="hero"><div className="hero-copy"><p className="eyebrow">PROJECT OVERVIEW <span className="eyebrow-rule" aria-hidden="true"/></p><h1>{settings.project_title}</h1><p className="hero-sub">A clear view of progress, recent milestones and what comes next.</p><div className="status-line"><span className="status-dot" aria-hidden="true"/><span className="status-value">{settings.overall_status}</span><span className="status-context">Project status</span></div></div><div className="hero-art" aria-hidden="true"><div className="art-ring ring-one"/><div className="art-ring ring-two"/><div className="art-center"><span>STM</span><i/></div><div className="art-point point-a"/><div className="art-point point-b"/><div className="art-point point-c"/><span className="art-caption">STEADY<br/>PROGRESS</span></div></section><div className="page report-content"><ReportContent settings={settings} updates={published} milestones={milestones as Milestone[]} blockers={blockers as Blocker[]} categories={categories} progress={progress} visible={visible} emptyMessage="Project updates will appear here once they are approved and published."/></div></> }<footer className="report-footer"><span><span className="brand-mark tiny">S</span> STM Motors</span><span>Project reporting</span><a href="/control" onClick={e=>{e.preventDefault();navigate('/control')}}>Owner access <ChevronRight size={14}/></a></footer></main>
}

function ReportContent({settings,updates,milestones,blockers,categories,progress,visible,emptyMessage}:{settings:Settings;updates:PublishedItem[];milestones:Milestone[];blockers:Blocker[];categories:{id:string;label:string;progress:number;display_order:number}[];progress:number;visible:(key:string)=>boolean;emptyMessage:string}){
  const limits=settings.public_display_limits
  const limitsSignature=JSON.stringify(limits)
  const [expansionState,setExpansionState]=useState<{signature:string;sections:Record<string,boolean>}>({signature:'',sections:{}})
  const expandedSections=expansionState.signature===limitsSignature?expansionState.sections:{}
  const isExpanded=(key:string)=>expandedSections[key]===true
  const toggleExpanded=(key:string)=>setExpansionState(current=>{const sections=current.signature===limitsSignature?current.sections:{};return{signature:limitsSignature,sections:{...sections,[key]:!sections[key]}}})
  const allCompleted=selectPublicSectionItems(updates,'completed','all')
  const completed=expandPublicItems(allCompleted,limits.completed,isExpanded('completed'))
  const allInProgress=selectPublicSectionItems(updates,'in_progress','all')
  const inProgress=expandPublicItems(allInProgress,limits.inProgress,isExpanded('inProgress'))
  const allNext=selectPublicSectionItems(updates,'next','all')
  const next=expandPublicItems(allNext,limits.next,isExpanded('next'))
  const allWaiting=selectPublicSectionItems(updates,'waiting',waitingDisplayLimit)
  const waiting=visible('waiting')?allWaiting:[]
  const allRecent=selectRecentPublicItems(updates,'all')
  const recent=expandPublicItems(allRecent,limits.recent,isExpanded('recent'))
  const allTimeline=selectTimelineItems(updates,'all')
  const timeline=expandPublicItems(allTimeline,limits.timeline,isExpanded('timeline'))
  const publicBlockers=visible('blockers')?blockers:[]
  const shownMilestones=limitPublicItems(milestones,limits.milestones)
  const expandedMilestones=isExpanded('milestones')?milestones:shownMilestones
  const cards=(items:PublishedItem[])=><div className="update-grid">{items.map(item=><PublicUpdateCard key={item.id} item={item} detailLevel={settings.reporting_level}/>)}</div>
  const statusSection=(title:string,key:string,number:string,allItems:PublishedItem[],items:PublishedItem[],limit:PublicDisplayLimit,label:string)=>(visible(key)&&allItems.length>0)&&<section className="report-section" key={key}><div className="section-heading"><div><span className="section-number">{number}</span><h2>{title}</h2></div><span className="count-label">{allItems.length} PUBLISHED</span></div>{cards(items)}<SectionExpansionControl total={allItems.length} shown={items.length} limit={limit} expanded={isExpanded(key)} viewAllLabel={label} onToggle={()=>toggleExpanded(key)}/></section>

  return <>
    {visible('overall')&&<section className="progress-card"><div className="progress-top"><div><span className="eyebrow">OVERALL PROGRESS</span><h2>{progress}<small>%</small></h2></div><div className="progress-description"><div className="progress-bar" role="progressbar" aria-label="Overall project progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{width:`${progress}%`}}/></div><p>{progress===100?'Project work is complete.':progress===0?'Progress will appear here as work is completed.':`${updates.filter(item=>item.status==='completed').length} of ${updates.length} published work items completed`}</p></div><span className="progress-symbol" aria-hidden="true"><ArrowUpRight size={24}/></span></div>{categories.length>0&&settings.reporting_level!=='minimal'&&<div className="category-progress">{categories.map(category=><div key={category.id}><span>{category.label}</span><span>{category.progress}%</span><i aria-hidden="true"><b style={{width:`${category.progress}%`}}/></i></div>)}</div>}</section>}

    {visible('recent')&&allRecent.length>0&&<RecentProgressStrip items={recent} total={allRecent.length} limit={limits.recent} expanded={isExpanded('recent')} onToggle={()=>toggleExpanded('recent')}/>}

    <div className="report-columns">
      {visible('completed')&&allCompleted.length>0&&<section className="report-section completed-section"><div className="section-heading"><div><span className="section-number">01</span><h2>Completed</h2></div><span className="count-label">{allCompleted.length} PUBLISHED</span></div>{cards(completed)}<SectionExpansionControl total={allCompleted.length} shown={completed.length} limit={limits.completed} expanded={isExpanded('completed')} viewAllLabel="View all completed work" onToggle={()=>toggleExpanded('completed')}/></section>}
      {statusSection('Currently in progress','inProgress','02',allInProgress,inProgress,limits.inProgress,'View all in progress')}
      {statusSection('Next','next','03',allNext,next,limits.next,'View all next steps')}
    </div>

    {hasPublicWaitingContent(waiting,publicBlockers)&&<section className="blocker-panel"><div className="section-heading"><div><span className="section-number">04</span><h2>Waiting / blockers</h2></div><span className="waiting-badge"><span/>{publicBlockers.length?`${publicBlockers.length} NEEDS ATTENTION`:'WAITING'}</span></div>{waiting.length>0&&cards(waiting)}{publicBlockers.map(blocker=><div className="blocker-row" key={blocker.id}><span className="blocker-icon"><CircleHelp size={18}/></span><div><b>{blocker.title}</b><p>{blocker.explanation}</p></div><span>{blocker.category}</span></div>)}</section>}

    {visible('milestones')&&milestones.length>0&&<PublicMilestones milestones={expandedMilestones} total={milestones.length} limit={limits.milestones} expanded={isExpanded('milestones')} onToggle={()=>toggleExpanded('milestones')}/>}

    {visible('timeline')&&allTimeline.length>0&&<section className="timeline-section"><div className="section-heading"><div><span className="section-number">06</span><h2>Latest updates</h2></div><span className="count-label">{allTimeline.length} PUBLISHED</span></div><div className="timeline-list">{timeline.map((item,index)=><article className="timeline-item" key={item.id}><span className={`timeline-point ${index===0?'current':''}`}/><time>{formatPublicTimestamp(item.display_date,item.display_time)}</time><div><h3>{item.title}</h3><p>{item.summary}</p></div><span className="timeline-category">{item.category}</span></article>)}</div><SectionExpansionControl total={allTimeline.length} shown={timeline.length} limit={limits.timeline} expanded={isExpanded('timeline')} viewAllLabel="Show more" onToggle={()=>toggleExpanded('timeline')}/></section>}
    {updates.length===0&&milestones.length===0&&publicBlockers.length===0&&<p className="empty-report">{emptyMessage}</p>}
  </>
}

