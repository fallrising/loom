import { Handle, Position, type NodeProps } from "@xyflow/react";

import type { SessionId } from "../../contracts/SessionId";
import { TerminalView } from "../../Terminal";

import { CSS, NODE_SIZE } from "./config";

export interface TerminalNodeData {
  sessionId: SessionId;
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
      {/* Terminals receive `triggers` edges — they're the *target* of
          injection. */}
      <Handle type="target" position={Position.Left} />
      <div className={CSS.nodeHeader}>
        <strong>terminal</strong>
        <span className="sid">{d.sessionId}</span>
        <button onClick={d.onKill}>kill</button>
        <button onClick={d.onClose}>close</button>
        {d.exitCode !== undefined && (
          <span className="meta">exited (code={String(d.exitCode)})</span>
        )}
      </div>
      <div className={CSS.nodeBody}>
        <TerminalView sessionId={d.sessionId} />
      </div>
    </div>
  );
}
