import os
import re
import sys
from typing import Optional
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

# Ensure current directory is on sys.path for direct imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import database
from data_loader import CROP_PROFILES, FARMER_LOCATIONS, WB_MANDI_COORDS
from engines import estimate_trip_freight, get_forecaster, run_full_analysis
from slip_audit import audit_slip

try:
    import edge_tts
    HAS_EDGE_TTS = True
except ImportError:
    edge_tts = None
    HAS_EDGE_TTS = False

database.init_db()

app = FastAPI(title="HaatHisab Backend API", docs_url=None, redoc_url=None, openapi_url=None)

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

TTS_VOICES = {
    "bn": "bn-IN-TanishaaNeural",
    "hi": "hi-IN-SwaraNeural",
    "en": "en-IN-NeerjaNeural",
}


def _extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    if authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    return authorization.strip()


def _normalize_phone(raw_phone: str) -> str:
    digits = re.sub(r"\D", "", raw_phone or "")
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    if len(digits) != 10:
        raise HTTPException(status_code=400, detail="Please enter a valid 10-digit Indian mobile number.")
    return digits


class RequestOtpPayload(BaseModel):
    phone: str


class VerifyOtpPayload(BaseModel):
    phone: str
    otp: str
    name: Optional[str] = None
    village_cluster: Optional[str] = None
    preferred_lang: Optional[str] = "bn"


class ProfileUpdatePayload(BaseModel):
    preferred_lang: Optional[str] = None
    village_cluster: Optional[str] = None
    default_crop: Optional[str] = None


class AnalyzeRequest(BaseModel):
    crop: str
    quantity: float
    location: str
    storage: str
    urgency: str
    quality: str = "FAQ"
    shared_transport: bool = False
    cash_needed_today: float = 0.0


class BidRequest(BaseModel):
    buyer_name: str
    custom_price: float
    pickup: Optional[str] = None
    crop: str
    quantity: float
    location: str
    storage: str
    urgency: str
    quality: str = "FAQ"
    shared_transport: bool = False
    cash_needed_today: float = 0.0


class DeleteBidRequest(BaseModel):
    crop: str
    quantity: float
    location: str
    storage: str
    urgency: str
    quality: str = "FAQ"
    shared_transport: bool = False
    cash_needed_today: float = 0.0
    bid_id: Optional[str] = None


class NegotiateBidRequest(BaseModel):
    bid_id: str
    proposed_price: float
    crop: str
    quantity: float
    location: str
    storage: str
    urgency: str
    quality: str = "FAQ"
    shared_transport: bool = False
    cash_needed_today: float = 0.0


class SlipAuditRequest(BaseModel):
    mandi_name: str
    crop: str = "Tomato"
    gross_weight_kg: float
    tare_weight_kg: float = 0.0
    dharta_kg: float = 0.0
    rate_per_qtl: float
    commission_charged: float = 0.0
    hamali_charged: float = 0.0
    other_deductions: float = 0.0
    amount_paid: float


class PoolIntentRequest(BaseModel):
    cluster: str
    mandi_name: str
    crop: str
    quantity: float
    road_km: float
    dispatch_date: str
    contact_name: Optional[str] = None


class CreateAlertRequest(BaseModel):
    crop: str
    target_price: float
    location: str


class CreateOrderRequest(BaseModel):
    buyer_name: str
    crop: str
    quantity: float
    quality: str = "FAQ"
    agreed_price: float
    net_payout: float
    pickup: Optional[str] = None


class TtsRequest(BaseModel):
    text: str
    lang: str = "bn"


@app.get("/api/health")
def health():
    return {"status": "ok"}


# --- Phone OTP Authentication Endpoints ---

@app.post("/api/auth/request-otp")
def request_otp(payload: RequestOtpPayload):
    phone = _normalize_phone(payload.phone)
    existing = database.get_farmer_by_phone(phone)
    otp_code = database.create_otp(phone)
    return {
        "status": "ok",
        "phone": phone,
        "is_existing_user": bool(existing),
        "farmer_name": existing["name"] if existing else None,
        "demo_otp": otp_code,
        "message": "OTP generated successfully.",
    }


@app.post("/api/auth/verify-otp")
def verify_otp(payload: VerifyOtpPayload):
    phone = _normalize_phone(payload.phone)
    if not database.verify_otp(phone, payload.otp):
        raise HTTPException(status_code=401, detail="Invalid or expired OTP. Please try again.")
    farmer = database.upsert_farmer(
        phone=phone,
        name=payload.name,
        village_cluster=payload.village_cluster,
        preferred_lang=payload.preferred_lang,
    )
    token = database.create_token(farmer["id"])
    return {"status": "ok", "token": token, "farmer": farmer}


@app.post("/api/auth/demo-login")
def demo_login():
    farmer = database.upsert_farmer(
        phone="9830012345",
        name="Ramesh Mondal",
        village_cluster="Singur Farm Cluster (Hooghly)",
        preferred_lang=None,
    )
    token = database.create_token(farmer["id"])
    return {"status": "ok", "token": token, "farmer": farmer}


@app.get("/api/auth/me")
def auth_me(authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer_token(authorization)
    farmer = database.get_farmer_by_token(token)
    if not farmer:
        raise HTTPException(status_code=401, detail="Session expired or not signed in.")
    return {"farmer": farmer}


@app.patch("/api/auth/profile")
def update_profile(payload: ProfileUpdatePayload, authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer_token(authorization)
    farmer = database.get_farmer_by_token(token)
    if not farmer:
        raise HTTPException(status_code=401, detail="Not signed in.")
    updated = database.update_farmer_profile(
        farmer_id=farmer["id"],
        preferred_lang=payload.preferred_lang,
        village_cluster=payload.village_cluster,
        default_crop=payload.default_crop,
    )
    return {"status": "ok", "farmer": updated}


@app.post("/api/auth/logout")
def auth_logout(authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer_token(authorization)
    if token:
        database.delete_token(token)
    return {"status": "ok"}


# --- Core Advisory & Reverse Auction Endpoints ---

@app.get("/api/seed-info")
def seed_info():
    bids = database.get_all_bids()
    return {
        "crops": list(CROP_PROFILES.keys()),
        "locations": list(FARMER_LOCATIONS.keys()),
        "buyer_bids": bids,
    }


def _compute_trust_entry(stat: dict) -> dict:
    audits = int(stat.get("count") or 0)
    avg_leak = float(stat.get("avg_leakage_pct") or 0.0)
    dharta_inc = float(stat.get("dharta_incidence") or 0.0)
    score = round(max(0.0, min(100.0, 100.0 - (avg_leak * 1000.0) - (dharta_inc * 20.0))), 1)
    label = "TRUSTED" if score >= 80 else ("CAUTION" if score >= 60 else "HIGH_RISK")
    return {
        "mandi_name": stat["mandi_name"],
        "score": score,
        "audits": audits,
        "label": label,
        "low_sample": audits < 5,
        "avg_leakage_pct": round(avg_leak, 4),
        "dharta_incidence": round(dharta_inc, 4),
    }


def _attach_trust(result: dict) -> dict:
    stats = database.mandi_trust_stats()
    if not stats:
        return result
    lookup = {s["mandi_name"].lower(): _compute_trust_entry(s) for s in stats}
    for opt in result.get("ranked_options", []):
        if opt.get("type") in ("MANDI_NOW", "MANDI_WAIT"):
            base = (
                opt.get("option_name", "")
                .replace(" (Sell Today)", "")
                .replace(" (Wait 3 Days)", "")
                .strip()
                .lower()
            )
            match = lookup.get(base)
            if not match and base:
                first_word = base.split()[0]
                match = next((v for k, v in lookup.items() if first_word in k), None)
            if match:
                opt["trust"] = {
                    "score": match["score"],
                    "audits": match["audits"],
                    "label": match["label"],
                    "low_sample": match["low_sample"],
                }
    return result


def _match_mandi_key(mandi_name: str, candidates: dict):
    low = (mandi_name or "").strip().lower()
    if not low:
        return None
    first_word = low.split()[0]
    for key, val in candidates.items():
        k_low = key.lower()
        if low == k_low or first_word in k_low or k_low.split()[0] in low:
            return val
    return None


def _mask_name(raw_name: str) -> str:
    parts = (raw_name or "Farmer").strip().split()
    if len(parts) >= 2:
        return f"{parts[0]} {parts[1][0].upper()}."
    return parts[0]


def _pool_summary(cluster: str, mandi_name: str, dispatch_date: str, req_qty: float = 25.0, road_km: Optional[float] = None) -> dict:
    rows = database.list_pool_intents(cluster, mandi_name, dispatch_date)
    members = [
        {
            "contact_name": _mask_name(r.get("contact_name") or "Farmer"),
            "quantity": round(float(r.get("quantity") or 0.0), 1),
            "crop": r.get("crop") or "",
            "is_demo": bool(r.get("is_demo")),
        }
        for r in rows
    ]
    total_qty = round(sum(float(r.get("quantity") or 0.0) for r in rows), 1)
    effective_qty = max(total_qty, float(req_qty), 1.0)
    eff_km = float(road_km) if road_km is not None else (float(rows[0]["road_km"]) if rows else 20.0)
    truck_capacity_qtl = 100.0
    solo_freight = round(estimate_trip_freight(eff_km, req_qty) + (30.0 * req_qty), 0)
    pooled_trip = round(estimate_trip_freight(eff_km, effective_qty) + (30.0 * effective_qty), 0)
    my_share = round(pooled_trip * (req_qty / effective_qty), 0)
    saving = round(max(0.0, solo_freight - my_share), 0)
    return {
        "cluster": cluster,
        "mandi_name": mandi_name,
        "dispatch_date": dispatch_date,
        "members": members,
        "total_qty": total_qty,
        "truck_capacity_qtl": truck_capacity_qtl,
        "over_capacity": total_qty > truck_capacity_qtl,
        "solo_freight": solo_freight,
        "pooled_trip": pooled_trip,
        "my_share": my_share,
        "saving": saving,
    }


@app.post("/api/analyze")
def analyze(payload: AnalyzeRequest):
    bids = database.get_all_bids()
    res = run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=bids,
        quality=payload.quality,
        shared_transport=payload.shared_transport,
        cash_needed_today=payload.cash_needed_today,
    )
    return _attach_trust(res)


@app.post("/api/auction/bid")
def place_bid(payload: BidRequest):
    database.add_bid(
        buyer_name=payload.buyer_name,
        custom_price=payload.custom_price,
        pickup=payload.pickup or "Farm-Gate Pickup (₹0 Transport)",
    )
    bids = database.get_all_bids()
    res = run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=bids,
        quality=payload.quality,
        shared_transport=payload.shared_transport,
        cash_needed_today=payload.cash_needed_today,
    )
    return _attach_trust(res)


@app.post("/api/auction/negotiate")
def negotiate_bid(payload: NegotiateBidRequest):
    target_bid = database.get_bid_by_id(payload.bid_id)
    if not target_bid:
        raise HTTPException(status_code=404, detail=f"Buyer bid '{payload.bid_id}' not found")

    bids = database.get_all_bids()
    baseline = run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=bids,
        quality=payload.quality,
        shared_transport=payload.shared_transport,
        cash_needed_today=payload.cash_needed_today,
    )
    matched_opt = next(
        (o for o in baseline["ranked_options"] if o.get("bid_id") == payload.bid_id),
        None,
    )
    current_price = float(matched_opt["listed_price"]) if matched_opt else float(target_bid.get("custom_price") or 0.0)
    proposed = float(payload.proposed_price)
    pct_inc = (proposed - current_price) / max(current_price, 1.0)

    if pct_inc <= 0.03:
        status = "ACCEPTED"
        final_price = round(proposed, 0)
        database.update_bid_negotiation(payload.bid_id, final_price, "ACCEPTED")
        msg = f"{target_bid['buyer_name']} accepted your counter-offer of ₹{int(final_price):,}/qtl!"
    elif pct_inc <= 0.06:
        status = "COUNTERED"
        final_price = round((current_price + proposed) / 2.0, 0)
        database.update_bid_negotiation(payload.bid_id, final_price, "COUNTERED")
        msg = f"{target_bid['buyer_name']} met you halfway with a final offer of ₹{int(final_price):,}/qtl."
    else:
        status = "DECLINED"
        final_price = round(current_price, 0)
        msg = f"{target_bid['buyer_name']} declined ₹{int(proposed):,}/qtl; original ₹{int(final_price):,}/qtl stands."

    updated_bids = database.get_all_bids()
    updated = run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=updated_bids,
        quality=payload.quality,
        shared_transport=payload.shared_transport,
        cash_needed_today=payload.cash_needed_today,
    )
    updated["negotiation_result"] = {
        "bid_id": payload.bid_id,
        "buyer_name": target_bid["buyer_name"],
        "status": status,
        "original_price": round(current_price, 0),
        "proposed_price": round(proposed, 0),
        "final_price": final_price,
        "message": msg,
    }
    return _attach_trust(updated)


@app.post("/api/auction/bid/delete-latest")
def delete_latest_bid_with_analysis(payload: DeleteBidRequest):
    database.delete_latest_bid()
    bids = database.get_all_bids()
    res = run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=bids,
        quality=payload.quality,
        shared_transport=payload.shared_transport,
        cash_needed_today=payload.cash_needed_today,
    )
    return _attach_trust(res)


@app.delete("/api/auction/bid/latest")
def delete_latest_bid():
    removed = database.delete_latest_bid()
    remaining = len(database.get_all_bids())
    if removed:
        return {"status": "ok", "deleted": removed, "remaining": remaining}
    return {"status": "empty", "message": "No bids to delete"}


@app.post("/api/auction/reset")
def reset_bids(payload: Optional[DeleteBidRequest] = None):
    bids = database.reset_bids()
    if payload:
        res = run_full_analysis(
            crop=payload.crop,
            quantity=payload.quantity,
            location=payload.location,
            storage=payload.storage,
            urgency=payload.urgency,
            buyer_bids=bids,
            quality=payload.quality,
            shared_transport=payload.shared_transport,
            cash_needed_today=payload.cash_needed_today,
        )
        return _attach_trust(res)
    return {"status": "ok", "message": "Reset to default bids", "total_bids": len(bids)}


# --- Mandi Slip Audit & Community Trust ---

@app.post("/api/slip-audit")
def create_slip_audit_endpoint(payload: SlipAuditRequest, authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer_token(authorization)
    farmer = database.get_farmer_by_token(token) if token else None

    coord_match = _match_mandi_key(payload.mandi_name, WB_MANDI_COORDS)
    ref_comm = float(coord_match["commission_pct"]) if coord_match else 0.06

    real_markets = get_forecaster(payload.crop).parsed.get("real_markets", {})
    mkt_match = _match_mandi_key(payload.mandi_name, real_markets)
    market_price = float(mkt_match["latest_price"]) if mkt_match else None

    audit_res = audit_slip(payload.model_dump(), reference_commission_pct=ref_comm, market_price=market_price)
    database.create_slip_audit(
        farmer_id=farmer["id"] if farmer else None,
        mandi_name=payload.mandi_name.strip(),
        crop=payload.crop,
        gross_value=audit_res["gross_value"],
        total_leakage=audit_res["total_leakage"],
        leakage_pct=audit_res["leakage_pct"],
        dharta_kg=audit_res["dharta_kg"],
        verdict=audit_res["verdict"],
    )
    stats = database.mandi_trust_stats(payload.mandi_name.strip())
    trust_entry = _compute_trust_entry(stats[0]) if stats else None
    return {"audit": audit_res, "mandi_trust": trust_entry}


@app.get("/api/mandi-trust")
def get_mandi_trust():
    stats = database.mandi_trust_stats()
    return {"mandis": [_compute_trust_entry(s) for s in stats]}


# --- Shared-Truck Pool Matcher ---

@app.post("/api/pool/intent")
def create_pool_intent_endpoint(payload: PoolIntentRequest, authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer_token(authorization)
    farmer = database.get_farmer_by_token(token) if token else None
    contact = (payload.contact_name or (farmer["name"] if farmer else "Farmer")).strip()

    database.create_pool_intent(
        farmer_id=farmer["id"] if farmer else None,
        contact_name=contact,
        cluster=payload.cluster,
        mandi_name=payload.mandi_name,
        crop=payload.crop,
        quantity=payload.quantity,
        road_km=payload.road_km,
        dispatch_date=payload.dispatch_date,
        is_demo=0,
    )

    existing = database.list_pool_intents(payload.cluster, payload.mandi_name, payload.dispatch_date)
    non_demo_count = sum(1 for r in existing if not r.get("is_demo"))
    if non_demo_count <= 1 and len(existing) <= 1 and os.environ.get("DEMO_POOL_SEED", "1") != "0":
        database.create_pool_intent(
            farmer_id=None,
            contact_name="Sukanta P.",
            cluster=payload.cluster,
            mandi_name=payload.mandi_name,
            crop=payload.crop,
            quantity=6.0,
            road_km=payload.road_km,
            dispatch_date=payload.dispatch_date,
            is_demo=1,
        )
        database.create_pool_intent(
            farmer_id=None,
            contact_name="Mitali D.",
            cluster=payload.cluster,
            mandi_name=payload.mandi_name,
            crop=payload.crop,
            quantity=9.0,
            road_km=payload.road_km,
            dispatch_date=payload.dispatch_date,
            is_demo=1,
        )

    return _pool_summary(
        cluster=payload.cluster,
        mandi_name=payload.mandi_name,
        dispatch_date=payload.dispatch_date,
        req_qty=payload.quantity,
        road_km=payload.road_km,
    )


@app.get("/api/pool")
def get_pool_endpoint(
    cluster: str,
    mandi_name: str,
    dispatch_date: str,
    quantity: float = 25.0,
    road_km: Optional[float] = None,
):
    return _pool_summary(
        cluster=cluster,
        mandi_name=mandi_name,
        dispatch_date=dispatch_date,
        req_qty=quantity,
        road_km=road_km,
    )


# --- Orders Persistence Endpoints ---

@app.post("/api/orders")
def create_order(payload: CreateOrderRequest, authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer_token(authorization)
    farmer = database.get_farmer_by_token(token)
    order = database.create_order(
        farmer_id=farmer["id"] if farmer else None,
        buyer_name=payload.buyer_name,
        crop=payload.crop,
        quantity=payload.quantity,
        quality=payload.quality,
        agreed_price=payload.agreed_price,
        net_payout=payload.net_payout,
        pickup=payload.pickup,
    )
    return {"status": "ok", "order": order}


@app.get("/api/orders")
def get_orders(authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer_token(authorization)
    farmer = database.get_farmer_by_token(token)
    orders = database.list_orders(farmer_id=farmer["id"] if farmer else None)
    return {"orders": orders}


# --- Target Price Alerts Endpoints ---

@app.post("/api/alerts")
def create_alert(payload: CreateAlertRequest, authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer_token(authorization)
    farmer = database.get_farmer_by_token(token)
    alert = database.create_alert(
        farmer_id=farmer["id"] if farmer else None,
        crop=payload.crop,
        target_price=payload.target_price,
        location=payload.location,
    )
    return {"status": "ok", "alert": alert}


@app.get("/api/alerts")
def get_alerts(authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer_token(authorization)
    farmer = database.get_farmer_by_token(token)
    alerts = database.list_alerts(farmer_id=farmer["id"] if farmer else None)
    return {"alerts": alerts}


@app.delete("/api/alerts/{alert_id}")
def remove_alert(alert_id: int):
    if not database.delete_alert(alert_id):
        raise HTTPException(status_code=404, detail="Price alert not found.")
    return {"status": "ok"}


# --- Neural TTS Endpoint (Bengali / Hindi / English) ---

@app.post("/api/tts")
async def synthesize_speech(payload: TtsRequest):
    if not HAS_EDGE_TTS:
        raise HTTPException(status_code=503, detail="Voice advisory service is temporarily unavailable.")
    text = (payload.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is required for speech synthesis.")
    voice = TTS_VOICES.get(payload.lang, TTS_VOICES["en"])
    rate_map = {"bn": "-2%", "hi": "-3%", "en": "-2%"}
    tts_rate = rate_map.get(payload.lang, "-2%")
    try:
        communicate = edge_tts.Communicate(text, voice=voice, rate=tts_rate)
        chunks = []
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio":
                chunks.append(chunk["data"])
        audio_bytes = b"".join(chunks)
        if not audio_bytes:
            raise RuntimeError("Empty audio stream returned by TTS service.")
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except Exception:
        raise HTTPException(status_code=502, detail="Voice synthesis failed.")
