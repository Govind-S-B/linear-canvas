import { useEffect, useState } from "react";
import { destinationLabel, type Board } from "./types";
export function ConnectionsPanel({ board, busy, run, refresh, close, connect }: {
  board: Board; busy: boolean; run: (action: string, input?: object) => Promise<void>;
  refresh: () => Promise<void>; close: () => void; connect: () => void;
}) {
  const [selected, setSelected] = useState(board.importTeamIds ?? board.teams.map(t => t.id));
  const [defaultTeam, setDefaultTeam] = useState(board.defaultTeamId ?? "");
  useEffect(() => {
    setSelected(board.importTeamIds ?? board.teams.map(t => t.id));
    setDefaultTeam(board.defaultTeamId ?? "");
  }, [board.revision]);
  return <section className="connections-panel" aria-label="Linear connections">
    <div className="connections-heading"><h2>Connections</h2><button aria-label="Close connections" onClick={close}>×</button></div>
    <p>One canvas, multiple workspaces. Choose which teams Pull imports.</p>
    {(board.workspaces ?? []).map(workspace => <fieldset key={workspace.id} disabled={busy}>
      <legend>{workspace.name}</legend>
      {board.teams.filter(t => t.workspaceId === workspace.id).map(team => <label className="import-team" key={team.id}>
        <input type="checkbox" checked={selected.includes(team.id)} onChange={e => setSelected(ids => e.target.checked ? [...ids,team.id] : ids.filter(id => id !== team.id))}/>
        <span>{team.name}{team.key && <small>{team.key}</small>}</span>
      </label>)}
    </fieldset>)}
    {!board.workspaces?.length && <p>No workspaces connected yet.</p>}
    <label className="default-destination">New issues default to
      <select aria-label="Default issue destination" value={defaultTeam} disabled={busy} onChange={e => setDefaultTeam(e.target.value)}>
        <option value="">Choose workspace / team</option>
        {board.teams.map(t => <option key={t.id} value={t.id}>{destinationLabel(board,t.id)}</option>)}
      </select>
    </label>
    <p className="connections-hint">Existing cards stay on the board when you uncheck a team. Push always uses each card’s original workspace.</p>
    <div className="connections-actions">
      <button disabled={busy} onClick={connect}>Add workspace</button>
      <button disabled={busy} onClick={() => void refresh()}>Refresh connections</button>
      <button className="primary" disabled={busy || !defaultTeam} onClick={() => void run("preferences", { defaultTeamId: defaultTeam, importTeamIds: selected }).then(close).catch(() => {})}>Save</button>
    </div>
  </section>;
}
