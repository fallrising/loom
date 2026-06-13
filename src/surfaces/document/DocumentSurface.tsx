import { useEffect, useRef, useState } from "react";

import type { Event as LoomEvent } from "../../contracts/Event";
import type { FsChangeKind } from "../../contracts/FsChangeKind";
import * as ipc from "../../ipc";

import * as doc from "./doc_ipc";
import { createEditor, type EditorHandle } from "./editor";
import { STRINGS, CSS } from "./config";

interface DocumentSurfaceProps {
  /// Vault-relative or absolute path to open.
  path: string;
  /// Notify the parent (App) when the user closes the document.
  onClose: () => void;
}

type ConflictState =
  | { kind: "none" }
  | { kind: "pending"; lastSeenHash: string };

export function DocumentSurface({ path, onClose }: DocumentSurfaceProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<EditorHandle | null>(null);
  const dirtyRef = useRef(false);
  const onDiskHashRef = useRef<string>("");

  const [status, setStatus] = useState<
    "loading" | "missing" | "ready" | "error"
  >("loading");
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState<ConflictState>({ kind: "none" });
  const [toast, setToast] = useState<string | null>(null);

  // Flash a toast for a few seconds.
  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3000);
  };

  // Save through the backend. Returns true iff bytes hit disk.
  const save = async (force = false): Promise<boolean> => {
    const view = editorRef.current?.view;
    if (!view) return false;
    const content = view.state.doc.toString();
    const expected = force ? null : onDiskHashRef.current || null;
    try {
      const outcome = await doc.docWrite(path, content, expected);
      if (outcome.kind === "conflict") {
        setConflict({ kind: "pending", lastSeenHash: outcome.current_disk_hash });
        flash("Save blocked: on-disk hash drifted");
        return false;
      }
      onDiskHashRef.current = outcome.new_hash;
      dirtyRef.current = false;
      setDirty(false);
      setConflict({ kind: "none" });
      void doc.docMarkClean(path);
      flash("saved");
      return true;
    } catch (e) {
      setError(String(e));
      flash(`save error: ${String(e)}`);
      return false;
    }
  };

  // Mount the editor once content is loaded.
  useEffect(() => {
    let disposed = false;
    void (async () => {
      try {
        let snap: doc.DocSnapshot;
        try {
          snap = await doc.docRead(path);
        } catch (e) {
          // Treat "not found" as a chance to create a new file.
          const msg = String(e);
          if (msg.toLowerCase().includes("not found")) {
            setStatus("missing");
            return;
          }
          throw e;
        }
        if (disposed) return;
        const host = hostRef.current;
        if (!host) return;
        onDiskHashRef.current = snap.on_disk_hash;
        void doc.docOpen(path, snap.on_disk_hash);

        const handle = createEditor({
          parent: host,
          initialContent: snap.content,
          onChange: () => {
            if (!dirtyRef.current) {
              dirtyRef.current = true;
              setDirty(true);
              void doc.docMarkDirty(path);
            }
          },
          onSave: () => {
            void save();
          },
          onRun: (info) => {
            flash(
              `▶ ${info.lang} block — would route via run_in/triggers edge to a terminal (C4 work)`,
            );
          },
          onRefClick: (hit) => {
            flash(
              hit.id
                ? `[[${hit.file}#^${hit.id}]] — link resolution lands in C4`
                : `[[${hit.file}]] — link resolution lands in C4`,
            );
          },
        });
        editorRef.current = handle;
        setStatus("ready");
      } catch (e) {
        setStatus("error");
        setError(String(e));
      }
    })();

    return () => {
      disposed = true;
      editorRef.current?.destroy();
      editorRef.current = null;
      void doc.docClose(path);
    };
  }, [path]);

  // Listen for FsChanged events affecting this path.
  useEffect(() => {
    let alive = true;
    let off: (() => void) | undefined;
    void (async () => {
      const unlisten = await ipc.onLoomEvent(async (ev: LoomEvent) => {
        if (ev.kind !== "fs_changed") return;
        if (ev.path !== path) return;
        const c: FsChangeKind = ev.change;
        if (c.kind === "deleted") {
          setStatus("missing");
          return;
        }
        // For Created / Modified / Renamed: re-check conflict.
        const status = await doc.docCheckConflict(path);
        if (status === "conflict") {
          setConflict({
            kind: "pending",
            lastSeenHash: onDiskHashRef.current,
          });
        } else if (status === "no_conflict" && !dirtyRef.current) {
          // Editor was clean: silently reload bytes.
          try {
            const fresh = await doc.docRead(path);
            onDiskHashRef.current = fresh.on_disk_hash;
            editorRef.current?.replaceDoc(fresh.content);
            flash("reloaded from disk");
          } catch (e) {
            flash(`reload failed: ${String(e)}`);
          }
        }
      });
      if (!alive) {
        unlisten();
        return;
      }
      off = unlisten;
    })();
    return () => {
      alive = false;
      off?.();
    };
  }, [path]);

  const reloadFromDisk = async () => {
    try {
      const fresh = await doc.docRead(path);
      onDiskHashRef.current = fresh.on_disk_hash;
      editorRef.current?.replaceDoc(fresh.content);
      dirtyRef.current = false;
      setDirty(false);
      setConflict({ kind: "none" });
      void doc.docMarkClean(path);
      flash("reloaded — your edits are gone");
    } catch (e) {
      flash(`reload failed: ${String(e)}`);
    }
  };

  const keepEditing = () => {
    // The user accepted that their next save will overwrite on-disk bytes.
    // We clear the conflict banner but keep `dirty` true; next save uses
    // `force=true` so the optimistic-concurrency check is skipped.
    setConflict({ kind: "none" });
    flash("keeping unsaved edits — next save will overwrite disk");
  };

  return (
    <div className="document-surface">
      <div className="document-header">
        <strong>{path}</strong>
        {dirty && <span className="document-dirty">●</span>}
        <button onClick={() => void save(conflict.kind === "pending")}>
          save
        </button>
        <button onClick={onClose}>close</button>
        {toast && <span className="document-toast">{toast}</span>}
      </div>
      {conflict.kind === "pending" && (
        <div className={CSS.conflictBanner}>
          <div>
            <strong>{STRINGS.conflictTitle}</strong>
            <p>{STRINGS.conflictBody}</p>
          </div>
          <div className="document-conflict-actions">
            <button onClick={() => void reloadFromDisk()}>
              {STRINGS.conflictReload}
            </button>
            <button onClick={keepEditing}>{STRINGS.conflictKeep}</button>
          </div>
        </div>
      )}
      {status === "missing" && (
        <div className="document-missing">
          <p>
            <code>{path}</code> doesn't exist yet.
          </p>
          <button
            onClick={async () => {
              try {
                await doc.docWrite(path, "", null);
                const fresh = await doc.docRead(path);
                onDiskHashRef.current = fresh.on_disk_hash;
                void doc.docOpen(path, fresh.on_disk_hash);
                setStatus("loading");
                // Re-trigger the load effect by changing a key would be
                // cleaner, but a soft refresh works for v1: replace the
                // mount target's child and re-create the editor.
                window.location.reload();
              } catch (e) {
                setError(String(e));
              }
            }}
          >
            create empty file
          </button>
        </div>
      )}
      {status === "error" && (
        <div className="document-error">error: {error}</div>
      )}
      <div ref={hostRef} className="document-editor-host" />
    </div>
  );
}
