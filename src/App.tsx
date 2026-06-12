import { useEffect, useState } from "react";

import type { Event as LoomEvent } from "./contracts/Event";
import type { SessionId } from "./contracts/SessionId";
import * as ipc from "./ipc";
import { TerminalView } from "./Terminal";

export function App() {
  const [sessionId, setSessionId] = useState<SessionId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exitCode, setExitCode] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void (async () => {
      const off = await ipc.onLoomEvent((ev: LoomEvent) => {
        if (ev.kind === "pty_exited" && ev.session_id === sessionId) {
          setExitCode(ev.exit_code);
        }
      });
      if (active) {
        unlisten = off;
      } else {
        off();
      }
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

  return (
    <div className="app">
      <header className="app-header">
        <strong>Loom</strong>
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
          <>
            <span className="meta">no session</span>
            <button onClick={onSpawn} disabled={busy}>
              spawn shell
            </button>
          </>
        )}
        {error && <span className="meta">err: {error}</span>}
      </header>
      {sessionId ? (
        <TerminalView sessionId={sessionId} />
      ) : (
        <div className="empty-state">
          <span>Click "spawn shell" to start a session.</span>
        </div>
      )}
    </div>
  );
}
