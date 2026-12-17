"""Authenticated endpoints for Gemini-powered Wood Wise intent interpretation."""
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import config
from ..ai.limits import check_ai_rate_limit
from ..ai.llm_client import GeminiError, interpret
from ..errors import ApiError
from ..security import current_user

router = APIRouter(prefix="/api/ai", tags=["ai"])


class ActiveDesignIn(BaseModel):
    name: str = Field(default="", max_length=100)
    type: str = Field(default="", max_length=40)
    species: str = Field(default="", max_length=80)
    category: str = Field(default="", max_length=20)
    L: int = Field(default=0, ge=0, le=5000)
    W: int = Field(default=0, ge=0, le=5000)
    H: int = Field(default=0, ge=0, le=5000)
    T: int = Field(default=0, ge=0, le=500)


class InterpretIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    active_design: ActiveDesignIn | None = None
    previous_user_messages: list[str] = Field(default_factory=list, max_length=4)


@router.get("/status")
def ai_status():
    """Return non-sensitive configuration metadata; never return the API key."""
    return {
        "configured": bool((config.GEMINI_API_KEY or "").strip()),
        "provider": "Gemini",
        "model": config.GEMINI_MODEL,
    }


@router.post("/interpret")
def interpret_prompt(body: InterpretIn, user=Depends(current_user)):
    if not body.text.strip():
        raise ApiError(422, "invalid_input", "Please enter a message first.")
    if not (config.GEMINI_API_KEY or "").strip():
        raise ApiError(503, "ai_not_configured", "Gemini API key is not configured in backend/.env.")

    check_ai_rate_limit(user["id"])
    active_design = body.active_design.dict() if body.active_design else None
    try:
        intent = interpret(body.text.strip(), active_design, body.previous_user_messages)
    except GeminiError as exc:
        raise ApiError(exc.status_code, exc.code, exc.message) from None

    return {"intent": intent, "provider": "Gemini", "model": config.GEMINI_MODEL}
