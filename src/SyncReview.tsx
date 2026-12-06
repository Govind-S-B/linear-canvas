import { useEffect, useRef, useState } from 'react';
import { fields, sameValue, destinationLabel, type Board, type Review, type Issue, type Field } from './types';
function display(board:Board,issue:Issue,key:Field,value:unknown){
 const team=board.teams.find(t=>t.id===issue.teamId);
 if(key==='stateId')return team?.states.find(s=>s.id===value)?.name || String(value||'Default');
 if(key==='priority')return ['None','Urgent','High','Normal','Low'][Number(value)] ?? String(value);
 if(key==='labelIds')return ((value??[]) as string[]).map(id=>team?.labels?.find(l=>l.id===id)?.name??issue.labels[issue.labelIds?.indexOf(id)??-1]??id).join(', ')||'No labels';
 return String(value||'Empty');
}
const names:Record<Field,string>={title:'Title',description:'Description',stateId:'Status',priority:'Priority',labelIds:'Labels'};
export function SyncReview({board,review,busy,close,confirm,revert}:{board:Board;review:Review;busy:boolean;close:()=>void;confirm:(ids:string[],resolutions:Record<string,"discard"|"recover">)=>void;revert:(issue:Issue,key?:Field)=>void}){
 const [selected,setSelected]=useState(()=>review.rows.filter(r=>!r.error && (review.direction==='pull'||!r.conflicts.length)).map(r=>r.id));
 const dialog=useRef<HTMLDivElement>(null),restore=useRef<HTMLElement|null>(null);
 useEffect(()=>{restore.current=document.activeElement as HTMLElement;dialog.current?.focus();return()=>restore.current?.focus();},[]);
 useEffect(()=>setSelected(ids=>ids.filter(id=>review.rows.some(r=>r.id===id&&!r.error&&(review.direction==='pull'||!r.conflicts.length)))),[review.token]);
 const [resolutions,setResolutions]=useState<Record<string,"discard"|"recover">>({});
 const push=review.direction==='push';
 return <div className="modal-backdrop" onPointerDown={e=>e.stopPropagation()}>
  <div ref={dialog} className="sync-review" role="dialog" aria-modal="true" aria-label={push?'Review push':'Review pull'} tabIndex={-1} onKeyDown={e=>{
   if(e.key==='Escape'&&!busy){e.stopPropagation();close();}
   if(e.key==='Tab'){const items=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]'));const first=items[0],last=items.at(-1);if(e.shiftKey&&(document.activeElement===first||document.activeElement===e.currentTarget)){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===e.currentTarget)){e.preventDefault();first?.focus();}}
  }}>
   <div className="review-heading"><div><h2>{push?'Review push':'Review pull'}</h2><p>{push?'Canvas → Linear · Only checked issues will be sent.':'Linear → Canvas · Skip anything you don’t want to import.'}</p></div><button disabled={busy} aria-label="Close sync review" onClick={close}>×</button></div>
   <div className="review-scroll">
    {!review.rows.length&&<p className="review-empty">{push?'Nothing to push. Your saved issues are up to date.':'No issue changes. Pull will refresh team statuses and labels.'}</p>}
    {review.rows.map(row=>{
     const keys=fields.filter(key=>row.operation==='delete'||!row.before||!sameValue(row.before[key],row.after[key])||row.conflicts.includes(key));
     return <article className="review-issue" key={row.id}>
      <div className="review-issue-heading"><input aria-label={`Include ${row.after.identifier} ${row.after.title}`} type="checkbox" checked={selected.includes(row.id)} disabled={busy||!!row.error||(push&&!!row.conflicts.length)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,row.id]:ids.filter(id=>id!==row.id))}/><div><b>{row.after.identifier} · {row.after.title}</b><small>{destinationLabel(board,row.after.teamId)} · {row.operation==='restore'?'Restored in Linear — return to board':row.operation==='delete'?'Delete in Linear (recoverable trash)':row.operation==='archive'?'Archived in Linear — remove from board':row.operation==='trash'?'Trashed in Linear — remove from board':row.operation==='unavailable'?'Unavailable — retain local content':!row.before?(push?'Create issue':'New issue'):'Update issue'}</small></div>{push&&row.operation==='delete'&&<button disabled={busy} onClick={()=>revert(row.after)}>Restore</button>}{push&&!row.before&&<button disabled={busy} onClick={()=>revert(row.after)}>Discard draft</button>}</div>
      {row.operation==='unavailable'&&<p className="review-warning">Linear did not return this issue. This does not confirm deletion. Keep local content and check access or scope in Settings.</p>}
      {row.operation==='delete'&&row.remote&&<p className="review-warning">Confirm deletion of the latest Linear version: {row.remote.title} · {row.remote.status}. This will move the issue to recoverable trash.</p>}
      {row.needsResolution&&<div className="review-warning"><p>This removal conflicts with local edits. Choose explicitly before applying.</p><select aria-label={`Resolve removal ${row.after.identifier}`} value={resolutions[row.id]??''} onChange={e=>setResolutions(r=>({...r,[row.id]:e.target.value as 'discard'|'recover'}))}><option value="">Preserve edits — choose resolution</option><option value="discard">Discard local edits</option><option value="recover">Recover as a new unsynced draft</option></select></div>}
      {row.error&&<p className="review-warning">{row.error}</p>}
      {!!row.conflicts.length&&<p className="review-warning">{push?'Resolve these conflicts in issue details before pushing:':'Local edits are preserved. Conflicts to resolve after pulling:'} {row.conflicts.map(k=>names[k as Field]||k).join(', ')}</p>}
      {keys.map(key=><div className="review-field" key={key}><div className="review-field-heading"><b>{names[key]}</b>{push&&row.before&&row.operation!=='delete'&&<button disabled={busy} onClick={()=>revert(row.after,key)}>Revert</button>}</div>{row.before&&<div className="review-before"><span>Before</span><p>{display(board,row.before,key,row.before[key])}</p></div>}<div className="review-after"><span>{row.operation==='delete'?'In Linear':push?'Send':'Receive'}</span><p>{display(board,((!push&&row.conflicts.includes(key))||row.operation==='delete')&&row.remote?row.remote:row.after,key,((!push&&row.conflicts.includes(key))||row.operation==='delete')&&row.remote?row.remote[key]:row.after[key])}</p></div></div>)}
      {!keys.length&&!row.operation&&<p className="muted">Refresh remote baseline and conflict information.</p>}
     </article>;
    })}
   </div>
   <div className="review-actions"><span>{selected.length} of {review.rows.length} issues selected</span><button disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy||(push&&!selected.length)||review.rows.some(r=>selected.includes(r.id)&&r.needsResolution&&!resolutions[r.id])} onClick={()=>confirm(selected,resolutions)}>{busy?'Working…':push?`Push ${selected.length} ${selected.length===1?'issue':'issues'}`:`Pull ${selected.length} ${selected.length===1?'issue':'issues'}`}</button></div>
  </div>
 </div>;
}
