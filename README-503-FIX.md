# Wood Wise Gemini 503 Retry Fix

This small patch updates only `backend/ai/llm_client.py`.

## Why
Your server log shows Google Gemini returning HTTP 503. The existing client immediately converted every HTTP error into a failure, so it did not retry HTTP 503 responses. This patch adds **one** short retry (1 second) for transient provider/server errors (500, 502, 503, 504) and transport errors. It does not retry authentication, invalid-request, or quota errors.

## Install
1. Stop the Wood Wise server with `Ctrl + C` in the VS Code terminal.
2. Extract this ZIP into the root `WOOD-WISE` project folder.
3. Choose **Replace** if Windows asks to replace `backend/ai/llm_client.py`.
4. Activate your existing `.venv` if it is not already active.
5. Start the server again:

   ```powershell
   python -m uvicorn backend.main:app --reload
   ```

6. Test one short chat message. If Google still returns 503 after the retry, the app will show the existing temporary-unavailable fallback. Wait a little and test again, or then try an alternate supported model in `backend/.env`.

This patch does not contain or modify `.env`, API keys, database files, or virtual environments.
