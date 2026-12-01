from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
import pytest

from app.db.database import Base, get_db
from app.main import app


@pytest.fixture()
def client(tmp_path):
    db_url = f"sqlite:///{tmp_path}/test_dj.db"
    engine = create_engine(db_url, connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_demo_playlist_and_honest_provenance(client):
    res = client.post("/api/playlists/demo")
    assert res.status_code == 200
    pl = res.json()
    assert pl["track_count"] == 20
    assert pl["source"] == "demo"

    tracks = client.get(f"/api/playlists/{pl['id']}/tracks").json()
    assert len(tracks) == 20
    for tr in tracks:
        assert tr["analysis"] is not None
        assert tr["analysis"]["analysis_source"] == "estimated_heuristic"
        assert tr["analysis"]["bpm"] is None  # Never fabricated


def test_mood_command_gradual_dance_floor(client):
    client.post("/api/playlists/demo")
    res = client.post(
        "/api/dj/command",
        json={"command": "I want people to start getting on the dance floor, but don't go crazy yet"},
    )
    assert res.status_code == 200
    session = res.json()
    assert session["mood_preset"] == "Dance Floor Warm-up"
    assert session["energy_direction"] == "ramp_up"
    assert session["target_energy"] <= 7

    queue = client.get("/api/dj/queue").json()
    assert len(queue) > 5
    for item in queue:
        assert item["reason"]
        assert item["track"]["analysis"]["energy"] >= 4


def test_mood_command_dinner_cooldown(client):
    client.post("/api/playlists/demo")
    res = client.post(
        "/api/dj/command",
        json={"command": "Slow things down a little. People are having dinner."},
    )
    assert res.status_code == 200
    session = res.json()
    assert session["mood_preset"] == "Calm & Elegant"
    assert session["energy_direction"] == "cool_down"
    assert session["target_energy"] <= 4


def test_queue_lock_preserved_across_mood_change(client):
    client.post("/api/playlists/demo")
    queue = client.get("/api/dj/queue").json()
    locked_id = queue[0]["id"]
    locked_track_id = queue[0]["track_id"]

    lock_res = client.post(f"/api/dj/queue/{locked_id}/lock")
    assert lock_res.status_code == 200
    assert lock_res.json()["locked"] is True

    client.patch("/api/dj/mood", json={"mood_preset": "High-Energy Party"})
    new_queue = client.get("/api/dj/queue").json()
    assert new_queue[0]["id"] == locked_id
    assert new_queue[0]["track_id"] == locked_track_id
    assert new_queue[0]["locked"] is True


def test_simulated_playback_flow(client):
    client.post("/api/playlists/demo")
    res = client.post("/api/playback/next")
    assert res.status_code == 200
    data = res.json()
    assert data["is_simulated"] is True
    assert data["adapter"] == "simulated"

    state = client.get("/api/playback/state").json()
    assert state["is_simulated"] is True
    assert state["is_playing"] is True
    assert state["current_track"] is not None

    client.post("/api/playback/pause")
    paused_state = client.get("/api/playback/state").json()
    assert paused_state["is_playing"] is False


def test_smart_intro_skip_and_mood_transition_planner(client):
    pl = client.post("/api/playlists/demo").json()
    tracks = client.get(f"/api/playlists/{pl['id']}/tracks").json()

    # 1. First track of session ("Lag Ja Gale", vocal_entry=18s) -> starts 10s before vocals (8s)
    lag_ja = next(t for t in tracks if "Lag Ja Gale" in t["name"])
    client.post(f"/api/playback/play?track_id={lag_ja['id']}")
    st = client.get("/api/playback/state").json()
    assert st["is_playing"] is True
    assert st["start_position_ms"] == 8000

    # Jump to High-Energy Party -> should schedule DJ transition ~15s out, NOT instant cut
    client.patch("/api/dj/mood", json={"mood_preset": "High-Energy Party"})
    st2 = client.get("/api/playback/state").json()
    assert st2["planned_transition_ms"] is not None
    assert 10000 <= (st2["planned_transition_ms"] - st2["progress_ms"]) <= 20000

    # Queue should ramp briskly toward party energy (first track >= 5, not stuck at 2-3)
    queue = client.get("/api/dj/queue").json()
    assert queue[0]["track"]["analysis"]["energy"] >= 5

    # Cancel ("Let Finish") clears planned transition
    client.post("/api/playback/transition/cancel")
    st3 = client.get("/api/playback/state").json()
    assert st3["planned_transition_ms"] is None

    # 2. Subsequent track ("Kajra Re", vocal_entry=24s) -> starts 2s before vocals (22s)
    kajra = next(t for t in tracks if "Kajra Re" in t["name"])
    client.post(f"/api/playback/play?track_id={kajra['id']}")
    st4 = client.get("/api/playback/state").json()
    assert st4["start_position_ms"] == kajra["analysis"]["vocal_entry_ms"] - 2000

    # 3. Direct unit check: vocal entry < 5s -> stays at 0
    from app.db.models import DJSession, TrackAnalysis
    from app.modules.dj_engine.engine import compute_start_position_ms
    short_intro = TrackAnalysis(vocal_entry_ms=4000)
    sess = DJSession(skip_long_intros="auto")
    pos_short, _ = compute_start_position_ms(short_intro, sess, is_first_track=False)
    assert pos_short == 0


def test_health_and_capabilities_mehfil_v1(client):
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json() == {"status": "ok", "app": "Mehfil", "version": "1.0.0"}

    caps = client.get("/api/capabilities")
    assert caps.status_code == 200
    assert caps.json()["app"] == "Mehfil"
    assert caps.json()["version"] == "1.0.0"


def test_vercel_ignores_local_sqlite_and_localhost_urls(monkeypatch):
    from app.config import Settings

    monkeypatch.setenv("VERCEL", "1")
    s = Settings(
        database_url="sqlite:///./ai_party_dj.db",
        frontend_url="http://localhost:3000",
        spotify_redirect_uri="http://127.0.0.1:8000/api/auth/spotify/callback",
    )
    assert s.normalized_database_url == "sqlite:////tmp/mehfil.db"
    assert s.persistence_mode == "ephemeral_tmp"
    assert s.effective_frontend_url == ""
    assert s.effective_spotify_redirect_uri == ""


def test_spotify_redirect_uri_consistent_across_login_and_callback(monkeypatch):
    from fastapi import Request
    from app.api import routes as routes_mod

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_PROJECT_PRODUCTION_URL", "mehfil-notionatul.vercel.app")
    monkeypatch.setattr(routes_mod.settings, "spotify_redirect_uri", "")

    def make_req(path: str, headers: list[tuple[bytes, bytes]]) -> Request:
        return Request(
            {
                "type": "http",
                "method": "GET",
                "path": path,
                "headers": headers,
                "scheme": "https",
                "server": ("mehfil-internal.vercel.app", 443),
            }
        )

    roan_login = routes_mod._resolve_spotify_redirect_uri(
        make_req(
            "/api/auth/spotify/login",
            [
                (b"origin", b"https://mehfil-roan.vercel.app"),
                (b"x-forwarded-host", b"mehfil-6ik7kdz22-notionatul.vercel.app"),
                (b"x-forwarded-proto", b"https"),
            ],
        )
    )
    roan_cb = routes_mod._resolve_spotify_redirect_uri(
        make_req(
            "/api/auth/spotify/callback",
            [
                (b"referer", b"https://accounts.spotify.com/"),
                (b"x-forwarded-host", b"mehfil-roan.vercel.app"),
                (b"x-forwarded-proto", b"https"),
            ],
        )
    )
    assert roan_login == "https://mehfil-roan.vercel.app/api/auth/spotify/callback"
    assert roan_cb == roan_login

    preview_login = routes_mod._resolve_spotify_redirect_uri(
        make_req(
            "/api/auth/spotify/login",
            [
                (b"origin", b"https://mehfil-6ik7kdz22-notionatul.vercel.app"),
                (b"x-forwarded-host", b"mehfil-6ik7kdz22-notionatul.vercel.app"),
                (b"x-forwarded-proto", b"https"),
            ],
        )
    )
    preview_cb = routes_mod._resolve_spotify_redirect_uri(
        make_req(
            "/api/auth/spotify/callback",
            [
                (b"referer", b"https://accounts.spotify.com/"),
                (b"x-forwarded-host", b"mehfil-6ik7kdz22-notionatul.vercel.app"),
                (b"x-forwarded-proto", b"https"),
            ],
        )
    )
    assert preview_login == "https://mehfil-notionatul.vercel.app/api/auth/spotify/callback"
    assert preview_cb == preview_login


def test_select_device_transfers_with_play_flag_and_reports_errors(client, monkeypatch):
    from app.api import routes as routes_mod

    captured: list[tuple[str, bool]] = []

    async def fake_token(db):
        return "tok-test"

    async def fake_transfer(token: str, device_id: str, play: bool = False):
        captured.append((device_id, play))
        if device_id == "missing-dev":
            return False, "Device not found"
        return True, "ok"

    monkeypatch.setattr(routes_mod, "get_valid_access_token", fake_token)
    monkeypatch.setattr(routes_mod, "spotify_transfer_playback", fake_transfer)

    res_ok = client.post(
        "/api/playback/device",
        json={"device_id": "iphone-123", "device_name": "This iPhone", "transfer": True, "play": True},
    )
    assert res_ok.status_code == 200
    assert res_ok.json()["status"] == "selected"
    assert captured[-1] == ("iphone-123", True)

    res_err = client.post(
        "/api/playback/device",
        json={"device_id": "missing-dev", "device_name": "Missing", "transfer": True, "play": True},
    )
    assert res_err.status_code == 200
    assert res_err.json()["status"] == "error"
    assert res_err.json()["error"] == "Device not found"


def test_upnext_fills_all_songs_matching_selected_mood(client):
    client.post("/api/playlists/demo")

    # Calm & Elegant should fill with all calm/dinner/romantic tracks (>5) and omit peak club bangers
    client.patch("/api/dj/mood", json={"mood_preset": "Calm & Elegant"})
    calm_queue = client.get("/api/dj/queue").json()
    assert len(calm_queue) > 5
    assert all(item["track"]["analysis"]["energy"] <= 5 for item in calm_queue)

    # High-Energy Party should fill with all high-energy/party tracks (>5) and omit slow ballads
    client.patch("/api/dj/mood", json={"mood_preset": "High-Energy Party"})
    party_queue = client.get("/api/dj/queue").json()
    assert len(party_queue) > 5
    assert all(item["track"]["analysis"]["energy"] >= 6 for item in party_queue)


def test_refresh_all_playlists_syncs_spotify_tracks(client, monkeypatch):
    from app.api import routes as routes_mod

    async def fake_token(db):
        return "tok-refresh"

    remote_tracks = [
        {
            "spotify_id": "tr_1",
            "uri": "spotify:track:tr_1",
            "name": "Song One",
            "artists": ["Artist A"],
            "album_name": "Album A",
            "album_art_url": None,
            "duration_ms": 210000,
            "release_year": 1995,
            "popularity": 80,
            "isrc": None,
        }
    ]

    async def fake_fetch_details(token: str, spotify_id: str):
        return (
            {"spotify_id": spotify_id, "name": "My Party List", "description": "", "image_url": None},
            list(remote_tracks),
        )

    async def fake_fetch_user_pls(token: str):
        return [{"spotify_id": "sp_pl_1", "name": "My Party List", "track_count": len(remote_tracks), "image_url": None}]

    monkeypatch.setattr(routes_mod, "get_valid_access_token", fake_token)
    monkeypatch.setattr(routes_mod, "fetch_playlist_details_and_tracks", fake_fetch_details)
    monkeypatch.setattr(routes_mod, "fetch_user_playlists", fake_fetch_user_pls)

    imp = client.post("/api/playlists/spotify/sp_pl_1/import")
    assert imp.status_code == 200
    assert imp.json()["track_count"] == 1

    # Add a second track on Spotify and refresh all playlists
    remote_tracks.append(
        {
            "spotify_id": "tr_2",
            "uri": "spotify:track:tr_2",
            "name": "Song Two",
            "artists": ["Artist B"],
            "album_name": "Album B",
            "album_art_url": None,
            "duration_ms": 220000,
            "release_year": 2004,
            "popularity": 85,
            "isrc": None,
        }
    )

    ref = client.post("/api/playlists/refresh")
    assert ref.status_code == 200
    body = ref.json()
    assert body["synced_count"] == 1
    assert body["playlists"][0]["track_count"] == 2
    assert len(body["remote_playlists"]) == 1



