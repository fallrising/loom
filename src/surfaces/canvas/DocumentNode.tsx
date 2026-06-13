import { Handle, Position, type NodeProps } from "@xyflow/react";

import type { SessionId } from "../../contracts/SessionId";
import { DocumentSurface } from "../document";

import { CSS, NODE_SIZE } from "./config";

export interface DocumentNodeData {
  path: string;
  /// Resolved D-6 target: outgoing `triggers` edge target (if any),
  /// else the canvas-level active terminal fallback. The canvas owns
  /// resolution; the node just receives the answer.
  triggersTarget: SessionId | null;
  /// Sessions whose Pin-snapshot path should land in this doc — derived
  /// from incoming `feeds_output_to` edges. Currently unused; reserved
  /// for the Pin button (TDD §8 step 5, not yet implemented). We keep
  /// the data flowing so that when Pin lands it's a one-line wire-up.
  feedingTerminalIds: SessionId[];
  onClose: () => void;
}

export function DocumentNode({ data }: NodeProps) {
  const d = data as unknown as DocumentNodeData;
  return (
    <div
      className={CSS.nodeFrame}
      style={{ width: NODE_SIZE.document.width, height: NODE_SIZE.document.height }}
    >
      {/* Left handle accepts `feeds_output_to` from a terminal. */}
      <Handle type="target" position={Position.Left} id="in" />
      {/* Tiny header acts as the drag handle for this node. The body
          below is `nodrag`, which would otherwise leave nothing for
          react-flow to grab. */}
      <div className={CSS.nodeHeader}>
        <strong>document</strong>
        <span className="sid">{d.path}</span>
      </div>
      {/* `nodrag nowheel` so editor input, selection, and scrolling go
          to CodeMirror instead of the canvas drag layer. */}
      <div className={`${CSS.nodeBody} nodrag nowheel`}>
        <DocumentSurface
          path={d.path}
          onClose={d.onClose}
          activeTerminalId={d.triggersTarget}
        />
      </div>
      {/* Right handle emits `triggers` to a terminal. */}
      <Handle type="source" position={Position.Right} id="out" />
    </div>
  );
}
