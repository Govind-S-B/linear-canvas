import type { Issue } from "../src/types.js";
const selection =
  "id identifier title description priority archivedAt autoArchivedAt trashed team { id } state { id name } labels { nodes { id name } }";
export class Linear {
  constructor(
    private key = process.env.LINEAR_API_KEY || "",
    private request: typeof fetch = fetch,
  ) {}
  get connected() {
    return !!this.key;
  }
  async query(query: string, variables: object = {}) {
    if (!this.key)
      throw new Error(
        "No Linear key is configured. Choose Connect Linear to set up access.",
      );
    const response = await this.request("https://api.linear.app/graphql", {
      method: "POST",
      headers: { Authorization: this.key, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok)
      throw new Error(
        response.status === 401 || response.status === 403
          ? "Linear authorization failed. Choose Reconnect Linear and verify a valid API key."
          : `Linear request failed (${response.status}). Try again.`,
      );
    const body = (await response.json()) as any;
    if (body.errors?.length===1 && body.errors[0].message==='Entity not found: Issue' && body.errors[0].extensions?.code==='INPUT_ERROR')throw Object.assign(new Error('Issue not found'),{issueNotFound:true});
    if (body.errors)
      throw new Error(
        "Linear rejected the request. If access expired or was revoked, choose Reconnect Linear and verify your key; otherwise check field permissions.",
      );
    return body.data;
  }
  normalize(n: any): Issue {
    return {
      id: n.id,
      archivedAt:n.archivedAt, autoArchivedAt:n.autoArchivedAt, trashed:n.trashed,
      identifier: n.identifier,
      title: n.title,
      description: n.description || "",
      priority: n.priority,
      stateId: n.state.id,
      teamId: n.team.id,
      status: n.state.name,
      labels: n.labels.nodes.map((x: any) => x.name),
      labelIds: n.labels.nodes.map((x: any) => x.id).filter(Boolean),
      assignee: n.assignee?.name || "",
      baseline: null,
      conflicts: [],
    };
  }
  async organization() {
    const d = await this.query("query{organization{id name urlKey}}");
    return d.organization as { id: string; name: string; urlKey: string };
  }
  async all(teamIds?: string[]) {
    let after: null | string = null;
    const issues: Issue[] = [];
    do {
      const d = await this.query(
        `query($after:String,$filter:IssueFilter){issues(first:100,after:$after,includeArchived:false,filter:$filter){nodes{${selection}} pageInfo{hasNextPage endCursor}}}`,
        { after, filter: teamIds ? { team: { id: { in: teamIds } } } : undefined },
      );
      issues.push(...d.issues.nodes.map((n: any) => this.normalize(n)));
      after = d.issues.pageInfo.hasNextPage
        ? d.issues.pageInfo.endCursor
        : null;
    } while (after);
    return issues;
  }
  async teams() {
    let after: null | string = null;
    const result: any[] = [];
    do {
      const d = await this.query(
        "query($after:String){teams(first:100,after:$after){nodes{id name key states{nodes{id name color type}}} pageInfo{hasNextPage endCursor}}}",
        { after },
      );
      result.push(
        ...d.teams.nodes.map((t: any) => ({ ...t, states: t.states.nodes })),
      );
      after = d.teams.pageInfo.hasNextPage ? d.teams.pageInfo.endCursor : null;
    } while (after);
    const labels=await this.labels();
    return result.map(t=>({...t,labels:labels.filter((l:any)=>!l.team || l.team.id===t.id).map(({team,...label}:any)=>label)}));
  }
  async labels() {
    let after:null|string=null;
    const labels:any[]=[];
    do {
      const d=await this.query('query($after:String){issueLabels(first:100,after:$after){nodes{id name color team{id}} pageInfo{hasNextPage endCursor}}}',{after});
      labels.push(...d.issueLabels.nodes);
      after=d.issueLabels.pageInfo.hasNextPage?d.issueLabels.pageInfo.endCursor:null;
    } while(after);
    return labels;
  }
  async get(id: string) {
    const d = await this.query(`query($id:String!){issue(id:$id){${selection}}}`, {id}).catch(e=>{if(e.issueNotFound)return {issue:null};throw e;});
    return d.issue ? this.normalize(d.issue) : null;
  }
  async assertNoChildren(id:string) {
    let after:string|null=null;
    do {
      const d=await this.query(`query($id:String!,$after:String){issue(id:$id){children(first:100,after:$after,includeArchived:true){nodes{id archivedAt autoArchivedAt trashed} pageInfo{hasNextPage endCursor}}}}`,{id,after});
      if(!d.issue)throw new Error('Deletion blocked: issue unavailable. Reconnect in Settings and retry.');
      if(d.issue.children.nodes.some((c:any)=>!c.archivedAt&&!c.autoArchivedAt&&!c.trashed))throw new Error('Deletion blocked: this issue has unarchived children. Handle these in Linear to avoid cascading deletion.');
      after=d.issue.children.pageInfo.hasNextPage?d.issue.children.pageInfo.endCursor:null;
    }while(after);
  }
  async trash(id:string) {
    const d=await this.query('mutation($id:String!){issueDelete(id:$id,permanentlyDelete:false){success}}',{id});
    if(!d.issueDelete.success)throw new Error('Deletion failed. Check deletion permission in Settings and retry.');
  }
  async create(i: Issue) {
    const d = await this.query(
      `mutation($input:IssueCreateInput!){issueCreate(input:$input){success issue{${selection}}}}`,
      {
        input: {
          id: i.id,
          teamId: i.teamId,
          title: i.title,
          description: i.description,
          priority: i.priority,
          labelIds:i.labelIds ?? [],
          ...(i.stateId ? { stateId: i.stateId } : {}),
        },
      },
    );
    if (!d.issueCreate.success) throw new Error("Create failed");
    return this.normalize(d.issueCreate.issue);
  }
  async update(id: string, input: object) {
    const d = await this.query(
      `mutation($id:String!,$input:IssueUpdateInput!){issueUpdate(id:$id,input:$input){success issue{${selection}}}}`,
      { id, input },
    );
    if (!d.issueUpdate.success) throw new Error("Update failed");
    return this.normalize(d.issueUpdate.issue);
  }
}
