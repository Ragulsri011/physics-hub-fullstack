from functools import lru_cache

from django.conf import settings


@lru_cache(maxsize=2)
def gemini_client(timeout_ms=45_000):
    if not settings.GEMINI_API_KEY:
        return None
    from google import genai

    return genai.Client(api_key=settings.GEMINI_API_KEY, http_options={"timeout": timeout_ms, "api_version": "v1beta"})


def gemini_text(client, contents, *, system_instruction="", max_output_tokens=1000, response_schema=None):
    from google.genai import types

    config = types.GenerateContentConfig(
        system_instruction=system_instruction or None,
        max_output_tokens=max_output_tokens,
        response_mime_type="application/json" if response_schema else None,
        response_schema=response_schema,
    )
    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=contents,
        config=config,
    )
    return (response.text or "").strip()


def gemini_error_message(error):
    error_type = type(error).__name__.lower()
    status = getattr(error, "status_code", None) or getattr(error, "code", None)
    detail = str(error).lower()
    if "importerror" in error_type or "modulenotfound" in error_type:
        return "The Google Gen AI SDK is missing. Install requirements.txt and restart Django."
    if "auth" in error_type or status == 401 or "invalid api key" in detail or "api key not valid" in detail:
        return "Gemini rejected the API key. Check GEMINI_API_KEY in .env and restart Django."
    if "permission" in error_type or status == 403:
        return "Gemini denied access to this model. Check the API key and model availability."
    if "notfound" in error_type or status == 404 or "model not found" in detail:
        return "The configured Gemini model is unavailable. Check GEMINI_MODEL."
    if "resourceexhausted" in error_type or "ratelimit" in error_type or status == 429:
        return "Gemini's free-tier rate limit was reached. Wait a little and try again."
    if status == 400:
        return "Gemini rejected the lesson request. Check the request schema and model compatibility."
    if "timeout" in error_type or "connect" in error_type or "connection" in error_type or "transport" in error_type:
        return "Physics Hub could not reach Gemini. Check the server connection and try again."
    return "Gemini is temporarily unavailable. Please try again shortly."


def lesson_api_error_message(error):
    return "Gemini lesson generation failed. " + gemini_error_message(error)
