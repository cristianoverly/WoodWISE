"""FastAPI route tests for Gemini configuration and authentication."""
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import config
from backend.db import connect, init_db, now_iso
from backend.main import app
from backend.security import hash_token


class AIRouteTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.old_db = config.DATABASE_PATH
        self.old_key = config.GEMINI_API_KEY
        config.DATABASE_PATH = Path(self.temp_dir.name) / "test.db"
        config.GEMINI_API_KEY = ""
        init_db()
        self.token = "test-user-token-for-ai-route"
        conn = connect()
        now = now_iso()
        expires = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        conn.execute(
            "INSERT INTO users (id,email,name,workshop,role,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
            ("usr_ai_test", "ai-test@example.com", "AI Test", "Test Workshop", "user", "unused", now, now),
        )
        conn.execute(
            "INSERT INTO auth_sessions (token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)",
            (hash_token(self.token), "usr_ai_test", now, expires),
        )
        conn.commit()
        conn.close()
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()
        self.headers = {"Authorization": "Bearer " + self.token}

    def tearDown(self):
        self.client_context.__exit__(None, None, None)
        config.DATABASE_PATH = self.old_db
        config.GEMINI_API_KEY = self.old_key
        self.temp_dir.cleanup()

    def test_status_is_safe_to_open_and_never_returns_key(self):
        response = self.client.get("/api/ai/status")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["configured"])
        self.assertNotIn("api_key", response.json())

    def test_interpret_requires_key_and_login(self):
        self.assertEqual(self.client.post("/api/ai/interpret", json={"text": "hello"}).status_code, 401)
        response = self.client.post("/api/ai/interpret", headers=self.headers, json={"text": "hello"})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["error"]["code"], "ai_not_configured")

    def test_interpret_returns_structured_intent_without_calling_google(self):
        config.GEMINI_API_KEY = "test-key"
        fake_intent = {
            "action": "inventory",
            "furniture_type": "none",
            "species": "",
            "stock_category": "unspecified",
            "dimensions_mm": {"L": 0, "W": 0, "H": 0, "T": 0},
            "seats": 0,
            "normalized_prompt": "",
            "reply": "",
        }
        with patch("backend.routers.ai.interpret", return_value=fake_intent):
            response = self.client.post("/api/ai/interpret", headers=self.headers, json={"text": "What wood do I have?"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["intent"]["action"], "inventory")
        self.assertEqual(response.json()["provider"], "Gemini")


if __name__ == "__main__":
    unittest.main()
