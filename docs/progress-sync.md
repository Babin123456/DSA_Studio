# Progress Synchronization Architecture

Related issue: #64

## Overview

The progress synchronization system provides authenticated cloud
persistence while maintaining backward compatibility with guest progress.
Problem-specific whiteboards are stored with each progress record and follow
the same guest, account-cache, and offline-queue lifecycle.

## Studying offline

Open the production app while connected so the browser can save the app shell and study tools. After that, the dashboard, library, topic tracks, notes, bookmarks, revision, study sessions, progress, and visualizations can reopen while offline. Profile, cloud sheets, sign-in, and external problem sites require a connection.

The service worker caches a generic app shell and build assets. Account progress and queued edits stay in the browser's existing account-specific storage. The local Supabase session selects that storage, and the server verifies the account again when changes sync. Keep the browser's site data to retain offline access and pending changes.

## Architecture

```mermaid
flowchart TD
    UI[Existing DSA Studio UI] --> Store[Progress Store]
    Auth[AuthProvider] --> Provider[ProgressSyncProvider]
    Provider --> Store

    Store --> Decision{Authenticated?}

    Decision -->|No| Guest[Guest Repository]
    Guest --> Local[Guest localStorage]

    Decision -->|Yes| Browser[Browser Repository]

    Browser --> Cache[Confirmed Progress Cache]
    Browser --> Queue[Offline Operation Queue]
    Browser --> Cloud[Cloud Repository]

    Queue --> Storage[Account-specific Storage]

    Cloud --> Transport[Supabase Progress Transport]
    Transport --> Functions[Authenticated Server Functions]

    Functions --> RPC[Atomic Progress RPC]
    RPC --> Progress[(user_progress)]
    RPC --> Ledger[(user_progress_operations)]
```

## Component Responsibilities

| Component                | Responsibility                                         |
| ------------------------ | ------------------------------------------------------ |
| progress-store.ts        | Existing public progress API and repository selection  |
| ProgressSyncProvider.tsx | Account lifecycle and synchronization status           |
| browser-repository.ts    | Browser events, cache and synchronization scheduling   |
| cloud-repository.ts      | Optimistic updates and sequential operation processing |
| offline-queue.ts         | Persistent pending operations                          |
| progress-storage.ts      | Persistent storage and memory fallback                 |
| progress-cache.ts        | Account-specific confirmed progress                    |
| progress-transport.ts    | Server function transport                              |
| progress.functions.ts    | Authenticated database operations                      |
| progress.schemas.ts      | Runtime input validation                               |
| progress.types.ts        | Progress models and database mapping                   |

## Mutation Lifecycle

```mermaid
sequenceDiagram
    participant U as User
    participant S as Progress Store
    participant Q as Offline Queue
    participant C as Cloud Repository
    participant DB as Supabase

    U->>S: Update problem progress
    S->>Q: Persist operation
    S-->>U: Optimistic UI update

    C->>Q: Read pending operation
    C->>DB: Apply operation with unique ID

    alt Operation succeeds
        DB-->>C: Confirmed response
        C->>Q: Acknowledge operation
        C->>DB: Refresh confirmed progress
    else Operation fails
        DB-->>C: Error
        C->>Q: Retain operation
    end
```

## Storage Isolation

Guest progress:

    dsa-sheet-progress-v1

Authenticated confirmed cache:

    dsa-studio:progress-cache:v1:<user-id>

Authenticated pending operations:

    dsa-studio:progress-queue:v1:<user-id>:<operation-id>

Synchronization lock:

    dsa-studio:progress-sync:v1:<user-id>

## Conflict Resolution

Progress mutations use field-level patches rather than replacing
complete progress records.

Independent field changes can therefore be preserved when different
devices update the same problem.

Concurrent changes to the same field are resolved according to
the order in which operations are applied by the database.

## Retry Safety

Every queued operation carries a unique operation identifier.

The database records successfully applied operations and validates
their request hashes.

A retry using the same identifier and payload does not repeat
the original mutation.

Reusing an identifier with a different payload is rejected.

## Account Lifecycle

When the authenticated account changes:

1. The previous repository is detached.
2. Browser event listeners and synchronization timers are removed.
3. Private in-memory progress is discarded.
4. Durable pending operations remain scoped to their original account.
5. A new repository is initialized for the current account.

On sign-out, the original guest repository becomes active.

## Testing Strategy

Automated coverage includes:

- Server function validation and account checks.
- Database ownership policies.
- Operation deduplication.
- Persistent offline queue behavior.
- Optimistic updates and failed-request recovery.
- Confirmed cache restoration.
- Storage failure fallback.
- Browser synchronization events.
- Guest and authenticated repository selection.
- Account switching.

Manual integration testing should verify:

- GitHub OAuth authentication.
- Persistence against a real Supabase project.
- Independent browser sessions.
- Offline edits and reconnection.
- Guest data isolation.
- Authenticated progress reset.

## Limitations

Synchronization provides eventual consistency rather than instant
cross-device updates.

Web Locks coordinate synchronization where supported, but do not
guarantee global chronological ordering across independent devices.

Memory-only changes are temporary. Browser-local cached progress
is not encrypted by this implementation.

Operation ledger retention and Supabase Realtime integration may
be considered in future improvements.
