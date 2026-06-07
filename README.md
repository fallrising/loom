# Loom

AI-native workspace (Tauri + Rust + React/WebView). Canvas is the runtime topology;
edges are the routing table.

## Status

A0 — contracts, schema, and scaffolding only. No PTY, no fs, no AI yet.
See `plans/A0-plan.md` and `FREEZE.md`.

## Layout

```
loom/
├── Cargo.toml                    workspace
├── FREEZE.md                     contract-freeze notice (read before changing /contracts)
├── plans/                        task-level plans (per 01-collaboration-protocol §5)
│   └── A0-plan.md
├── contracts/                    Rust IPC contract types (single source of truth)
│   ├── src/
│   │   ├── command.rs            WriteCommand / ReadCommand
│   │   ├── edge.rs               EdgeKind / Edge / RunInDirective (D-6)
│   │   ├── event.rs              Event (incl. PluginEvent D-11)
│   │   ├── ids.rs                typed string newtypes
│   │   ├── node.rs               NodeKind / Node / TombstoneSubject
│   │   ├── origin.rs             Origin (D-3)
│   │   ├── plugin.rs             PluginManifest (D-10), ExtensionPoint
│   │   ├── session.rs            SessionMeta / SessionState
│   │   └── stream.rs             PtyBatch (D-2), AiChunk
│   └── tests/
│       ├── origin_invariant.rs   A0-3: every WriteCommand carries `origin`
│       └── fixtures_load.rs      A0-7: every fixture deserializes into contract types
├── schema/                       concept-level data model docs
│   ├── source-of-truth.md        main vs cache table (D-4)
│   ├── sqlite.md                 SQLite concept schema
│   └── canvas-sidecar.md         .loom/canvas.json format
├── src/
│   ├── contracts/                **generated** TS types (do not edit)
│   └── surfaces/                 reserved for C1/C2/C3 tracks
├── src-tauri/                    reserved for B-track wiring
└── fixtures/                     fake data per downstream track (see fixtures/README.md)
```

## Verify A0

```sh
cargo test -p loom-contracts
```

26 ts-rs export tests + 3 invariant tests + 8 fixture-load tests should pass.
Generated TS lands in `src/contracts/`. If the diff after `cargo test` is
non-empty, the contracts changed without a RFC.

## Next tracks

Read `00-orchestration-master.md` (in the design doc set, not in repo) for the
task DAG. The recommended Wave-1 start is B1 + B2 + C1 — the smallest closed
loop that proves the two P0 risks (re-attach fidelity, fs echo loop).
