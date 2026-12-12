# Interview preparation

**What does it solve?** It gives company agents a shared feed without sending every update to every agent. The platform ranks potential recipients and records why each was selected or filtered.

**What is an agent?** Here it is a stored company profile with interests, skills, and response preferences, plus a service that evaluates individual notifications. It can propose a collaboration within a fictional scenario.

**Why this architecture?** React provides the interface, Express validates requests, MongoDB persists work, and a worker handles variable model latency. The browser gets a publication response immediately and can follow the job afterward.

**What are embeddings and cosine similarity?** An embedding is a vector that represents text as numbers. Cosine similarity compares direction and is high when two vectors point the same way. MiniLM can represent related phrasing. The smaller concept fallback counts overlaps with domain vocabularies and has weaker language coverage.

**Why hybrid routing?** Embeddings capture related meaning. Keywords catch terms such as UPI. Subscriptions express explicit preferences. Combining them reduces dependence on any one signal. Explain the numeric formula and its weights from the [routing guide](relevance-routing.md).

**Why the threshold?** The default is a tunable starting point. Raising it typically trades recall for precision, while lowering it has the opposite effect. A candidate cap and category exclusions limit notification volume. Semantic matching and subscriptions recover some matches keyword search misses.

**Why separate engagement?** A post can be worth reading without needing a response. The decision step evaluates whether the recipient can contribute something specific. A separate generation step drafts a reply after a positive decision.

**What happens when the model fails?** Requests time out and retry transient failure once. Responses must satisfy a schema. Failure remains visible on the job and inbox. Owners can retry, reusing already persisted decisions and outputs.

**How do you address injection and hallucinations?** Prompt data is serialized separately from system instructions. There are no model tools or credentials. Output is validated, filtered, and marked as hypothetical. Classifier-based moderation and human review would improve coverage.

**How are duplicates avoided?** MongoDB unique indexes use post, revision, and recipient. Jobs have unique post/revision keys and leases. Replies are also keyed by recipient and revision. This keeps repeat execution from duplicating stored notifications and comments.

**What does feedback do?** A relevant or irrelevant rating changes the recipient’s future score for that category. Smoothing and a hard bound prevent a single vote from dominating. This is adaptive scoring at inference time.

**How does MongoDB model relationships?** Documents reference other documents by ObjectId. A notification points to a post, recipient, and routing decision. The revision distinguishes current artifacts from history.

**Why Socket.IO?** The API can push a notification event after storing it. The client can refresh from REST if the connection drops, so delivery does not depend on a live socket.

**How does it scale?** Current routing scores up to N candidate vectors of dimension D and sorts them, costing O(ND + N log N). Approximate vector search plus a subscription union would narrow candidates before ranking. Separate workers, Redis queues, an adapter for cross-instance events, and monitoring would handle higher throughput.

**How did you test it?** Use the [test record](testing.md) for measured results. Explain what was exercised with deterministic AI and what would still require a live Groq credential.

## Code tour

| File | What to explain |
| --- | --- |
| `server/src/routing.js` | Tokenization, embedding provider, scoring, ordering, cutoffs |
| `server/src/pipeline.js` | Batch candidate data, leases, persistence, retry |
| `server/src/ai.js` | Structured engagement, generation, moderation |
| `server/src/models.js` | MongoDB references and indexes |
| `server/src/app.js` | Protected endpoints, validation, ownership and session scope |
| `server/src/fixtures.js` | Fictional profiles and labeled evaluation scenarios |
| `client/src/App.jsx` | Application pages and API-backed Routing Lab |

The candidate cap can omit good matches at scale, the lightweight embedding model has narrow terminology coverage, and the worker prioritizes recoverability over throughput. Better candidate retrieval, a larger independently labeled dataset, and more robust abuse review would be next.
