// Runnable-block decoration: any fenced code block whose info-string
// matches `<lang> run [...]` gets a ▶ widget above it and an output
// placeholder below.
//
// We intentionally do NOT plug into CodeMirror's markdown language parser:
// a regex over the visible buffer is enough for the demo and avoids
// depending on internal Lezer node shapes. If C2 grows to handle nested
// fences / escaped backticks we'll graduate to a real parse tree.
//
// Block decorations (`block: true`) are not allowed from `ViewPlugin`s —
// CodeMirror throws "Block decorations may not be specified via plugins"
// at the first render. They must come from a `StateField` whose
// `provide(f)` hands them to `EditorView.decorations`. That's why this
// module uses StateField rather than ViewPlugin.

import {
  RangeSetBuilder,
  StateField,
  type EditorState,
  type Extension,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  WidgetType,
  type DecorationSet,
} from "@codemirror/view";

import { CSS, CWD_ARG_PATTERN, RUNNABLE_INFO_PATTERN, STRINGS } from "./config";

export interface RunnableInfo {
  /// Line number (1-based) of the opening ```lang run fence.
  fenceStartLine: number;
  /// Line number of the closing ``` fence.
  fenceEndLine: number;
  /// Language tag (e.g. "bash").
  lang: string;
  /// The raw body between fences, no trailing newline.
  body: string;
  /// Working directory to `cd` into before executing the body. Parsed from
  /// `cwd=` in the info-string; `undefined` ⇒ inject as-is. Min-D-6 (B).
  cwd: string | undefined;
}

function parseCwd(args: string): string | undefined {
  const m = args.match(CWD_ARG_PATTERN);
  if (!m) return undefined;
  // Group 2 is the quoted body, group 3 is the unquoted form. Exactly
  // one of them matches.
  return m[2] ?? m[3];
}

/// Pure parser, exported so unit tests can hit it without the editor.
export function findRunnableBlocks(source: string): RunnableInfo[] {
  const lines = source.split("\n");
  const out: RunnableInfo[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const fenceMatch = line.match(/^```\s*(.*)$/);
    if (!fenceMatch) {
      i += 1;
      continue;
    }
    const infoString = (fenceMatch[1] ?? "").trim();
    const runnable = infoString.match(RUNNABLE_INFO_PATTERN);
    // Walk to the closing fence regardless of runnable status so we don't
    // mistake the contents of a non-runnable block for a new fence.
    let j = i + 1;
    while (j < lines.length && !(lines[j] ?? "").match(/^```\s*$/)) {
      j += 1;
    }
    if (runnable) {
      const lang = runnable[1] ?? "";
      const args = (runnable[2] ?? "").trim();
      const body = lines.slice(i + 1, j).join("\n");
      out.push({
        fenceStartLine: i + 1,
        fenceEndLine: Math.min(j + 1, lines.length),
        lang,
        body,
        cwd: parseCwd(args),
      });
    }
    i = j + 1;
  }
  return out;
}

export interface RunRequest {
  lang: string;
  body: string;
  cwd: string | undefined;
}

class RunButtonWidget extends WidgetType {
  constructor(
    private readonly lang: string,
    private readonly body: string,
    private readonly cwd: string | undefined,
    private readonly onRun: (req: RunRequest) => void,
  ) {
    super();
  }

  override eq(other: WidgetType): boolean {
    return (
      other instanceof RunButtonWidget &&
      other.lang === this.lang &&
      other.body === this.body &&
      other.cwd === this.cwd
    );
  }

  override toDOM(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = CSS.runnableBlock;
    const btn = document.createElement("button");
    btn.className = CSS.runnableButton;
    const cwdSuffix = this.cwd ? `  @ ${this.cwd}` : "";
    btn.textContent = `${STRINGS.runButton}  (${this.lang})${cwdSuffix}`;
    btn.addEventListener("click", () => {
      this.onRun({ lang: this.lang, body: this.body, cwd: this.cwd });
    });
    wrap.appendChild(btn);
    return wrap;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

class OutputSectionWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = CSS.outputSection;
    wrap.textContent = STRINGS.outputEmpty;
    return wrap;
  }

  override eq(other: WidgetType): boolean {
    // All output section widgets render identically right now; treat them
    // as equal so CodeMirror reuses DOM nodes between updates.
    return other instanceof OutputSectionWidget;
  }
}

function buildDecorations(
  state: EditorState,
  onRun: (req: RunRequest) => void,
): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const source = state.doc.toString();
  for (const block of findRunnableBlocks(source)) {
    const openLine = state.doc.line(block.fenceStartLine);
    const closeLine = state.doc.line(
      Math.min(block.fenceEndLine, state.doc.lines),
    );
    builder.add(
      openLine.from,
      openLine.from,
      Decoration.widget({
        widget: new RunButtonWidget(block.lang, block.body, block.cwd, onRun),
        side: -1,
        block: true,
      }),
    );
    builder.add(
      closeLine.to,
      closeLine.to,
      Decoration.widget({
        widget: new OutputSectionWidget(),
        side: 1,
        block: true,
      }),
    );
  }
  return builder.finish();
}

export function runnableBlockExtension(
  onRun: (req: RunRequest) => void,
): Extension {
  return StateField.define<DecorationSet>({
    create(state) {
      return buildDecorations(state, onRun);
    },
    update(value, tr) {
      if (!tr.docChanged) {
        return value;
      }
      return buildDecorations(tr.state, onRun);
    },
    provide(f) {
      return EditorView.decorations.from(f);
    },
  });
}
