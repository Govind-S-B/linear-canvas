export type LinearIssueShape = {
  id: string; type: "linear-issue"; x: number; y: number;
  props: { w: number; h: number; identifier: string; title: string; status: string;
    priority: number; labels: string; assignee: string; dirty: boolean; conflict: boolean; sample: boolean };
};
export function IssueCard({props}: {props: LinearIssueShape["props"]}) {
    const p = props;
    return (
      <div className={"issue-card" + (p.conflict ? " conflict" : "")}>
        <div className="card-top">
          <span>{p.identifier}</span>
          <span>
            {p.sample
              ? "SAMPLE"
              : p.conflict
                ? "CONFLICT"
                : p.dirty
                  ? "UNPUSHED"
                  : ""}
          </span>
        </div>
        <div className="card-title">{p.title}</div>
        <div className="card-bottom">
          <span className="status-dot">◉</span>
          <span>{p.status}</span>
          <span className="priority">
            {["—", "↑↑", "↑", "≡", "↓"][p.priority]}
          </span>
          <span className="avatar">
            {p.assignee
              .split(" ")
              .map((s) => s[0])
              .join("")
              .slice(0, 2) || "–"}
          </span>
        </div>
        <div className="labels">{p.labels}</div>
      </div>
    );
  }
