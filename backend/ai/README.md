# backend/ai/ — Gemini integration

Wood Wise uses Gemini to interpret free-form requests. The browser never calls Google directly.

## Files

| File | Purpose |
|---|---|
| `llm_client.py` | Calls the Gemini Interactions API, requests structured JSON, applies timeouts/retry, and logs duration/token usage without logging prompts or keys. |
| `limits.py` | In-memory per-user rate limit (15 requests per 60 seconds). |

## Request flow

1. `js/pages/ai-studio.js` sends the user's prompt to `POST /api/ai/interpret`.
2. FastAPI authenticates the user and checks the rate limit.
3. `llm_client.py` reads `GEMINI_API_KEY` from `backend/.env` and calls Gemini with `store: false`.
4. Gemini returns a structured intent, not a cut list or stock calculation.
5. `js/engine/ai-agent.js` maps the intent to existing handlers. `planner.js` remains responsible for dimensions, stock matching, nesting, yield, and design commits.
6. If Gemini is not configured or unavailable, the existing rule-based agent is used as a fallback.

## Configuration

Add these settings to `backend/.env`:

```env
GEMINI_API_KEY=your_google_ai_studio_key
GEMINI_MODEL=gemini-3.8-flash
GEMINI_TIMEOUT_SECONDS=25
```

Get a key from <https://aistudio.google.com/apikey>. Restart Uvicorn after editing `.env`.

Never put the key in HTML/JavaScript, never return it from an API endpoint, and never commit or share `backend/.env`.

## Limits and deployment notes

- The in-memory limiter allows 15 requests per user per 60 seconds. It resets on server restart and is per process. Use a shared limiter such as Redis for multi-worker production deployments.
- Gemini provider errors are converted to safe API errors. Raw API keys, prompts, and raw provider responses are not written to logs.
- The browser still performs the deterministic planner calculations in this prototype. For a production deployment, move stock matching and cut-plan validation to the server before treating any plan as authoritative.
