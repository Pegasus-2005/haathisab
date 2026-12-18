import os
import sqlite3
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from data_loader import INITIAL_BUYER_BIDS

_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
_PRIMARY_DB = os.path.join(_BASE_DIR, "kisansathi.db")
_FALLBACK_DB = "/tmp/kisansathi.db"


def _resolve_db_path() -> str:
    """Use backend/kisansathi.db locally, falling back to /tmp on read-only serverless hosts."""
    try:
        test_conn = sqlite3.connect(_PRIMARY_DB)
        test_conn.execute("CREATE TABLE IF NOT EXISTS _ping (x INTEGER)")
        test_conn.close()
        return _PRIMARY_DB
    except sqlite3.OperationalError:
        return _FALLBACK_DB


DB_PATH = _resolve_db_path()


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db():
    conn = get_conn()
    cur = conn.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS farmers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            phone TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            village_cluster TEXT NOT NULL,
            preferred_lang TEXT DEFAULT 'bn',
            default_crop TEXT DEFAULT 'Tomato',
            created_at TEXT NOT NULL,
            last_login TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS otp_sessions (
            phone TEXT PRIMARY KEY,
            otp_code TEXT NOT NULL,
            expires_at TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS auth_tokens (
            token TEXT PRIMARY KEY,
            farmer_id INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (farmer_id) REFERENCES farmers (id)
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS buyer_bids (
            id TEXT PRIMARY KEY,
            buyer_name TEXT NOT NULL,
            rating REAL NOT NULL,
            pickup TEXT NOT NULL,
            price_premium_pct REAL,
            custom_price REAL,
            commission_pct REAL NOT NULL,
            negotiation_status TEXT,
            is_default INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_ref TEXT UNIQUE NOT NULL,
            farmer_id INTEGER,
            buyer_name TEXT NOT NULL,
            crop TEXT NOT NULL,
            quantity REAL NOT NULL,
            quality TEXT NOT NULL,
            agreed_price REAL NOT NULL,
            net_payout REAL NOT NULL,
            pickup TEXT,
            status TEXT DEFAULT 'CONFIRMED',
            created_at TEXT NOT NULL
        )
    """)

    # Seed default institutional buyer bids if table is empty
    cur.execute("SELECT COUNT(*) FROM buyer_bids")
    if cur.fetchone()[0] == 0:
        now = _now_iso()
        for b in INITIAL_BUYER_BIDS:
            cur.execute(
                """
                INSERT INTO buyer_bids (
                    id, buyer_name, rating, pickup, price_premium_pct,
                    custom_price, commission_pct, negotiation_status, is_default, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    b["id"],
                    b["buyer_name"],
                    b.get("rating", 4.7),
                    b["pickup"],
                    b.get("price_premium_pct"),
                    b.get("custom_price"),
                    b.get("commission_pct", 0.0),
                    None,
                    now,
                ),
            )

    # Seed demo farmer Ramesh Mondal (9830012345) if not present
    cur.execute("SELECT id FROM farmers WHERE phone = ?", ("9830012345",))
    if not cur.fetchone():
        now = _now_iso()
        cur.execute(
            """
            INSERT INTO farmers (phone, name, village_cluster, preferred_lang, default_crop, created_at, last_login)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            ("9830012345", "Ramesh Mondal", "Singur Farm Cluster (Hooghly)", "bn", "Tomato", now, now),
        )

    conn.commit()
    conn.close()


# --- Farmer & OTP Auth Helpers ---

def get_farmer_by_phone(phone: str) -> Optional[dict]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM farmers WHERE phone = ?", (phone,)).fetchone()
    conn.close()
    return dict(row) if row else None


def create_otp(phone: str) -> str:
    # Deterministic demo OTP for demo number, random 6-digit for others
    otp_code = "123456" if phone == "9830012345" else f"{secrets.randbelow(900000) + 100000}"
    expires_at = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat()
    conn = get_conn()
    conn.execute(
        "INSERT OR REPLACE INTO otp_sessions (phone, otp_code, expires_at) VALUES (?, ?, ?)",
        (phone, otp_code, expires_at),
    )
    conn.commit()
    conn.close()
    return otp_code


def verify_otp(phone: str, otp_code: str) -> bool:
    conn = get_conn()
    row = conn.execute("SELECT otp_code, expires_at FROM otp_sessions WHERE phone = ?", (phone,)).fetchone()
    if not row:
        conn.close()
        return False
    valid = row["otp_code"] == otp_code.strip()
    if valid:
        try:
            exp = datetime.fromisoformat(row["expires_at"])
            if datetime.now(timezone.utc) > exp:
                valid = False
        except ValueError:
            pass
    if valid:
        conn.execute("DELETE FROM otp_sessions WHERE phone = ?", (phone,))
        conn.commit()
    conn.close()
    return valid


def upsert_farmer(phone: str, name: Optional[str], village_cluster: Optional[str], preferred_lang: Optional[str]) -> dict:
    existing = get_farmer_by_phone(phone)
    now = _now_iso()
    conn = get_conn()
    if existing:
        new_name = name.strip() if name and name.strip() else existing["name"]
        new_cluster = village_cluster if village_cluster else existing["village_cluster"]
        new_lang = preferred_lang if preferred_lang else existing["preferred_lang"]
        conn.execute(
            "UPDATE farmers SET name = ?, village_cluster = ?, preferred_lang = ?, last_login = ? WHERE id = ?",
            (new_name, new_cluster, new_lang, now, existing["id"]),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM farmers WHERE id = ?", (existing["id"],)).fetchone()
    else:
        final_name = name.strip() if name and name.strip() else f"Farmer {phone[-4:]}"
        final_cluster = village_cluster or "Singur Farm Cluster (Hooghly)"
        final_lang = preferred_lang or "bn"
        cur = conn.execute(
            """
            INSERT INTO farmers (phone, name, village_cluster, preferred_lang, default_crop, created_at, last_login)
            VALUES (?, ?, ?, ?, 'Tomato', ?, ?)
            """,
            (phone, final_name, final_cluster, final_lang, now, now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM farmers WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    return dict(row)


def create_token(farmer_id: int) -> str:
    token = secrets.token_urlsafe(32)
    conn = get_conn()
    conn.execute(
        "INSERT INTO auth_tokens (token, farmer_id, created_at) VALUES (?, ?, ?)",
        (token, farmer_id, _now_iso()),
    )
    conn.commit()
    conn.close()
    return token


def get_farmer_by_token(token: str) -> Optional[dict]:
    if not token:
        return None
    conn = get_conn()
    row = conn.execute(
        """
        SELECT f.* FROM farmers f
        JOIN auth_tokens t ON t.farmer_id = f.id
        WHERE t.token = ?
        """,
        (token,),
    ).fetchone()
    conn.close()
    return dict(row) if row else None


def delete_token(token: str):
    if not token:
        return
    conn = get_conn()
    conn.execute("DELETE FROM auth_tokens WHERE token = ?", (token,))
    conn.commit()
    conn.close()


def update_farmer_profile(farmer_id: int, preferred_lang: Optional[str] = None, village_cluster: Optional[str] = None, default_crop: Optional[str] = None) -> Optional[dict]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM farmers WHERE id = ?", (farmer_id,)).fetchone()
    if not row:
        conn.close()
        return None
    current = dict(row)
    conn.execute(
        "UPDATE farmers SET preferred_lang = ?, village_cluster = ?, default_crop = ? WHERE id = ?",
        (
            preferred_lang or current["preferred_lang"],
            village_cluster or current["village_cluster"],
            default_crop or current["default_crop"],
            farmer_id,
        ),
    )
    conn.commit()
    updated = dict(conn.execute("SELECT * FROM farmers WHERE id = ?", (farmer_id,)).fetchone())
    conn.close()
    return updated


# --- Buyer Bids Persistence ---

def _row_to_bid(row: sqlite3.Row) -> dict:
    d = {
        "id": row["id"],
        "buyer_name": row["buyer_name"],
        "rating": row["rating"],
        "pickup": row["pickup"],
        "commission_pct": row["commission_pct"],
        "is_default": bool(row["is_default"]),
    }
    if row["price_premium_pct"] is not None:
        d["price_premium_pct"] = row["price_premium_pct"]
    if row["custom_price"] is not None:
        d["custom_price"] = row["custom_price"]
    if row["negotiation_status"]:
        d["negotiation_status"] = row["negotiation_status"]
    return d


def get_all_bids() -> list[dict]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM buyer_bids ORDER BY is_default DESC, created_at ASC, id ASC").fetchall()
    conn.close()
    return [_row_to_bid(r) for r in rows]


def get_bid_by_id(bid_id: str) -> Optional[dict]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM buyer_bids WHERE id = ?", (bid_id,)).fetchone()
    conn.close()
    return _row_to_bid(row) if row else None


def add_bid(buyer_name: str, custom_price: float, pickup: str) -> dict:
    existing = get_all_bids()
    next_num = len(existing) + 1
    existing_ids = {b["id"] for b in existing}
    while f"B{next_num}" in existing_ids:
        next_num += 1
    bid_id = f"B{next_num}"
    now = _now_iso()
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO buyer_bids (id, buyer_name, rating, pickup, price_premium_pct, custom_price, commission_pct, negotiation_status, is_default, created_at)
        VALUES (?, ?, 4.7, ?, NULL, ?, 0.0, NULL, 0, ?)
        """,
        (bid_id, buyer_name, pickup, float(custom_price), now),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM buyer_bids WHERE id = ?", (bid_id,)).fetchone()
    conn.close()
    return _row_to_bid(row)


def update_bid_negotiation(bid_id: str, custom_price: float, status: str):
    conn = get_conn()
    conn.execute(
        "UPDATE buyer_bids SET custom_price = ?, negotiation_status = ? WHERE id = ?",
        (float(custom_price), status, bid_id),
    )
    conn.commit()
    conn.close()


def delete_latest_bid() -> Optional[dict]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM buyer_bids WHERE is_default = 0 ORDER BY created_at DESC, id DESC LIMIT 1").fetchone()
    if not row:
        row = conn.execute("SELECT * FROM buyer_bids ORDER BY created_at DESC, id DESC LIMIT 1").fetchone()
    if not row:
        conn.close()
        return None
    deleted = _row_to_bid(row)
    conn.execute("DELETE FROM buyer_bids WHERE id = ?", (row["id"],))
    conn.commit()
    conn.close()
    return deleted


def reset_bids() -> list[dict]:
    conn = get_conn()
    conn.execute("DELETE FROM buyer_bids")
    now = _now_iso()
    for b in INITIAL_BUYER_BIDS:
        conn.execute(
            """
            INSERT INTO buyer_bids (
                id, buyer_name, rating, pickup, price_premium_pct,
                custom_price, commission_pct, negotiation_status, is_default, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 1, ?)
            """,
            (
                b["id"],
                b["buyer_name"],
                b.get("rating", 4.7),
                b["pickup"],
                b.get("price_premium_pct"),
                b.get("custom_price"),
                b.get("commission_pct", 0.0),
                now,
            ),
        )
    conn.commit()
    conn.close()
    return get_all_bids()


# --- Orders Persistence ---

def create_order(farmer_id: Optional[int], buyer_name: str, crop: str, quantity: float, quality: str, agreed_price: float, net_payout: float, pickup: Optional[str]) -> dict:
    order_ref = f"KS-{secrets.token_hex(3).upper()}"
    now = _now_iso()
    conn = get_conn()
    cur = conn.execute(
        """
        INSERT INTO orders (order_ref, farmer_id, buyer_name, crop, quantity, quality, agreed_price, net_payout, pickup, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?)
        """,
        (order_ref, farmer_id, buyer_name, crop, float(quantity), quality, float(agreed_price), float(net_payout), pickup or "Farm-Gate Pickup Confirmed", now),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM orders WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    return dict(row)


def list_orders(farmer_id: Optional[int] = None) -> list[dict]:
    conn = get_conn()
    if farmer_id is not None:
        rows = conn.execute("SELECT * FROM orders WHERE farmer_id = ? OR farmer_id IS NULL ORDER BY id DESC", (farmer_id,)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM orders ORDER BY id DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]
