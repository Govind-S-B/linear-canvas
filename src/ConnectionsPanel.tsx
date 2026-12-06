import { useEffect, useRef, useState } from "react";
import { destinationLabel, availableTeams, type Board } from "./types";
import { type Editor, useValue } from "./legacyCanvas";
export function ConnectionsPanel({ board, busy, run, refresh, close, connect, editor }: {
  board: Board; busy: boolean; run: (action: string, input?: object) => Promise<void>;
  refresh: () => Promise<void>; close: () => void; connect: () => void; editor?: Editor;
}) {
  const teams=availableTeams(board);
  const [selected, setSelected] = useState(board.importTeamIds ?? teams.map(t => t.id));
  const [defaultTeam, setDefaultTeam] = useState(board.defaultTeamId ?? "");
  const [removing,setRemoving]=useState<string>();
  const panel=useRef<HTMLElement>(null);
  useEffect(()=>{panel.current?.focus();},[]);
  useEffect(() => {
    setSelected(board.importTeamIds ?? availableTeams(board).map(t => t.id));
    setDefaultTeam(board.defaultTeamId ?? "");
  }, [board.revision]);
  return <section ref={panel} tabIndex={-1} role="dialog" className="connections-panel" aria-label="Settings" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close();}}}>
    <div className="connections-heading"><h2>Settings</h2><button aria-label="Close settings" onClick={close}>×</button></div>
    {editor && <Appearance editor={editor}/>}
    <div className="section-heading"><h3>Linear connections</h3><button disabled={busy} onClick={connect}>Add workspace ↗</button></div>
    <p>Manage API keys and choose the teams to pull into this canvas.</p>
    {(board.workspaces ?? []).map(workspace => <fieldset key={workspace.id} disabled={busy} className="workspace-settings">
      <legend>{workspace.name}</legend>
      {workspace.connected!==false ? <>
        {board.teams.filter(t => t.workspaceId === workspace.id).map(team => <label className="import-team" key={team.id}>
          <input type="checkbox" checked={selected.includes(team.id)} onChange={e => setSelected(ids => e.target.checked ? [...ids,team.id] : ids.filter(id => id !== team.id))}/>
          <span>{team.name}{team.key && <small>{team.key}</small>}</span>
        </label>)}
        {removing===workspace.id ? <div className="disconnect-confirm">
          <p>Remove this saved API key? Cards and edits stay here. Pull and Push for this workspace stop until you reconnect.</p>
          <button className="danger" onClick={()=>void run('disconnect',{workspaceId:workspace.id}).then(()=>setRemoving(undefined)).catch(()=>{})}>Remove connection</button>
          <button onClick={()=>setRemoving(undefined)}>Cancel</button>
        </div> : <div className="workspace-actions"><button onClick={connect}>Replace API key ↗</button><button className="danger" onClick={()=>setRemoving(workspace.id)}>Disconnect</button></div>}
      </> : <div className="workspace-actions"><span className="muted">Disconnected · cards retained</span><button onClick={connect}>Reconnect ↗</button></div>}
    </fieldset>)}
    {!board.workspaces?.length && <p>No workspaces connected yet.</p>}
    {!!teams.length && <label className="default-destination">Default for new issues
      <select aria-label="Default issue destination" value={defaultTeam} disabled={busy} onChange={e => setDefaultTeam(e.target.value)}>
        <option value="">Choose workspace / team</option>
        {teams.map(t => <option key={t.id} value={t.id}>{destinationLabel(board,t.id)}</option>)}
      </select>
    </label>}
    <p className="connections-hint">Unchecking a team keeps its cards. Push uses each card’s original workspace. Keys are entered privately in the local setup page.</p>
    <div className="connections-actions">
      <button disabled={busy} onClick={() => void refresh()}>Refresh connections</button>
      <button className="primary" disabled={busy || !teams.length} onClick={() => void run("preferences", { ...(defaultTeam?{defaultTeamId: defaultTeam}:{}), importTeamIds: selected }).then(close).catch(() => {})}>Save</button>
    </div>
  </section>;
}
function Appearance({editor}:{editor:Editor}){
  const settings=useValue('settings',()=>editor.app.settings,[editor]);
  return <div className="appearance-settings"><h3>Canvas</h3>
    <label>Appearance<select aria-label="Appearance" value={settings.isDarkMode?'dark':'light'} onChange={e=>editor.app.setSetting('isDarkMode',e.target.value==='dark')}><option value="light">Light</option><option value="dark">Dark</option></select></label>
    <label>Dock position<select aria-label="Dock position" value={settings.dockPosition} onChange={e=>editor.app.setSetting('dockPosition',e.target.value as typeof settings.dockPosition)}>{['bottom','left','right','top'].map(side=><option key={side} value={side}>{side[0].toUpperCase()+side.slice(1)}</option>)}</select></label>
  </div>;
}
