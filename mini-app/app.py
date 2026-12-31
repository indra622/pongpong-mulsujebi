"""퐁퐁 물수제비: 우주까지 튕겨라! — 공동 랭킹 백엔드.

Flask + Python 표준 라이브러리만 사용한다. 외부 인터넷, /workspace 파일 접근,
계정/기기 조회 명령은 쓰지 않는다. 기록은 DATA_DIR(또는 현재 작업 폴더)의
ranking.db(SQLite)에 저장한다.
"""

import math
import os
import sqlite3
import unicodedata
from datetime import datetime, timedelta, timezone

from flask import Flask, jsonify, request

app = Flask(__name__)

KST = timezone(timedelta(hours=9))
TOP_N = 20
NICK_MAX = 16
MAX_DISTANCE = 4_200
MAX_SKIPS = 420


def _data_dir():
    d = os.environ.get("DATA_DIR") or os.getcwd()
    return d


def _db_path():
    return os.path.join(_data_dir(), "ranking.db")


def _connect():
    try:
        os.makedirs(_data_dir(), exist_ok=True)
    except OSError:
        pass
    conn = sqlite3.connect(_db_path(), timeout=5, isolation_level=None)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA busy_timeout=5000")
        conn.execute("PRAGMA journal_mode=WAL")
    except sqlite3.Error:
        pass
    return conn


def _init_db(conn):
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS rankings (
            user_id TEXT PRIMARY KEY,
            nickname TEXT NOT NULL,
            distance INTEGER NOT NULL DEFAULT 0,
            skips INTEGER NOT NULL DEFAULT 0,
            record_date TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )


def _now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def _today_kst():
    return datetime.now(KST).strftime("%Y-%m-%d")


def _ordered_rows(conn):
    return conn.execute(
        """
        SELECT user_id, nickname, distance, skips, record_date, updated_at
        FROM rankings
        ORDER BY distance DESC, skips DESC, updated_at ASC, user_id ASC
        """
    ).fetchall()


def _entry(row, rank):
    return {
        "rank": rank,
        "nickname": row["nickname"],
        "distance": int(row["distance"]),
        "skips": int(row["skips"]),
        "date": row["record_date"],
    }


def _snapshot(conn, user_id):
    """Return (top rankings, player_count, me)."""
    rows = _ordered_rows(conn)
    entries = [_entry(r, i + 1) for i, r in enumerate(rows[:TOP_N])]
    me = None
    if user_id:
        for i, r in enumerate(rows):
            if r["user_id"] == user_id:
                me = {
                    "nickname": r["nickname"],
                    "distance": int(r["distance"]),
                    "skips": int(r["skips"]),
                    "rank": i + 1,
                }
                break
    return entries, len(rows), me


def _clean_nickname(value):
    """Trim, drop control/format characters, and validate length 1..16."""
    if not isinstance(value, str):
        return None
    cleaned = "".join(ch for ch in unicodedata.normalize("NFC", value)
                      if not unicodedata.category(ch).startswith("C"))
    cleaned = cleaned.strip()
    if not cleaned or len(cleaned) > NICK_MAX:
        return None
    return cleaned


def _parse_distance(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, float) and not value.is_integer():
        return None
    distance = int(value)
    if distance <= 0 or distance > MAX_DISTANCE:
        return None
    return distance


def _parse_skips(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if isinstance(value, float):
        if not math.isfinite(value) or not value.is_integer():
            return None
    skips = int(value)
    if skips < 2 or skips > MAX_SKIPS:
        return None
    return skips


def _plausible(distance, skips):
    # First landing at 21.868 m. Even a whirlpool takes 80% of a normal hop.
    # Allow 24 m/s throughout, one long hop per 14, start bonus and late input.
    seconds = sum(max(400, 1000 - 6*n) for n in range(1, skips + 1)) / 1000
    # A slow section can also add 3 * .18 s after each event from hop 103.
    extra = math.ceil(skips / 14) * .5 + math.ceil(max(0, skips - 102) / 14) * .54
    minimum = math.floor(21.868 + 4 * .8 * (seconds - .994))
    return minimum <= distance <= 35 + math.ceil(24 * (seconds + extra + .3))


def _bad(message, status=400):
    return jsonify(error=message), status


@app.get("/api/load")
def load():
    """Initial data for every opener. Must stay identical between calls when nothing changed."""
    conn = _connect()
    try:
        _init_db(conn)
        entries, count, _ = _snapshot(conn, None)
        return jsonify(rankings=entries, player_count=count)
    finally:
        conn.close()


@app.get("/api/ranking")
def ranking():
    user_id = (request.headers.get("X-User") or "").strip()
    conn = _connect()
    try:
        _init_db(conn)
        entries, count, me = _snapshot(conn, user_id)
        response = jsonify(rankings=entries, player_count=count, me=me)
        if not user_id:
            response.headers["X-Ranking-Read-Only"] = "1"
        return response
    finally:
        conn.close()


@app.post("/api/score")
def score():
    user_id = (request.headers.get("X-User") or "").strip()
    if not user_id:
        return _bad("X-User 헤더가 필요해요.")

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _bad("JSON body가 필요해요.")

    nickname = _clean_nickname(data.get("nickname"))
    if nickname is None:
        return _bad("닉네임은 1~16자로 입력해 주세요.")

    distance = _parse_distance(data.get("distance"))
    if distance is None:
        return _bad("거리는 1~4200m 사이의 정수여야 해요.")

    skips = _parse_skips(data.get("skips"))
    if skips is None:
        return _bad("튕긴 횟수는 2~420회 사이의 정수여야 해요.")

    if not _plausible(distance, skips):
        return _bad("거리와 튕긴 횟수가 맞지 않아요.")

    conn = _connect()
    try:
        _init_db(conn)
        conn.execute("BEGIN IMMEDIATE")
        try:
            row = conn.execute(
                "SELECT nickname, distance, skips FROM rankings WHERE user_id = ?",
                (user_id,),
            ).fetchone()
            now = _now_iso()
            today = _today_kst()
            updated = False
            if row is None:
                conn.execute(
                    """
                    INSERT INTO rankings (user_id, nickname, distance, skips, record_date, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (user_id, nickname, distance, skips, today, now),
                )
                updated = True
            else:
                improved = distance > int(row["distance"]) or (
                    distance == int(row["distance"]) and skips > int(row["skips"])
                )
                if improved:
                    conn.execute(
                        """
                        UPDATE rankings
                        SET nickname = ?, distance = ?, skips = ?, record_date = ?, updated_at = ?
                        WHERE user_id = ?
                        """,
                        (nickname, distance, skips, today, now, user_id),
                    )
                    updated = True
                elif nickname != row["nickname"]:
                    conn.execute(
                        "UPDATE rankings SET nickname = ? WHERE user_id = ?",
                        (nickname, user_id),
                    )
            conn.execute("COMMIT")
        except Exception:
            conn.execute("ROLLBACK")
            raise

        entries, count, me = _snapshot(conn, user_id)
        return jsonify(rankings=entries, player_count=count, me=me, updated=updated)
    finally:
        conn.close()
