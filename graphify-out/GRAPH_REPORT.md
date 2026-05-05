# Graph Report - nextride  (2026-05-05)

## Corpus Check
- 128 files · ~110,738 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 393 nodes · 386 edges · 114 communities (95 shown, 19 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 16 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ac4d94c7`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 3|Community 3]]
- [[_COMMUNITY_Community 4|Community 4]]
- [[_COMMUNITY_Community 5|Community 5]]
- [[_COMMUNITY_Community 6|Community 6]]
- [[_COMMUNITY_Community 7|Community 7]]
- [[_COMMUNITY_Community 8|Community 8]]
- [[_COMMUNITY_Community 9|Community 9]]
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Community 11|Community 11]]
- [[_COMMUNITY_Community 12|Community 12]]
- [[_COMMUNITY_Community 13|Community 13]]
- [[_COMMUNITY_Community 14|Community 14]]
- [[_COMMUNITY_Community 15|Community 15]]
- [[_COMMUNITY_Community 16|Community 16]]
- [[_COMMUNITY_Community 17|Community 17]]
- [[_COMMUNITY_Community 18|Community 18]]
- [[_COMMUNITY_Community 20|Community 20]]
- [[_COMMUNITY_Community 21|Community 21]]
- [[_COMMUNITY_Community 24|Community 24]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Community 32|Community 32]]
- [[_COMMUNITY_Community 58|Community 58]]
- [[_COMMUNITY_Community 59|Community 59]]
- [[_COMMUNITY_Community 60|Community 60]]

## God Nodes (most connected - your core abstractions)
1. `DriverRepository` - 15 edges
2. `UserRepository` - 14 edges
3. `BookingRepository` - 12 edges
4. `DriverController` - 12 edges
5. `ThemedView()` - 10 edges
6. `AdminController` - 10 edges
7. `getStore()` - 10 edges
8. `_offerCurrent()` - 10 edges
9. `ThemedText()` - 9 edges
10. `BookingService` - 9 edges

## Surprising Connections (you probably didn't know these)
- `RootLayout()` --calls--> `useColorScheme()`  [INFERRED]
  mobile/app_backup/_layout.tsx → mobile/hooks/use-color-scheme.web.ts
- `RootLayout()` --calls--> `useColorScheme()`  [INFERRED]
  mobile/app/_layout.tsx → mobile/hooks/use-color-scheme.web.ts
- `_tryAcquireLock()` --calls--> `getStore()`  [INFERRED]
  src/services/dispatch.service.js → src/services/peerStore.js
- `_releaseLock()` --calls--> `getStore()`  [INFERRED]
  src/services/dispatch.service.js → src/services/peerStore.js
- `_resetForTests()` --calls--> `getStore()`  [INFERRED]
  src/services/socketRouting.js → src/services/peerStore.js

## Communities (114 total, 19 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.09
Nodes (12): RootLayout(), RootLayout(), ExternalLink(), HapticTab(), HelloWave(), ParallaxScrollView(), ThemedText(), ThemedView() (+4 more)

### Community 1 - "Community 1"
Cohesion: 0.15
Nodes (3): createStore(), MemoryStore, RedisStore

### Community 2 - "Community 2"
Cohesion: 0.31
Nodes (15): acceptOffer(), _advance(), _clearTimer(), createOffer(), declineOffer(), _emitNoDrivers(), _emitToDriver(), getOfferState() (+7 more)

### Community 5 - "Community 5"
Cohesion: 0.27
Nodes (11): addSortIndicators(), enableUI(), getNthColumn(), getTable(), getTableBody(), getTableHeader(), loadColumns(), loadData() (+3 more)

### Community 8 - "Community 8"
Cohesion: 0.42
Nodes (11): getStore(), clearByDriver(), clearByPassenger(), _d2pKey(), getDriverForPassenger(), getPassengerForDriver(), _p2dKey(), _resetForTests() (+3 more)

### Community 9 - "Community 9"
Cohesion: 0.35
Nodes (8): a(), B(), D(), g(), i(), k(), Q(), y()

### Community 18 - "Community 18"
Cohesion: 0.6
Nodes (3): randTc(), registerAndLogin(), uniq()

### Community 20 - "Community 20"
Cohesion: 0.7
Nodes (4): goToNext(), goToPrevious(), makeCurrent(), toggleClass()

## Knowledge Gaps
- **3 isolated node(s):** `WalletController`, `BookingController`, `AuthController`
  These have ≤1 connection - possible missing edges or undocumented components.
- **19 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `getStore()` connect `Community 8` to `Community 1`, `Community 2`?**
  _High betweenness centrality (0.009) - this node is a cross-community bridge._
- **What connects `WalletController`, `BookingController`, `AuthController` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.09 - nodes in this community are weakly interconnected._
- **Should `Community 3` be split into smaller, more focused modules?**
  _Cohesion score 0.13 - nodes in this community are weakly interconnected._
- **Should `Community 4` be split into smaller, more focused modules?**
  _Cohesion score 0.13 - nodes in this community are weakly interconnected._