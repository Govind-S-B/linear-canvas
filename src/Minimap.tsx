import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useValue, type Editor } from "tldraw";
import {
  mapProjection,
  projectBounds,
  toWorld,
  grabOffset,
  dragCenter,
  type Projection,
  type MapPoint,
} from "./minimapMath";

type Gesture = {
  projection: Projection;
  offset: MapPoint;
  rect: DOMRect;
  pointerId: number;
};
export function Minimap({ editor, dock = false }: { editor: Editor; dock?: boolean }) {
  const container = useRef<HTMLElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [frozen, setFrozen] = useState<Projection | null>(null);
  const [open, setOpen] = useState<boolean>();
  const state = useValue(
    "minimap",
    () => ({
      compact: editor.getViewportScreenBounds().w <= 750 ||
        (window.parent !== window && editor.getViewportScreenBounds().h < 650),
      bounds: editor.getCurrentPageBounds(),
      viewport: editor.getViewportPageBounds(),
      zoom: editor.getZoomLevel(),
      selected: new Set(editor.getSelectedShapeIds()),
      shapes: editor
        .getCurrentPageShapes()
        .map((shape) => ({
          id: shape.id,
          bounds: editor.getShapePageBounds(shape),
        }))
        .filter((shape) => !!shape.bounds),
    }),
    [editor],
  );
  const collapsed = !(open ?? !state.compact);
  useEffect(() => setOpen(undefined), [state.compact]);
  useEffect(() => {
    if (!state.compact || collapsed) return;
    const dismiss = (event: globalThis.PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        container.current?.querySelector<HTMLButtonElement>(".minimap-toggle")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [state.compact, collapsed]);
  // Anchor to content, not the camera: an accidentally distant viewport must not shrink the board to a dot.
  const bounds = state.bounds ?? state.viewport;
  const projection = frozen ?? mapProjection(bounds);
  const viewport = projectBounds(state.viewport, projection);
  const outside =
    viewport.x + viewport.w < 0 ||
    viewport.y + viewport.h < 0 ||
    viewport.x > projection.width ||
    viewport.y > projection.height;
  function point(
    event: PointerEvent<SVGSVGElement>,
    rect: DOMRect,
    p: Projection,
  ) {
    return {
      x: ((event.clientX - rect.left) / rect.width) * p.width,
      y: ((event.clientY - rect.top) / rect.height) * p.height,
    };
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const drag = gesture.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    editor.centerOnPoint(
      dragCenter(
        point(event, drag.rect, drag.projection),
        drag.projection,
        drag.offset,
      ),
    );
  }
  function end(event: PointerEvent<SVGSVGElement>) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    setFrozen(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  if (dock !== state.compact) return null;
  return (
    <section
      ref={container}
      className={"minimap" + (collapsed ? " minimap-collapsed" : "") + (state.compact ? " minimap-compact" : "")}
      aria-label="Canvas overview"
    >
      <div className="minimap-heading">
        <button
          className="minimap-toggle"
          aria-label="Overview"
          title="Overview"
          aria-expanded={!collapsed}
          onClick={() => setOpen(collapsed)}
        >
          {state.compact ? (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <path d="M7 7h4v3H7zM14 8h3v5h-3zM7 14h5v3H7z" fill="currentColor" stroke="none" />
              <rect x="10" y="11" width="9" height="8" rx="1" />
            </svg>
          ) : <>Overview <span aria-hidden="true">{collapsed ? "▴" : "▾"}</span></>}
        </button>
        {!state.compact && <span>{Math.round(state.zoom * 100)}%</span>}
      </div>
      {!collapsed && (
        <div className="minimap-content">
          {state.compact && <div className="minimap-popover-title">Overview <span>{Math.round(state.zoom * 100)}%</span></div>}
          <svg
            className="minimap-map"
            aria-label="Navigate canvas overview. Drag the viewport, click to center, or use arrow keys."
            role="application"
            tabIndex={0}
            viewBox="0 0 240 140"
            onPointerDown={(event) => {
              if (event.button !== 0 || gesture.current) return;
              event.preventDefault();
              const rect = event.currentTarget.getBoundingClientRect();
              const offset = grabOffset(
                toWorld(point(event, rect, projection), projection),
                state.viewport,
              );
              gesture.current = {
                projection,
                offset,
                rect,
                pointerId: event.pointerId,
              };
              setFrozen(projection);
              event.currentTarget.setPointerCapture(event.pointerId);
              move(event);
            }}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onKeyDown={(event) => {
              const direction: Record<string, MapPoint> = {
                ArrowLeft: { x: -1, y: 0 },
                ArrowRight: { x: 1, y: 0 },
                ArrowUp: { x: 0, y: -1 },
                ArrowDown: { x: 0, y: 1 },
              };
              const delta = direction[event.key];
              if (!delta) return;
              event.preventDefault();
              const v = state.viewport;
              editor.centerOnPoint({
                x: v.x + v.w / 2 + delta.x * v.w * 0.15,
                y: v.y + v.h / 2 + delta.y * v.h * 0.15,
              });
            }}
          >
            <rect width="240" height="140" className="minimap-background" />
            {state.shapes.map((shape) => {
              const b = projectBounds(shape.bounds!, projection);
              return (
                <rect
                  key={shape.id}
                  x={b.x}
                  y={b.y}
                  width={Math.max(1, b.w)}
                  height={Math.max(1, b.h)}
                  rx={2}
                  className={
                    state.selected.has(shape.id)
                      ? "minimap-shape selected"
                      : "minimap-shape"
                  }
                />
              );
            })}
            <rect
              x={viewport.x}
              y={viewport.y}
              width={viewport.w}
              height={viewport.h}
              className="minimap-viewport"
            />
          </svg>
          <div className="minimap-note">
            {outside
              ? "View is off board — use Fit"
              : "Drag view · Click to navigate"}
          </div>
          <div className="minimap-controls">
            <button aria-label="Zoom out" onClick={() => editor.zoomOut()}>
              −
            </button>
            <button aria-label="Zoom in" onClick={() => editor.zoomIn()}>
              +
            </button>
            <button
              className="minimap-fit"
              aria-label="Fit all shapes in canvas"
              onClick={() => editor.zoomToFit({ animation: { duration: 200 } })}
            >
              Fit board
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
