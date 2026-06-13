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
  onClose: () => void;
}

export function DocumentNode({ data }: NodeProps) {
  const d = data as unknown as DocumentNodeData;
  return (
    <div
      className={CSS.nodeFrame}
      style={{ width: NODE_SIZE.document.width, height: NODE_SIZE.document.height }}
    >
      <div className={CSS.nodeBody}>
        <DocumentSurface
          path={d.path}
          onClose={d.onClose}
          activeTerminalId={d.triggersTarget}
        />
      </div>
      {/* Documents *emit* `triggers` edges — they're the source of
          injection. */}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
