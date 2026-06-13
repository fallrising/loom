// Edge config + kind→style mapping. The canvas only renders `triggers`
// today; `feeds_output_to` and `context_for` reserve their colors so they
// can be added without re-theming the canvas later.

import type { Edge, EdgeMarker } from "@xyflow/react";
import { MarkerType } from "@xyflow/react";

export type EdgeKind = "triggers" | "feeds_output_to" | "context_for";

export const EDGE_PALETTE: Record<EdgeKind, string> = {
  triggers: "#5a8aff",
  feeds_output_to: "#5ad08a",
  context_for: "#d09a5a",
};

export const EDGE_LABEL: Record<EdgeKind, string> = {
  triggers: "▶",
  feeds_output_to: "⇠",
  context_for: "≈",
};

export function edgeStyleFor(kind: EdgeKind): {
  style: Edge["style"];
  markerEnd: EdgeMarker;
  label: string;
} {
  const color = EDGE_PALETTE[kind];
  return {
    style: { stroke: color, strokeWidth: 2 },
    markerEnd: { type: MarkerType.ArrowClosed, color },
    label: EDGE_LABEL[kind],
  };
}

/// Default kind for a freshly user-drawn connection. Today doc→terminal
/// is the only legal direction so it's always `triggers`.
export function inferKindFromHandles(
  sourceType: "document" | "terminal" | "tombstone" | undefined,
  targetType: "document" | "terminal" | "tombstone" | undefined,
): EdgeKind | null {
  if (sourceType === "document" && targetType === "terminal") {
    return "triggers";
  }
  return null;
}
