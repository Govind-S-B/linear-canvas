export type LinearIssueShape = {
  id: string; type: "linear-issue"; x: number; y: number;
  props: { w: number; h: number; identifier: string; title: string; status: string; statusType?:string;
    priority: number; labels: string; source?:string; dirty: boolean; conflict: boolean; sample: boolean; pendingDelete?:boolean; unavailable?:boolean };
};
export function statusTone(name:string,type?:string){
 if(type==='started'||/progress|doing/i.test(name))return 'progress';
 if(type==='completed'||/done|complete/i.test(name))return 'done';
 if(type==='canceled'||/cancel|duplicate/i.test(name))return 'canceled';
 if(type==='unstarted'||/todo|to do/i.test(name))return 'todo';
 return 'backlog';
}
export function IssueCard({props:p}: {props: LinearIssueShape["props"]}) {
 return <div className={"issue-card"+(p.conflict?" conflict":"")+(p.pendingDelete?" pending-delete":"")}>
   <div className="card-top"><span>{p.identifier}</span><span>{p.pendingDelete?'PENDING DELETE':p.unavailable?'UNAVAILABLE':p.sample?'SAMPLE':p.conflict?'CONFLICT':p.dirty?'UNSYNCED':''}</span></div>
   <div className="card-title">{p.title}</div>
   <div className="card-bottom"><span className="issue-status" data-tone={statusTone(p.status,p.statusType)}><span aria-hidden="true">◉</span> {p.status}</span><span className="priority">{['—','↑↑','↑','≡','↓'][p.priority]}</span></div>
   <div className="labels" title={[p.source,p.labels].filter(Boolean).join(' · ')}>{p.labels.split(' · ').filter(Boolean).map(label=><span className="label-chip" key={label}>{label}</span>)}{p.source&&<span className="card-source">{p.source}</span>}</div>
 </div>;
}
