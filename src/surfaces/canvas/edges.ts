// Edge config + kind→style mapping. The canvas renders `triggers`
// (doc→terminal) and `feeds_output_to` (terminal→doc); `context_for`
// reserves its color so it can be added without re-theming later.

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

/// Direction-aware edge kind inference for a freshly drawn connection.
///
/// - doc → terminal : `triggers` (▶ injection target)
/// - terminal → doc : `feeds_output_to` (pty:io batches feed the doc's
///                    runnable-block output sections)
/// - doc → doc      : `context_for` (source doc body becomes a pinned
///                    context block in the target doc's AI prompt)
///
/// Anything else, including connections involving tombstones, is rejected
/// (returns null) so the canvas drops the user's drag without creating an
/// orphan edge.
export function inferKindFromHandles(
  sourceType: "document" | "terminal" | "tombstone" | undefined,
  targetType: "document" | "terminal" | "tombstone" | undefined,
): EdgeKind | null {
  if (sourceType === "document" && targetType === "terminal") return "triggers";
  if (sourceType === "terminal" && targetType === "document") {
    return "feeds_output_to";
  }
  if (sourceType === "document" && targetType === "document") {
    return "context_for";
  }
  return null;
}
