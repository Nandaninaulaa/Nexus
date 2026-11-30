# CodeMirror Extension Composition and Tab Isolation

This guide describes how the Nexus editor assembles CodeMirror 6 extensions and keeps file buffers independent when users switch tabs. It is a source-oriented companion to [Editor Tab and Dirty-State Lifecycle](./editor-tab-dirty-state-lifecycle.md), which covers dirty tracking, autosave, conflicts, and tab closing in more detail.

## 1. Where composition happens

The composition root is `src/features/editor/components/code-editor.tsx`. `CodeEditor` creates one `EditorView` and passes an ordered `extensions` array to its constructor.

The current registration order is:

1. **Dynamic compartments** — line wrapping and minimap.
2. **Save keymap** — handles `Mod-s` and delegates to the latest `onSave` callback.
3. **Base theme** — CodeMirror's `oneDark` theme, followed by Nexus's `customTheme`.
4. **Base editor setup** — `customSetup`.
5. **Language support** — selected from the file name by `getLanguageExtension`.
6. **AI/editor interaction extensions** — inline `suggestion`, `quickEdit`, and `selectionTooltip`.
7. **Additional editor behavior** — Tab indentation through `indentWithTab`, indentation markers, and the update listener.

The update listener reports document changes through `onChange`. It also reports the main selection's cursor line and column when the selection or document changes, avoiding duplicate cursor-position callbacks.

```mermaid
flowchart TD
  A[CodeEditor props] --> B[Compartment: line wrapping]
  B --> C[Compartment: minimap]
  C --> D[Mod-S save keymap]
  D --> E[oneDark + customTheme]
  E --> F[customSetup]
  F --> G[Filename-based language extension]
  G --> H[Suggestion extension]
  H --> I[Quick Edit extension]
  I --> J[Selection tooltip]
  J --> K[Tab indentation + indentation markers]
  K --> L[Update listener]
  L --> M[EditorView]
```

This is the order authored in the `extensions` array; it is useful when tracing setup and keymap registration. Avoid assuming that every extension is a single item: CodeMirror extensions can themselves contain arrays or extension collections.

## 2. Base setup and visual theme

### `custom-setup.ts`

`customSetup` is the shared baseline editor behavior. It groups:

- Line numbers and active-line gutter highlighting.
- Special-character highlighting, active-line highlighting, and selection drawing.
- History and folding (including the fold gutter and fold key bindings).
- Multiple selections, rectangular selection, and crosshair cursor behavior.
- Input indentation and default syntax highlighting.
- Bracket matching and automatic bracket closing.
- Autocompletion and selection-match highlighting.
- Keymaps for close brackets, the default commands, search, history, folding, completion, and linting.

The fold gutter supplies its own open/closed marker DOM. The base setup is independent of the selected language; language-specific parsing is supplied separately.

### `theme.ts` and `oneDark`

`CodeEditor` registers `oneDark` first and then `customTheme`. The Nexus theme sets the editor root to full height with no outline, applies the configured Plex Mono font and 14px size to editor content, and uses a thin scrollbar with a dark thumb. Keep the distinction clear: `oneDark` is imported from CodeMirror's theme package, while `customTheme` contains Nexus-specific view styling.

## 3. Dynamic compartments

The editor creates two `Compartment` instances during its initialization:

| Compartment | Initial extension | Reconfiguration |
| --- | --- | --- |
| Line wrapping | `EditorView.lineWrapping` when enabled, otherwise an empty extension | Reconfigured when the `lineWrapping` prop changes |
| Minimap | `minimap()` when enabled, otherwise an empty extension | Reconfigured when the `minimapEnabled` prop changes |

The corresponding effects call `compartment.reconfigure(...)` and dispatch them to the existing view. This changes the relevant feature without rebuilding the whole `EditorView`.

The minimap extension is provided by `src/features/editor/extensions/minimap.ts` and uses `@replit/codemirror-minimap`. User preferences and their persistence are handled outside the CodeMirror composition root by `useEditorPreferences`.

## 4. Language extension

`getLanguageExtension(fileName)` resolves language support from the filename extension. The current mappings include JavaScript, JSX, TypeScript, TSX, HTML, CSS, JSON, Markdown/MDX, and Python. Unknown extensions fall back to an empty extension; `getLanguageName` reports these as Plain Text.

The language extension is memoized from `fileName` in `CodeEditor`. When it changes, the initialization effect is eligible to run again. In normal tab navigation, the parent also keys `CodeEditor` by the active file ID, which gives each file its own mounted editor view.

## 5. AI and selection extensions

### Inline suggestions — `extensions/suggestion/`

The suggestion extension owns CodeMirror state fields for the current suggestion and waiting status. A view plugin reacts to document or selection changes and debounces requests by **300 ms**. Before a new request, it clears the previous timer and aborts the previous in-flight request. It also checks request identity and verifies that the document still matches the request payload before applying a response.

The suggestion is rendered as low-opacity ghost text at the cursor. The `Tab` keymap inserts the suggestion and clears it; when there is no suggestion, the handler returns `false` so normal Tab behavior can proceed. The fetcher validates request/response shapes and sends the request to the suggestion API with an abort signal.

### Quick Edit — `extensions/quick-edit/`

Quick Edit is activated with `Mod-k` when a non-empty selection exists. It displays a small instruction form anchored to the selection, sends the selected code, full document, and instruction to its fetcher, then replaces the selected range with returned edited code. The request can be aborted when the tooltip is cancelled or destroyed. A resize plugin keeps the tooltip positioned and dismisses it when its anchor is no longer valid.

### Selection tooltip — `extensions/selection-tooltip.ts`

For a non-empty selection, the tooltip offers **Add to Chat** and **Quick Edit**. Add to Chat packages the selected text with file/project metadata and start/end line numbers, then emits that context through the callback supplied by `CodeEditor`. Quick Edit activates the shared Quick Edit state effect. The selection tooltip is suppressed while Quick Edit is active.

## 6. Tab state isolation

Tab state is owned by `src/features/editor/store/use-editor-store.ts`, not by a shared CodeMirror document.

The Zustand store has this shape:

- `tabs: Map<projectId, TabState>` — each project has its own tab state.
- Each `TabState` has `openTabs`, `activeTabId`, `previewTabId`, and `tabData`.
- `tabData: Map<fileId, TabData>` — each file has its own buffer and save/conflict metadata.

A `TabData` record includes `buffer`, `savedContent`, `savedUpdatedAt`, `isDirty`, `isSaving`, `saveError`, `remoteContent`, `remoteUpdatedAt`, and `hasConflict`. Store actions receive both project ID and file ID, so a file's state is addressed within its project. The `useEditor(projectId)` hook scopes these actions to the current project.

### What happens when switching files

`EditorView` renders `CodeEditor` with `key={activeFile._id}`. When the active file ID changes, React unmounts the old `CodeEditor` and mounts a new one. The old CodeMirror view is destroyed in the effect cleanup; the new view starts with the active file's buffer.

The buffer is not dependent on the lifetime of that CodeMirror view. `EditorView` reads `activeTabData.buffer` from Zustand as `editorValue`, and editor changes flow back through `onChange` to `updateBuffer(projectId, fileId, content)`. Consequently, switching away from a file tears down its view but does not discard its in-memory buffer or per-file save/conflict metadata. Switching back initializes a new view from the preserved store buffer.

This distinction is important:

- **CodeMirror view state** (the mounted view and its plugin instances) is scoped to the currently rendered file.
- **File buffer and tab metadata** are scoped to the project/file IDs in Zustand and survive ordinary tab switches.
- **Project tab navigation state** (open, active, and preview tab IDs) is scoped to the project.

The existing dirty-state lifecycle guide explains how those records interact with autosave, remote updates, conflict resolution, and close actions.

## 7. Source map

| Concern | Source |
| --- | --- |
| Extension registration order and view lifecycle | [`code-editor.tsx`](../src/features/editor/components/code-editor.tsx) |
| Base editor behavior and keymaps | [`custom-setup.ts`](../src/features/editor/extensions/custom-setup.ts) |
| Nexus view styling | [`theme.ts`](../src/features/editor/extensions/theme.ts) |
| Language mapping | [`language-extension.ts`](../src/features/editor/extensions/language-extension.ts) |
| Minimap extension | [`minimap.ts`](../src/features/editor/extensions/minimap.ts) |
| Inline suggestions | [`suggestion/index.ts`](../src/features/editor/extensions/suggestion/index.ts), [`suggestion/fetcher.ts`](../src/features/editor/extensions/suggestion/fetcher.ts) |
| Quick Edit | [`quick-edit/index.ts`](../src/features/editor/extensions/quick-edit/index.ts) |
| Selection actions | [`selection-tooltip.ts`](../src/features/editor/extensions/selection-tooltip.ts) |
| Project/file tab state | [`use-editor-store.ts`](../src/features/editor/store/use-editor-store.ts), [`use-editor.ts`](../src/features/editor/hooks/use-editor.ts) |
| Buffer synchronization and view rendering | [`editor-view.tsx`](../src/features/editor/components/editor-view.tsx) |
| Dirty state, autosave, and conflict lifecycle | [`editor-tab-dirty-state-lifecycle.md`](./editor-tab-dirty-state-lifecycle.md) |

## 8. Contributor notes

- Add shared editor behavior to the appropriate extension module rather than duplicating it in individual file views.
- If a setting should change without replacing the view, consider a CodeMirror `Compartment` and reconfigure it through a dispatched effect.
- Keep per-file content and save/conflict metadata in the project/file-scoped Zustand store; do not rely on a CodeMirror view surviving a tab switch.
- When changing extension registration order or tab lifecycle behavior, update this guide and the focused editor tests alongside the implementation.
