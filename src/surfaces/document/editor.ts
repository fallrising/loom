// CodeMirror 6 instance factory. Compositions, keymaps, theme, and the
// two C2 decorations (runnable_block, block_id) are wired here so the
// React component only has to call `createEditor` once.

import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { syntaxHighlighting, defaultHighlightStyle } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, keymap } from "@codemirror/view";

import { blockIdExtension } from "./block_id";
import {
  appendOutputEffect,
  clearOutputEffect,
  runnableBlockExtension,
  type RunRequest,
} from "./runnable_block";

export interface CreateEditorArgs {
  parent: HTMLElement;
  initialContent: string;
  onChange: (next: string) => void;
  /// Cmd/Ctrl+S keybinding.
  onSave: () => void;
  onRun: (req: RunRequest) => void;
  onRefClick: (hit: { file: string; id: string }) => void;
}

export interface EditorHandle {
  view: EditorView;
  replaceDoc: (content: string) => void;
  /// Append captured pty:io text to a runnable block's output section.
  appendOutput: (bodyKey: string, text: string) => void;
  clearOutput: (bodyKey: string) => void;
  destroy: () => void;
}

export function createEditor(args: CreateEditorArgs): EditorHandle {
  const saveKey: Extension = keymap.of([
    {
      key: "Mod-s",
      run: () => {
        args.onSave();
        return true;
      },
      preventDefault: true,
    },
  ]);

  const changeListener = EditorView.updateListener.of((u) => {
    if (u.docChanged) {
      args.onChange(u.state.doc.toString());
    }
  });

  const state = EditorState.create({
    doc: args.initialContent,
    extensions: [
      history(),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      saveKey,
      markdown(),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      oneDark,
      EditorView.lineWrapping,
      runnableBlockExtension(args.onRun),
      blockIdExtension(args.onRefClick),
      changeListener,
    ],
  });

  const view = new EditorView({
    state,
    parent: args.parent,
  });

  return {
    view,
    replaceDoc(content) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: content },
      });
    },
    appendOutput(bodyKey, text) {
      view.dispatch({
        effects: appendOutputEffect.of({ bodyKey, text }),
      });
    },
    clearOutput(bodyKey) {
      view.dispatch({
        effects: clearOutputEffect.of({ bodyKey }),
      });
    },
    destroy() {
      view.destroy();
    },
  };
}
