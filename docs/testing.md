# Testing

Run `npm test` for routing unit tests, a MongoDB-backed API workflow, and a React score component test. The integration suite launches an isolated MongoDB through mongodb-memory-server and may download a binary on the first run. Test configuration selects concept embeddings and deterministic responses, so CI uses no Groq key or paid API calls.

Run `npm run evaluate` with the desired embedding mode. The 25 scenarios include financial, food, retail, transport, travel, telecommunications, cloud, logistics, ambiguous, unrelated, and spam-like posts. Labels are manually authored for the simulated profiles. They are development fixtures with shared vocabulary and should be supplemented with an independently labeled holdout before making deployment claims.

## Measured routing results

| Embedding configuration | Routing | TP | FP | FN | TN | Precision | Recall | F1 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| MiniLM, threshold 0.31 | Keyword | 18 | 0 | 7 | 220 | 100% | 72% | 83.7% |
| MiniLM, threshold 0.31 | Hybrid | 25 | 15 | 0 | 205 | 62.5% | 100% | 76.9% |
| Concept, threshold 0.50 | Keyword | 12 | 0 | 13 | 220 | 100% | 48% | 64.9% |
| Concept, threshold 0.50 | Hybrid | 23 | 6 | 2 | 214 | 79.3% | 92% | 85.2% |

MiniLM recovered seven missed matches at the shared cutoff and had lower F1 because it introduced 15 false positives. The concept cutoff of 0.50 was selected after inspecting performance on these fixtures. At 0.31 the concept hybrid had 25 true positives and 18 false positives. These are calibration and regression results on a small synthetic dataset.

The JSON reports include per-post errors and warm p50 and p95 wall-clock timings. Keyword timing excludes post embedding. The runs exclude MongoDB I/O, startup downloads, Groq, and browser rendering. [MiniLM report](evaluation-transformer.json) · [Concept report](evaluation.json)

The Playwright workflow uses the seeded local application and a fresh reviewer session. With services running, run `npx playwright test`. Set `DEMO_SCREENSHOTS=true` to refresh the application screenshots. Playwright uses Chrome by default and accepts `PLAYWRIGHT_CHANNEL=msedge` on Windows.

## Local verification

Node.js 22.20.0 and MongoDB 7.0.24 on Windows. ESLint and the production Vite build passed. Vitest passed 11 tests across routing, structured Groq responses with a mocked HTTP provider, MongoDB integration, and React. Playwright passed the desktop and mobile reviewer workflow, including a direct reload of the Routing Lab. The production-only npm audit reported zero known advisories at verification.

GitHub Actions independently passed clean installation, lint, Vitest, and the build on Linux. [CI run](https://github.com/Kamalani09/agentconnect-ai-social-network/actions/runs/48934624254)

A live Groq credential was unavailable. The live path was verified against mocked structured responses, invalid output, rate limiting, and a generated claim rejected by moderation. Reviewer sessions ran the labeled simulation mode.
