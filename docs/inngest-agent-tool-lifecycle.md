# Inngest agent tool lifecycle and execution tracking

This guide follows the current implementation in `src/features/conversations/inngest/`, the Convex execution-event mutations, and the conversation activity UI.

## Lifecycle at a glance

`processMessage` handles the `message/sent` event and runs the coding agent through an Inngest function:

1. It loads the conversation and recent message history, then builds the agent prompt.
2. It creates an execution context for the message. The execution ID is `exec-${messageId}`; the context also carries the conversation, project, message, internal key, current iteration, and per-tool call counters.
3. It records an `execution_start` event using the Inngest step `record-execution-start`.
4. The agent runs in a network (up to 10 iterations). Its `lifecycle.onStart` callback updates the current iteration from the network result count.
5. Tool handlers execute when selected by the agent. Tracked handlers wrap their work with `runTrackedTool`; their underlying operation uses the Agent Kit tool step's `step.run` when it is available.
6. The agent streams text deltas to the message. When the network finishes, `processMessage` saves the final assistant response and records `execution_complete`. The failure handler records `execution_fail` if the Inngest function fails.

The execution ID is derived from the message ID so a retry of the same message refers to the same logical execution.

## Tool registration and tracking coverage

The coding agent registers its tools in `process-message.ts`. Tool registration and tool tracking are separate concerns: a tool can be available to the agent without emitting tool lifecycle events.

The following tools currently use `runTrackedTool` and emit tool events:

| Agent tool | Factory |
| --- | --- |
| `listFiles` | `createListFilesTool` |
| `readFiles` | `createReadFilesTool` |
| `updateFile` | `createUpdateFileTool` |
| `createFiles` | `createCreateFilesTool` |

The currently registered `createFolder`, `renameFile`, `deleteFiles`, and `scrapeUrls` handlers use their own Inngest tool steps but do not call `runTrackedTool`; they therefore do not create `tool_start`, `tool_complete`, or `tool_fail` records in the execution timeline.

When adding a tool that should appear in the activity timeline, pass the shared `ToolExecutionContext` to its factory and wrap the operation with `runTrackedTool`. Keep the tool's actual side effect inside the Agent Kit tool step's `step.run` callback where that API is available.

## Step memoization and execution identity

In tracked handlers, the tool step is read from the Agent Kit handler context. If `toolStep.run` exists, the operation is executed through it with a stable step name (for example, `list-files` or `update-file`). If no step runner is supplied, the handler runs the callback directly.

Inngest step memoization lets completed step work be reused on a function retry rather than repeating that step's work. It is distinct from execution-event tracking: `runTrackedTool` records lifecycle state through Convex mutations, while `step.run` wraps the tool's underlying operation.

Each tracked tool call gets a deterministic `toolExecutionId`:

```text
<executionId>-iter<iteration>-<toolName>-<callIndex>
```

The call index is counted independently for each tool name in each iteration. This distinguishes repeated calls to the same tool during one iteration. The Convex `recordToolStart` mutation also checks `toolExecutionId` before inserting, making the start event idempotent.

If the tracking context is absent, `runTrackedTool` simply executes the callback and returns its result; it does not write tracking events. Failures to write start, completion, or failure telemetry are logged and do not replace the tool's own result or error.

## Execution events written to Convex

Events are stored in the `executionEvents` table (see `convex/schema.ts`). Each record is associated with a conversation, project, message, and execution. The table has indexes for `by_message`, `by_conversation`, `by_execution`, and `by_tool_execution`.

| Event type | When it is written | Resulting status |
| --- | --- | --- |
| `execution_start` | Before the coding agent runs | `running` |
| `tool_start` | Before a tracked tool's operation | `running` |
| `tool_complete` | After a tracked tool returns successfully | `completed` |
| `tool_fail` | When a tracked tool throws | `failed` |
| `execution_complete` | After the final assistant response is saved | `completed` |
| `execution_fail` | In the Inngest failure handler | `failed` |
| `execution_cancel` | When execution is ended with cancelled status | `cancelled` |

Tool start records include the tool name, description, iteration, start timestamp, and optional file paths. Completion records add a summary, completion timestamp, and any resulting file paths. Failure records include an error and failure summary.

The `recordToolComplete` and `recordToolFail` mutations find the existing record by `toolExecutionId` and patch it rather than inserting a second event. They do not overwrite an event already marked cancelled. `recordExecutionEnd` updates any still-running tool events for the execution to the terminal status before inserting the execution milestone.

Internal tracking mutations validate `NEXUS_CONVEX_INTERNAL_KEY`. They also check the associated message; tool and execution-start events are ignored when the message is missing or already cancelled.

## How the UI consumes events

The UI does not read the Inngest function directly. It reads Convex's reactive conversation query:

- `useExecutionEvents(conversationId)` in `src/features/conversations/hooks/use-conversations.ts` subscribes to `api.conversations.getExecutionEvents`.
- `convex/conversations.ts` authorizes access to the conversation's project and returns its `executionEvents` ordered by creation/insertion order.
- `conversation-sidebar.tsx` filters the subscribed events for each message and passes them to `ExecutionActivityTimeline`.
- `execution-activity-timeline.tsx` groups tool records by `toolExecutionId`, retaining the latest record for each tool call, and keeps execution milestones separately. It sorts the combined items by `startedAt`.

The timeline displays execution milestones as compact status rows. Tool calls appear as collapsible items with their status, tool name, description, iteration, file paths, summary, and error (when present). While processing with no events yet, it displays a “Starting assistant execution...” state.

## Source files to read

- `src/features/conversations/inngest/process-message.ts` — Inngest function, execution context, agent lifecycle, tool registration, streaming, and terminal execution events.
- `src/features/conversations/inngest/tools/tracker.ts` — shared tool start/complete/fail wrapper.
- `src/features/conversations/inngest/tools/types.ts` — execution context contract.
- `src/features/conversations/inngest/tools/*.ts` — individual tool factories and their use (or non-use) of tracking.
- `convex/system.ts` — internal mutations that write execution events.
- `convex/schema.ts` — event fields and indexes.
- `convex/conversations.ts` — authorized query used by the UI.
- `src/features/conversations/hooks/use-conversations.ts` and `src/features/conversations/components/execution-activity-timeline.tsx` — subscription and presentation.
