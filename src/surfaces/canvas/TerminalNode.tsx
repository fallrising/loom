import { Handle, Position, type NodeProps } from "@xyflow/react";

import type { SessionId } from "../../contracts/SessionId";
import { TerminalView } from "../../Terminal";

import { CSS, NODE_SIZE } from "./config";

export interface TerminalNodeData {
  sessionId: SessionId;
  /// Spawn config preserved so persistence can save terminals as
  /// tombstones (the only durable form, since session IDs are ephemeral).
  cwd: string;
  cmd: string | null;
  shell: string;
  onKill: () => void;
  onClose: () => void;
  exitCode?: number | null;
}

export function TerminalNode({ data }: NodeProps) {
  const d = data as unknown as TerminalNodeData;
  return (
    <div
      className={CSS.nodeFrame}
      style={{ width: NODE_SIZE.terminal.width, height: NODE_SIZE.terminal.height }}
    >
      {/* Terminals receive `triggers` edges (left handle) and emit
          `feeds_output_to` edges (right handle). */}
      <Handle type="target" position={Position.Left} id="in" />
      <Handle type="source" position={Position.Right} id="out" />
      <div className={CSS.nodeHeader}>
        <strong>terminal</strong>
        <span className="sid">{d.sessionId}</span>
        <button onClick={d.onKill}>kill</button>
        <button onClick={d.onClose}>close</button>
        {d.exitCode !== undefined && (
          <span className="meta">exited (code={String(d.exitCode)})</span>
        )}
      </div>
      {/* `nodrag nowheel` are react-flow conventions: pointer / wheel
          events here pass through to xterm so the user can type, select
          text, and scroll without dragging or zooming the canvas. */}
      <div className={`${CSS.nodeBody} nodrag nowheel`}>
        <TerminalView sessionId={d.sessionId} />
      </div>
    </div>
  );
}
