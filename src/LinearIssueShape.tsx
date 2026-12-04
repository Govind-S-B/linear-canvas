import {
  BaseBoxShapeUtil,
  HTMLContainer,
  Rectangle2d,
  T,
  type TLBaseShape,
} from "tldraw";
export type LinearIssueShape = TLBaseShape<
  "linear-issue",
  {
    w: number;
    h: number;
    identifier: string;
    title: string;
    status: string;
    priority: number;
    labels: string;
    assignee: string;
    dirty: boolean;
    conflict: boolean;
    sample: boolean;
  }
>;
export class LinearIssueShapeUtil extends BaseBoxShapeUtil<LinearIssueShape> {
  static override type = "linear-issue" as const;
  static override props = {
    w: T.number,
    h: T.number,
    identifier: T.string,
    title: T.string,
    status: T.string,
    priority: T.number,
    labels: T.string,
    assignee: T.string,
    dirty: T.boolean,
    conflict: T.boolean,
    sample: T.boolean,
  };
  override getDefaultProps() {
    return {
      w: 282,
      h: 150,
      identifier: "",
      title: "",
      status: "",
      priority: 0,
      labels: "",
      assignee: "",
      dirty: false,
      conflict: false,
      sample: false,
    };
  }
  override canResize() {
    return false;
  }
  override getGeometry(s: LinearIssueShape) {
    return new Rectangle2d({
      width: s.props.w,
      height: s.props.h,
      isFilled: true,
    });
  }
  override component(s: LinearIssueShape) {
    const p = s.props;
    return (
      <HTMLContainer className={"issue-card" + (p.conflict ? " conflict" : "")}>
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
      </HTMLContainer>
    );
  }
  override getIndicatorPath(s: LinearIssueShape) {
    return new Path2D(`M0 0H${s.props.w}V${s.props.h}H0Z`);
  }
}

declare module "tldraw" {
  interface TLGlobalShapePropsMap {
    "linear-issue": LinearIssueShape["props"];
  }
}
