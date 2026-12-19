---
type: architecture
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - package.json
  - src/extension.ts
  - src/shared/protocol.ts
  - webview/main.tsx
---
# Monoflow architecture

[Issue #3](https://github.com/vlemish/monoflow/issues/3) establishes the extension shell. Solid lines in the overview show current connections. Dashed lines show planned work.

## System overview

```mermaid
flowchart LR
  subgraph VSCode[VS Code]
    Tree[Native Tasks view]
    Panel[Preact editor]
    subgraph Host[Extension Host]
      Entry[Extension]
      Bridge[Typed bridge]
      App[Application services]
    end
  end
  Tree --- Entry
  Entry --- Bridge
  Panel <-->|postMessage| Bridge
  Entry -.-> App
  Bridge -.-> App
  App -.-> Providers[Claude and Codex adapters]
  App -.-> Storage[Storage adapters]
```

The shell registers an empty tree and opens a themed editor. SQLite runs in tests only. The [existing task store](components/task_store.md) remains disconnected from the shell.

## Intended project structure

Create directories with their first implementation. Keep the domain and use cases independent of VS Code, providers and Preact.

```mermaid
flowchart TD
  Root[Project] --> Src[src]
  Root --> UI[webview / Preact components]
  Root --> Checks[test / integration suites]
  Src --> Entry[extension.ts / wiring]
  Src --> Features[features / vertical slices]
  Src --> Domain[domain / shared entities and rules]
  Src --> Ports[ports / shared external contracts]
  Src --> Adapters[adapters / provider and storage implementations]
  Src --> Views[presentation / VS Code views and handlers]
  Src --> Shared[shared / protocol]
```

## Allowed dependencies

Arrows point from a consumer to what it imports. The composition root wires the concrete implementations.

```mermaid
flowchart LR
  Views[Presentation] --> UseCases[Feature APIs]
  Views --> Protocol[Shared protocol]
  Webview --> Protocol
  UseCases --> Domain
  UseCases --> Ports
  Adapters --> Ports
  Adapters --> Domain
  Ports --> Domain
```

Keep inputs, rules and tests specific to one use case together. Promote a task entity used by several features to the domain. Keep task search filters in their slice. Share a storage port only when multiple features need it.

## Communication

```mermaid
sequenceDiagram
  participant V as Native command
  participant H as Extension Host
  participant W as Webview
  V->>H: Open panel
  H->>W: Load local assets
  W->>H: Ready
  H->>H: Validate message
  H->>W: Acknowledge
  W->>W: Validate and display connection
  W->>H: Connected
```

## Planned state and execution lifecycle

```mermaid
flowchart TD
  Host[Host owns sessions and approvals] --> Visible[Visible panel receives snapshot and updates]
  Visible --> Hidden[Hidden panel releases UI]
  Hidden --> Visible
  Visible --> Closed[Closed panel releases listeners]
  Closed --> Host
  Host --> Shutdown[Host shutdown stops execution]
  Shutdown --> Restore[Reopen saved history]
  Restore --> Resume[User chooses to resume]
```

## Planned storage

```mermaid
flowchart LR
  App[Application] --> DB[SQLite / tasks, drafts, history, usage]
  App --> Files[Files / artifacts and large outputs]
  App --> VS[VS Code / preferences and UI state]
  App --> SDK[Provider / native session recovery]
```

## Decisions and evidence

- [Architecture and execution](decisions/application_boundaries.md)
- [UI and communication](decisions/webview_lifecycle.md)
- [Persistence](decisions/local_storage.md)
- [Development and testing](decisions/development.md)
- [Performance baseline](performance.md)
