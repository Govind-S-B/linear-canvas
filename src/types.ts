export const fields = ["title", "description", "stateId", "priority", "labelIds"] as const;
export type Field = (typeof fields)[number];
export type Values = {
  title: string;
  description: string;
  stateId: string;
  priority: number;
  labelIds?: string[];
};
export type Issue = Values & {
  id: string;
  identifier: string;
  workspaceId?: string;
  teamId: string;
  status: string;
  labels: string[];
  assignee: string;
  baseline: Values | null;
  remote?: Values;
  conflicts: Field[];
  sample?: boolean;
  archivedAt?: string | null;
  autoArchivedAt?: string | null;
  trashed?: boolean;
  pendingDelete?: boolean;
  inactive?: "local" | "archived" | "trashed";
  unavailable?: boolean;
  removalConflict?: "archived" | "trashed";
};
export type Board = {
  revision: number;
  layoutRevision?: number;
  issues: Issue[];
  snapshot: unknown;
  workspaces?: { id: string; name: string; urlKey?: string; connected?: boolean }[];
  defaultTeamId?: string;
  importTeamIds?: string[];
  teams: { id: string; name: string; key?: string; workspaceId?: string; labels?: {id:string;name:string;color?:string}[]; states: { id: string; name: string; color?:string; type?:string }[] }[];
  connected: boolean;
};
export function dirty(i: Issue) {
  return !i.inactive && (!!i.pendingDelete || !i.baseline || fields.some((f) => !sameValue(i[f], i.baseline![f])));
}
export function values(i: Values): Values {
  return {
    title: i.title,
    description: i.description,
    stateId: i.stateId,
    priority: i.priority,
    labelIds: i.labelIds ?? [],
  };
}
export function merge(local: Issue, remote: Issue): Issue {
  const result = {
    ...remote,
    pendingDelete: local.pendingDelete,
    inactive: local.inactive,
    baseline: values(remote),
    conflicts: [] as Field[],
    remote: values(remote),
  };
  for (const f of fields) {
    if (!local.baseline) {
      if (f === "stateId" && !local.stateId) continue;
      if (!sameValue(local[f], remote[f])) result.conflicts.push(f);
      (result as any)[f] = local[f];
    } else if (!sameValue(local[f], local.baseline[f])) {
      if (
        (!sameValue(remote[f], local.baseline[f]) || local.conflicts.includes(f)) &&
        !sameValue(remote[f], local[f])
      )
        result.conflicts.push(f);
      (result as any)[f] = local[f];
    }
  }
  if (!sameValue(result.labelIds,remote.labelIds))result.labels=local.labels;
  if (result.stateId !== remote.stateId) result.status = local.status;
  return result;
}

export type EditKey = Field | "teamId";
export type IssueDraft = {
  patch: Partial<Values & { teamId: string }>;
  expected: Partial<Values & { teamId: string }>;
};
export function changeDraft(
  draft: IssueDraft | undefined,
  issue: Issue,
  key: EditKey,
  value: string | number | string[],
): IssueDraft {
  const next: IssueDraft = {
    patch: { ...draft?.patch },
    expected: { ...draft?.expected },
  };
  for (const [field, updated] of (key === "teamId"
    ? [
        [key, value],
        ["stateId", ""],
        ["labelIds", []],
      ]
    : [[key, value]]) as [EditKey, string | number | string[]][]) {
    if (!(field in next.expected)) (next.expected as any)[field] = issue[field] ?? (field==='labelIds'?[]:issue[field]);
    (next.patch as any)[field] = updated;
  }
  return next;
}
export function draftConflicts(
  draft: IssueDraft | undefined,
  issue: Issue,
): EditKey[] {
  return draft
    ? (Object.keys(draft.patch).filter(
        (key) =>
          !sameValue(draft.expected[key as EditKey], issue[key as EditKey]) &&
          !sameValue(draft.patch[key as EditKey], issue[key as EditKey]),
      ) as EditKey[])
    : [];
}

export function destinationLabel(board: Board, teamId: string) {
  const team = board.teams.find(t => t.id === teamId);
  const workspace = board.workspaces?.find(w => w.id === team?.workspaceId);
  return [workspace?.name, team?.key || team?.name].filter(Boolean).join(" / ") || "Choose destination";
}

export function availableTeams(board: Board) {
  return board.teams.filter(t=>!t.workspaceId || board.workspaces?.some(w=>w.id===t.workspaceId && w.connected!==false));
}

export function sameValue(a: unknown,b: unknown) {
  if(Array.isArray(a)||Array.isArray(b))return JSON.stringify([...(a as string[] ?? [])].sort())===JSON.stringify([...(b as string[] ?? [])].sort());
  return a===b;
}
export type Review = { token:string; direction:'pull'|'push'; rows:{id:string; before:Issue|null; after:Issue; remote?:Issue|null; conflicts:string[]; error?:string; operation?: "delete" | "archive" | "trash" | "unavailable" | "restore"; needsResolution?:boolean}[]; };

export function remoteRemoval(i: Issue) { return i.trashed ? "trashed" as const : i.archivedAt || i.autoArchivedAt ? "archived" as const : undefined; }
