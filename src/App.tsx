import { useEffect, useState } from "react";

import type { Event as LoomEvent } from "./contracts/Event";
import type { SessionId } from "./contracts/SessionId";
import * as ipc from "./ipc";
import { TerminalView } from "./Terminal";
import { DocumentSurface, vaultRoot } from "./surfaces/document";

export function App() {
  // Terminal state
  const [sessionId, setSessionId] = useState<SessionId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exitCode, setExitCode] = useState<number | null | undefined>(undefined);

  // Document state
  const [docPath, setDocPath] = useState<string | null>(null);
  const [vault, setVault] = useState<string>("");

  // Open-document prompt
  const [showOpen, setShowOpen] = useState(false);
  const [openInput, setOpenInput] = useState("notes.md");

  useEffect(() => {
    void (async () => {
      try {
        setVault(await vaultRoot());
      } catch {
        // ignore — vault root just won't be displayed
      }
    })();
  }, []);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void (async () => {
      const off = await ipc.onLoomEvent((ev: LoomEvent) => {
        if (ev.kind === "pty_exited" && ev.session_id === sessionId) {
          setExitCode(ev.exit_code);
        }
      });
      if (active) unlisten = off;
      else off();
    })();
    return () => {
      active = false;
      unlisten?.();
    };
  }, [sessionId]);

  const onSpawn = async () => {
    setBusy(true);
    setError(null);
    setExitCode(undefined);
    try {
      const cwd = await ipc.homeDir();
      const sid = await ipc.spawnPty({
        cwd,
        cmd: null,
        shell: null,
        cols: 120,
        rows: 30,
      });
      setSessionId(sid);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const onKill = async () => {
    if (!sessionId) return;
    try {
      await ipc.killPty(sessionId);
    } catch (e) {
      setError(String(e));
    }
  };

  const onOpenDoc = () => {
    setShowOpen(true);
  };

  const confirmOpenDoc = () => {
    const trimmed = openInput.trim();
    if (!trimmed) return;
    setDocPath(trimmed);
    setShowOpen(false);
  };

  const showEmpty = !sessionId && !docPath;
  const showSplit = sessionId !== null && docPath !== null;

  return (
    <div className="app">
      <header className="app-header">
        <strong>Loom</strong>
        {vault && <span className="meta">vault = {vault}</span>}
        <div className="app-header-section">
          {sessionId ? (
            <>
              <span className="sid">session = {sessionId}</span>
              <button onClick={onKill}>kill</button>
              <button
                onClick={() => {
                  setSessionId(null);
                  setExitCode(undefined);
                }}
              >
                close
              </button>
              {exitCode !== undefined && (
                <span className="meta">exited (code={String(exitCode)})</span>
              )}
            </>
          ) : (
            <button onClick={onSpawn} disabled={busy}>
              spawn shell
            </button>
          )}
        </div>
        <div className="app-header-section">
          {docPath ? (
            <>
              <span className="sid">doc = {docPath}</span>
              <button onClick={() => setDocPath(null)}>close doc</button>
            </>
          ) : (
            <button onClick={onOpenDoc}>open document</button>
          )}
        </div>
        {error && <span className="meta">err: {error}</span>}
      </header>

      {showOpen && (
        <div className="open-doc-prompt">
          <label>
            path (relative to vault or absolute):
            <input
              autoFocus
              value={openInput}
              onChange={(e) => setOpenInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") confirmOpenDoc();
                if (e.key === "Escape") setShowOpen(false);
              }}
            />
          </label>
          <button onClick={confirmOpenDoc}>open</button>
          <button onClick={() => setShowOpen(false)}>cancel</button>
        </div>
      )}

      {showEmpty && (
        <div className="empty-state">
          <span>Click "spawn shell" or "open document" to start.</span>
        </div>
      )}

      <div className={`workspace ${showSplit ? "split" : ""}`}>
        {sessionId && (
          <div className="pane pane-terminal">
            <TerminalView sessionId={sessionId} />
          </div>
        )}
        {docPath && (
          <div className="pane pane-document">
            <DocumentSurface
              path={docPath}
              onClose={() => setDocPath(null)}
              activeTerminalId={sessionId}
            />
          </div>
        )}
      </div>
    </div>
  );
}
