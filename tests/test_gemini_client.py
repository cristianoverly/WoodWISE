"""Offline unit tests for the Gemini client (no real API calls or key required)."""
import json
import unittest
from unittest.mock import patch

from backend import config
from backend.ai import llm_client


class FakeResponse:
    def __init__(self, payload):
        self.payload = json.dumps(payload).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def read(self):
        return self.payload


class GeminiClientTests(unittest.TestCase):
    def setUp(self):
        self.old_key = config.GEMINI_API_KEY
        self.old_model = config.GEMINI_MODEL
        config.GEMINI_API_KEY = "unit-test-key"
        config.GEMINI_MODEL = "gemini-test-model"

    def tearDown(self):
        config.GEMINI_API_KEY = self.old_key
        config.GEMINI_MODEL = self.old_model

    def test_interpret_extracts_structured_intent(self):
        provider_payload = {
            "status": "completed",
            "usage": {"total_input_tokens": 80, "total_output_tokens": 20},
            "steps": [{
                "type": "model_output",
                "content": [{
                    "type": "text",
                    "text": json.dumps({
                        "action": "create_design",
                        "furniture_type": "bench",
                        "species": "teak",
                        "stock_category": "hardwood",
                        "dimensions_mm": {"L": 1500, "W": 400, "H": 450, "T": 30},
                        "seats": 0,
                        "normalized_prompt": "",
                        "reply": "",
                    }),
                }],
            }],
        }

        def fake_urlopen(request, timeout):
            self.assertEqual(request.full_url, llm_client.GEMINI_INTERACTIONS_URL)
            self.assertEqual(request.get_header("X-goog-api-key"), "unit-test-key")
            body = json.loads(request.data.decode("utf-8"))
            self.assertFalse(body["store"])
            self.assertEqual(body["model"], "gemini-test-model")
            return FakeResponse(provider_payload)

        with patch("backend.ai.llm_client.urllib.request.urlopen", side_effect=fake_urlopen):
            result = llm_client.interpret("Buat bangku jati 1500 x 400 x 450 mm")

        self.assertEqual(result["action"], "create_design")
        self.assertEqual(result["furniture_type"], "bench")
        self.assertEqual(result["dimensions_mm"]["L"], 1500)

    def test_unconfigured_key_is_rejected_before_network(self):
        config.GEMINI_API_KEY = ""
        with self.assertRaises(llm_client.GeminiError) as caught:
            llm_client.interpret("hello")
        self.assertEqual(caught.exception.code, "ai_not_configured")

    def test_numeric_output_is_bounded(self):
        result = llm_client._clean_intent({
            "action": "create_design",
            "furniture_type": "bench",
            "species": "x" * 120,
            "stock_category": "offcut",
            "dimensions_mm": {"L": 99999, "W": 380, "H": -10, "T": 30},
            "seats": 99,
            "normalized_prompt": "",
            "reply": "",
        })
        self.assertEqual(result["dimensions_mm"], {"L": 0, "W": 380, "H": 0, "T": 30})
        self.assertEqual(result["seats"], 0)
        self.assertEqual(len(result["species"]), 80)


if __name__ == "__main__":
    unittest.main()
