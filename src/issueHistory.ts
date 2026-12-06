import { fields, sameValue, type Issue, type EditKey } from './types';
export type IssueEdit = {id:string;before:Partial<Issue>;after:Partial<Issue>};
export function issueEdit(before:Issue,after:Issue):IssueEdit {
 const keys:EditKey[]=[...fields,...(!before.baseline?['teamId' as const]:[])];
 const changed=keys.filter(key=>!sameValue(before[key],after[key]));
 return {id:before.id,before:Object.fromEntries(changed.map(k=>[k,before[k]??(k==='labelIds'?[]:'')])),after:Object.fromEntries(changed.map(k=>[k,after[k]??(k==='labelIds'?[]:'')]))};
}
export function historyInput(edit:IssueEdit,direction:'undo'|'redo') {
 return {id:edit.id,...(direction==='undo'?edit.before:edit.after),expected:direction==='undo'?edit.after:edit.before};
}
