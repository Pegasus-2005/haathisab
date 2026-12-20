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
from data_loader import CROP_PROFILES, FARMER_LOCATIONS, load_market_history
from engines import run_full_analysis

try:
    import edge_tts
    HAS_EDGE_TTS = True
except ImportError:
    edge_tts = None
    HAS_EDGE_TTS = False

database.init_db()

app = FastAPI(title="KisanSathi AI Backend API")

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


class DeleteBidRequest(BaseModel):
    crop: str
    quantity: float
    location: str
    storage: str
    urgency: str
    quality: str = "FAQ"
    shared_transport: bool = False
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
    return {"status": "ok", "tts_available": HAS_EDGE_TTS}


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
        "dataset_info": load_market_history("Potato"),
        "all_datasets": {c: load_market_history(c) for c in CROP_PROFILES.keys()},
    }


@app.post("/api/analyze")
def analyze(payload: AnalyzeRequest):
    bids = database.get_all_bids()
    return run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=bids,
        quality=payload.quality,
        shared_transport=payload.shared_transport,
    )


@app.post("/api/auction/bid")
def place_bid(payload: BidRequest):
    database.add_bid(
        buyer_name=payload.buyer_name,
        custom_price=payload.custom_price,
        pickup=payload.pickup or "Farm-Gate Pickup (₹0 Transport)",
    )
    bids = database.get_all_bids()
    return run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=bids,
        quality=payload.quality,
        shared_transport=payload.shared_transport,
    )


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
        msg = f"{target_bid['buyer_name']} declined ₹{int(proposed):,}/qtl (exceeds +6% institutional cap); original ₹{int(final_price):,}/qtl stands."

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
    return updated


@app.post("/api/auction/bid/delete-latest")
def delete_latest_bid_with_analysis(payload: DeleteBidRequest):
    database.delete_latest_bid()
    bids = database.get_all_bids()
    return run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=bids,
        quality=payload.quality,
        shared_transport=payload.shared_transport,
    )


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
        return run_full_analysis(
            crop=payload.crop,
            quantity=payload.quantity,
            location=payload.location,
            storage=payload.storage,
            urgency=payload.urgency,
            buyer_bids=bids,
            quality=payload.quality,
        )
    return {"status": "ok", "message": "Reset to default bids", "total_bids": len(bids)}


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
        raise HTTPException(status_code=503, detail="Neural TTS package (edge-tts) is not installed.")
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
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"TTS synthesis failed: {exc}")
