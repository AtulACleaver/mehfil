import os
from pydantic_settings import BaseSettings, SettingsConfigDict


def _default_database_url() -> str:
    if os.getenv("VERCEL"):
        return "sqlite:////tmp/mehfil.db"
    return "sqlite:///./mehfil.db"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Mehfil"
    app_version: str = "1.0.0"

    database_url: str = _default_database_url()
    spotify_client_id: str = ""
    spotify_client_secret: str = ""
    spotify_redirect_uri: str = ""
    frontend_url: str = ""

    # Optional LLM configuration (supports free Gemini, Groq, local Ollama, or OpenAI)
    llm_base_url: str = ""
    llm_api_key: str = ""
    llm_model: str = "gemini-3.5-flash-lite"

    # Legacy OpenAI env vars (still supported as fallback)
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"

    @property
    def normalized_database_url(self) -> str:
        url = self.database_url or _default_database_url()
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+psycopg://", 1)
        if url.startswith("postgresql://") and "+psycopg" not in url:
            return url.replace("postgresql://", "postgresql+psycopg://", 1)
        # Guard against relative SQLite paths pasted into Vercel's read-only filesystem
        if self.is_vercel and url.startswith("sqlite:///") and not url.startswith("sqlite:////tmp"):
            return "sqlite:////tmp/mehfil.db"
        return url

    @property
    def is_vercel(self) -> bool:
        return bool(os.getenv("VERCEL"))

    @property
    def persistence_mode(self) -> str:
        db_url = self.normalized_database_url
        if db_url.startswith("postgresql"):
            return "postgres"
        if db_url.startswith("sqlite:////tmp"):
            return "ephemeral_tmp"
        return "local_sqlite"

    @property
    def effective_frontend_url(self) -> str:
        if self.frontend_url:
            if self.is_vercel and ("localhost" in self.frontend_url or "127.0.0.1" in self.frontend_url):
                return ""
            return self.frontend_url.rstrip("/")
        if self.is_vercel:
            return ""
        return "http://localhost:3000"

    @property
    def effective_spotify_redirect_uri(self) -> str:
        if self.spotify_redirect_uri:
            if self.is_vercel and ("localhost" in self.spotify_redirect_uri or "127.0.0.1" in self.spotify_redirect_uri):
                return ""
            return self.spotify_redirect_uri
        return "" if self.is_vercel else "http://127.0.0.1:8000/api/auth/spotify/callback"

    @property
    def spotify_configured(self) -> bool:
        return bool(self.spotify_client_id and self.spotify_client_secret)

    @property
    def effective_llm_api_key(self) -> str:
        return self.llm_api_key or self.openai_api_key

    @property
    def effective_llm_base_url(self) -> str:
        if self.llm_base_url:
            return self.llm_base_url.rstrip("/")
        return "https://api.openai.com/v1"

    @property
    def effective_llm_model(self) -> str:
        if self.llm_api_key or self.llm_base_url:
            return self.llm_model
        return self.openai_model

    @property
    def llm_configured(self) -> bool:
        return bool(self.effective_llm_api_key or self.llm_base_url)


settings = Settings()
