import os
import sqlite3
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlparse

from data_loader import INITIAL_BUYER_BIDS

try:
    import pg8000.dbapi as pg_dbapi
    HAS_PG = True
except ImportError:
    pg_dbapi = None
    HAS_PG = False

_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
_PRIMARY_DB = os.path.join(_BASE_DIR, "kisansathi.db")
_FALLBACK_DB = "/tmp/kisansathi.db"
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
USE_POSTGRES = bool(DATABASE_URL and DATABASE_URL.startswith(("postgres://", "postgresql://")) and HAS_PG)


def _resolve_db_path() -> str:
    try:
        test_conn = sqlite3.connect(_PRIMARY_DB)
        test_conn.execute("CREATE TABLE IF NOT EXISTS _ping (x INTEGER)")
        test_conn.close()
        return _PRIMARY_DB
    except sqlite3.OperationalError:
        return _FALLBACK_DB


DB_PATH = _resolve_db_path()


class _UnifiedConn:
    """Thin wrapper normalizing SQLite and PostgreSQL (pg8000) dict-row cursors."""

    def __init__(self, raw_conn, is_pg: bool):
        self.raw_conn = raw_conn
        self.is_pg = is_pg

    def _adapt_sql(self, sql: str) -> str:
        if not self.is_pg:
            return sql
        return sql.replace("?", "%s")

    def execute(self, sql: str, params=()):
        cur = self.raw_conn.cursor()
        cur.execute(self._adapt_sql(sql), params)
        return cur

    def fetchone_dict(self, sql: str, params=()) -> Optional[dict]:
        cur = self.execute(sql, params)
        row = cur.fetchone()
        if row is None:
            return None
        if self.is_pg:
            cols = [d[0] for d in cur.description]
            return dict(zip(cols, row))
        return dict(row)

    def fetchall_dict(self, sql: str, params=()) -> list[dict]:
        cur = self.execute(sql, params)
        rows = cur.fetchall()
        if self.is_pg:
            cols = [d[0] for d in cur.description]
            return [dict(zip(cols, r)) for r in rows]
        return [dict(r) for r in rows]

    def commit(self):
        self.raw_conn.commit()

    def close(self):
        self.raw_conn.close()


def get_conn() -> _UnifiedConn:
    if USE_POSTGRES:
        parsed = urlparse(DATABASE_URL)
        raw = pg_dbapi.connect(
            user=parsed.username,
            password=parsed.password,
            host=parsed.hostname,
            port=parsed.port or 5432,
            database=parsed.path.lstrip("/"),
            ssl_context=True if "sslmode=require" in DATABASE_URL or "neon.tech" in (parsed.hostname or "") or "supabase" in (parsed.hostname or "") else None,
        )
        return _UnifiedConn(raw, True)
    raw = sqlite3.connect(DB_PATH, check_same_thread=False)
    raw.row_factory = sqlite3.Row
    return _UnifiedConn(raw, False)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db():
    conn = get_conn()
    id_pk = "SERIAL PRIMARY KEY" if conn.is_pg else "INTEGER PRIMARY KEY AUTOINCREMENT"

    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS farmers (
            id {id_pk},
            phone TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            village_cluster TEXT NOT NULL,
            preferred_lang TEXT DEFAULT 'bn',
            default_crop TEXT DEFAULT 'Tomato',
            created_at TEXT NOT NULL,
            last_login TEXT NOT NULL
        )
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS otp_sessions (
            phone TEXT PRIMARY KEY,
            otp_code TEXT NOT NULL,
            expires_at TEXT NOT NULL
        )
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS auth_tokens (
            token TEXT PRIMARY KEY,
            farmer_id INTEGER NOT NULL,
            created_at TEXT NOT NULL
        )
    """)

    conn.execute("""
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

    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS orders (
            id {id_pk},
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

    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS price_alerts (
            id {id_pk},
            farmer_id INTEGER,
            crop TEXT NOT NULL,
            target_price REAL NOT NULL,
            location TEXT NOT NULL,
            active INTEGER DEFAULT 1,
            created_at TEXT NOT NULL
        )
    """)

    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS slip_audits (
            id {id_pk},
            farmer_id INTEGER,
            mandi_name TEXT NOT NULL,
            crop TEXT NOT NULL,
            gross_value REAL NOT NULL,
            total_leakage REAL NOT NULL,
            leakage_pct REAL NOT NULL,
            dharta_kg REAL DEFAULT 0,
            verdict TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
    """)

    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS pool_intents (
            id {id_pk},
            farmer_id INTEGER,
            contact_name TEXT NOT NULL,
            cluster TEXT NOT NULL,
            mandi_name TEXT NOT NULL,
            crop TEXT NOT NULL,
            quantity REAL NOT NULL,
            road_km REAL NOT NULL,
            dispatch_date TEXT NOT NULL,
            is_demo INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        )
    """)

    count_row = conn.fetchone_dict("SELECT COUNT(*) AS cnt FROM buyer_bids")
    if (count_row or {}).get("cnt", 0) == 0:
        now = _now_iso()
        for b in INITIAL_BUYER_BIDS:
            conn.execute(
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

    existing_demo = conn.fetchone_dict("SELECT id FROM farmers WHERE phone = ?", ("9830012345",))
    if not existing_demo:
        now = _now_iso()
        conn.execute(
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
    row = conn.fetchone_dict("SELECT * FROM farmers WHERE phone = ?", (phone,))
    conn.close()
    return row


def create_otp(phone: str) -> str:
    otp_code = "123456" if phone == "9830012345" else f"{secrets.randbelow(900000) + 100000}"
    expires_at = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat()
    conn = get_conn()
    if conn.is_pg:
        conn.execute(
            "INSERT INTO otp_sessions (phone, otp_code, expires_at) VALUES (?, ?, ?) "
            "ON CONFLICT (phone) DO UPDATE SET otp_code = EXCLUDED.otp_code, expires_at = EXCLUDED.expires_at",
            (phone, otp_code, expires_at),
        )
    else:
        conn.execute(
            "INSERT OR REPLACE INTO otp_sessions (phone, otp_code, expires_at) VALUES (?, ?, ?)",
            (phone, otp_code, expires_at),
        )
    conn.commit()
    conn.close()
    return otp_code


def verify_otp(phone: str, otp_code: str) -> bool:
    conn = get_conn()
    row = conn.fetchone_dict("SELECT otp_code, expires_at FROM otp_sessions WHERE phone = ?", (phone,))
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
        row = conn.fetchone_dict("SELECT * FROM farmers WHERE id = ?", (existing["id"],))
    else:
        final_name = name.strip() if name and name.strip() else f"Farmer {phone[-4:]}"
        final_cluster = village_cluster or "Singur Farm Cluster (Hooghly)"
        final_lang = preferred_lang or "bn"
        conn.execute(
            """
            INSERT INTO farmers (phone, name, village_cluster, preferred_lang, default_crop, created_at, last_login)
            VALUES (?, ?, ?, ?, 'Tomato', ?, ?)
            """,
            (phone, final_name, final_cluster, final_lang, now, now),
        )
        conn.commit()
        row = conn.fetchone_dict("SELECT * FROM farmers WHERE phone = ?", (phone,))
    conn.close()
    return row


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
    row = conn.fetchone_dict(
        """
        SELECT f.* FROM farmers f
        JOIN auth_tokens t ON t.farmer_id = f.id
        WHERE t.token = ?
        """,
        (token,),
    )
    conn.close()
    return row


def delete_token(token: str):
    if not token:
        return
    conn = get_conn()
    conn.execute("DELETE FROM auth_tokens WHERE token = ?", (token,))
    conn.commit()
    conn.close()


def update_farmer_profile(farmer_id: int, preferred_lang: Optional[str] = None, village_cluster: Optional[str] = None, default_crop: Optional[str] = None) -> Optional[dict]:
    conn = get_conn()
    current = conn.fetchone_dict("SELECT * FROM farmers WHERE id = ?", (farmer_id,))
    if not current:
        conn.close()
        return None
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
    updated = conn.fetchone_dict("SELECT * FROM farmers WHERE id = ?", (farmer_id,))
    conn.close()
    return updated


# --- Buyer Bids Persistence ---

def _row_to_bid(row: dict) -> dict:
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
    if row.get("negotiation_status"):
        d["negotiation_status"] = row["negotiation_status"]
    return d


def get_all_bids() -> list[dict]:
    conn = get_conn()
    rows = conn.fetchall_dict("SELECT * FROM buyer_bids ORDER BY is_default DESC, created_at ASC, id ASC")
    conn.close()
    return [_row_to_bid(r) for r in rows]


def get_bid_by_id(bid_id: str) -> Optional[dict]:
    conn = get_conn()
    row = conn.fetchone_dict("SELECT * FROM buyer_bids WHERE id = ?", (bid_id,))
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
    row = conn.fetchone_dict("SELECT * FROM buyer_bids WHERE id = ?", (bid_id,))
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
    row = conn.fetchone_dict("SELECT * FROM buyer_bids WHERE is_default = 0 ORDER BY created_at DESC, id DESC LIMIT 1")
    if not row:
        row = conn.fetchone_dict("SELECT * FROM buyer_bids ORDER BY created_at DESC, id DESC LIMIT 1")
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
    conn.execute(
        """
        INSERT INTO orders (order_ref, farmer_id, buyer_name, crop, quantity, quality, agreed_price, net_payout, pickup, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?)
        """,
        (order_ref, farmer_id, buyer_name, crop, float(quantity), quality, float(agreed_price), float(net_payout), pickup or "Farm-Gate Pickup Confirmed", now),
    )
    conn.commit()
    row = conn.fetchone_dict("SELECT * FROM orders WHERE order_ref = ?", (order_ref,))
    conn.close()
    return row


def list_orders(farmer_id: Optional[int] = None) -> list[dict]:
    conn = get_conn()
    if farmer_id is not None:
        rows = conn.fetchall_dict("SELECT * FROM orders WHERE farmer_id = ? OR farmer_id IS NULL ORDER BY id DESC", (farmer_id,))
    else:
        rows = conn.fetchall_dict("SELECT * FROM orders ORDER BY id DESC")
    conn.close()
    return rows


# --- Price Alerts Persistence ---

def create_alert(farmer_id: Optional[int], crop: str, target_price: float, location: str) -> dict:
    now = _now_iso()
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO price_alerts (farmer_id, crop, target_price, location, active, created_at)
        VALUES (?, ?, ?, ?, 1, ?)
        """,
        (farmer_id, crop, float(target_price), location, now),
    )
    conn.commit()
    row = conn.fetchone_dict(
        "SELECT * FROM price_alerts WHERE crop = ? AND created_at = ? ORDER BY id DESC LIMIT 1",
        (crop, now),
    )
    conn.close()
    return row


def list_alerts(farmer_id: Optional[int] = None) -> list[dict]:
    conn = get_conn()
    if farmer_id is not None:
        rows = conn.fetchall_dict("SELECT * FROM price_alerts WHERE farmer_id = ? OR farmer_id IS NULL ORDER BY id DESC", (farmer_id,))
    else:
        rows = conn.fetchall_dict("SELECT * FROM price_alerts ORDER BY id DESC")
    conn.close()
    return rows


def delete_alert(alert_id: int) -> bool:
    conn = get_conn()
    existing = conn.fetchone_dict("SELECT id FROM price_alerts WHERE id = ?", (alert_id,))
    if not existing:
        conn.close()
        return False
    conn.execute("DELETE FROM price_alerts WHERE id = ?", (alert_id,))
    conn.commit()
    conn.close()
    return True


# --- Slip Audits & Community Mandi Trust ---

def create_slip_audit(
    farmer_id: Optional[int],
    mandi_name: str,
    crop: str,
    gross_value: float,
    total_leakage: float,
    leakage_pct: float,
    dharta_kg: float,
    verdict: str,
) -> dict:
    now = _now_iso()
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO slip_audits (farmer_id, mandi_name, crop, gross_value, total_leakage, leakage_pct, dharta_kg, verdict, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            farmer_id,
            mandi_name,
            crop,
            float(gross_value),
            float(total_leakage),
            float(leakage_pct),
            float(dharta_kg),
            verdict,
            now,
        ),
    )
    conn.commit()
    row = conn.fetchone_dict(
        "SELECT * FROM slip_audits WHERE mandi_name = ? AND created_at = ? ORDER BY id DESC LIMIT 1",
        (mandi_name, now),
    )
    conn.close()
    return row


def mandi_trust_stats(mandi_name: Optional[str] = None) -> list[dict]:
    conn = get_conn()
    if mandi_name:
        rows = conn.fetchall_dict(
            """
            SELECT
                mandi_name,
                COUNT(*) AS count,
                AVG(leakage_pct) AS avg_leakage_pct,
                AVG(CASE WHEN dharta_kg > 0 THEN 1.0 ELSE 0.0 END) AS dharta_incidence
            FROM slip_audits
            WHERE LOWER(mandi_name) = LOWER(?)
            GROUP BY mandi_name
            """,
            (mandi_name,),
        )
    else:
        rows = conn.fetchall_dict(
            """
            SELECT
                mandi_name,
                COUNT(*) AS count,
                AVG(leakage_pct) AS avg_leakage_pct,
                AVG(CASE WHEN dharta_kg > 0 THEN 1.0 ELSE 0.0 END) AS dharta_incidence
            FROM slip_audits
            GROUP BY mandi_name
            ORDER BY count DESC
            """
        )
    conn.close()
    return [
        {
            "mandi_name": r["mandi_name"],
            "count": int(r["count"]),
            "avg_leakage_pct": round(float(r["avg_leakage_pct"] or 0.0), 4),
            "dharta_incidence": round(float(r["dharta_incidence"] or 0.0), 4),
        }
        for r in rows
    ]


# --- Shared-Truck Pool Intents ---

def create_pool_intent(
    farmer_id: Optional[int],
    contact_name: str,
    cluster: str,
    mandi_name: str,
    crop: str,
    quantity: float,
    road_km: float,
    dispatch_date: str,
    is_demo: int = 0,
) -> dict:
    now = _now_iso()
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO pool_intents (farmer_id, contact_name, cluster, mandi_name, crop, quantity, road_km, dispatch_date, is_demo, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            farmer_id,
            contact_name,
            cluster,
            mandi_name,
            crop,
            float(quantity),
            float(road_km),
            dispatch_date,
            int(is_demo),
            now,
        ),
    )
    conn.commit()
    row = conn.fetchone_dict(
        "SELECT * FROM pool_intents WHERE cluster = ? AND mandi_name = ? AND dispatch_date = ? AND created_at = ? ORDER BY id DESC LIMIT 1",
        (cluster, mandi_name, dispatch_date, now),
    )
    conn.close()
    return row


def list_pool_intents(cluster: str, mandi_name: str, dispatch_date: str) -> list[dict]:
    conn = get_conn()
    rows = conn.fetchall_dict(
        """
        SELECT * FROM pool_intents
        WHERE cluster = ? AND mandi_name = ? AND dispatch_date = ?
        ORDER BY id ASC
        """,
        (cluster, mandi_name, dispatch_date),
    )
    conn.close()
    return rows
