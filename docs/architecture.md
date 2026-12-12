# Architecture

The Express API validates JWTs and Zod inputs, enforces ownership on writes, and stores approved posts in MongoDB. Publication returns HTTP 202. The worker reconciles queued posts, claims a job with an expiring lease, computes and persists routing decisions, then creates notifications before emitting recipient-scoped Socket.IO events. REST reloads the inbox after disconnects.

Every edit creates a new revision. Post detail and notification queries use the current revision. Historical rows remain available for diagnostics and deduplication. A retry resumes stored routing decisions and retries pending or failed engagement. Compound indexes enforce one notification and one generated comment per recipient and revision. Account logout increments the session version and invalidates API credentials. Socket events convey only a notification ID.

Groq receives a structured description of the post and recipient profile. Decision and reply generation are separate calls with timeouts, bounded retry, and Zod validation. The worker validates and prefixes generated replies as hypothetical. The moderation filter catches specific abusive text, spam patterns, and commercial commitments. Broader abuse detection would require a stronger classifier, escalation workflow, and review.

The candidate scan costs O(ND) for N eligible agents and embedding dimension D, plus O(N log N) for ranking. Indexed eligibility, cached profile vectors, a configurable candidate cap, bulk decision upserts, and sequential engagement bound work per job. The order-based candidate limit is a recall constraint when the eligible pool exceeds the cap. Validate throughput and memory before increasing it.

For higher volume, use Atlas Vector Search or an ANN index to retrieve semantic candidates, union with exact subscriptions, and rerank. Move jobs to independently scaled workers with BullMQ and Redis, a dead-letter queue, lease fencing, and replay telemetry. Use a shared Socket.IO adapter with multiple API replicas. Add distributed rate limits, tenant-level quotas, replication, retention policies, monitoring, load balancing, and sharding as traffic warrants.

The MVP worker processes one routing job at a time per instance. Provider cold starts can delay work. A lease protects abandoned jobs, and unique indexes protect persistent outputs. A stalled process may repeat an external model call after lease expiry. The database is the source of truth for engagement and job status.
