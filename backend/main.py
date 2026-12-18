import os
import sys
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Ensure current directory is on sys.path for direct imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from data_loader import CROP_PROFILES, FARMER_LOCATIONS, INITIAL_BUYER_BIDS, load_market_history
from engines import run_full_analysis

app = FastAPI(title="KisanSathi AI Backend API")

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory bids storage
ACTIVE_BIDS = [dict(b) for b in INITIAL_BUYER_BIDS]


class AnalyzeRequest(BaseModel):
    crop: str
    quantity: float
    location: str
    storage: str
    urgency: str
    quality: str = "FAQ"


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


class DeleteBidRequest(BaseModel):
    crop: str
    quantity: float
    location: str
    storage: str
    urgency: str
    quality: str = "FAQ"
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


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/seed-info")
def seed_info():
    return {
        "crops": list(CROP_PROFILES.keys()),
        "locations": list(FARMER_LOCATIONS.keys()),
        "buyer_bids": ACTIVE_BIDS,
        "dataset_info": load_market_history("Potato"),
        "all_datasets": {c: load_market_history(c) for c in CROP_PROFILES.keys()},
    }


@app.post("/api/analyze")
def analyze(payload: AnalyzeRequest):
    return run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=ACTIVE_BIDS,
        quality=payload.quality,
    )


@app.post("/api/auction/bid")
def place_bid(payload: BidRequest):
    new_bid = {
        "id": f"B{len(ACTIVE_BIDS) + 1}",
        "buyer_name": payload.buyer_name,
        "rating": 4.7,
        "pickup": payload.pickup or "Farm-Gate Pickup (₹0 Transport)",
        "custom_price": payload.custom_price,
        "commission_pct": 0.0,
    }
    ACTIVE_BIDS.append(new_bid)
    return run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=ACTIVE_BIDS,
        quality=payload.quality,
    )


@app.post("/api/auction/negotiate")
def negotiate_bid(payload: NegotiateBidRequest):
    target_bid = next((b for b in ACTIVE_BIDS if b.get("id") == payload.bid_id), None)
    if not target_bid:
        raise HTTPException(status_code=404, detail=f"Buyer bid '{payload.bid_id}' not found")

    baseline = run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=ACTIVE_BIDS,
        quality=payload.quality,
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
        target_bid["custom_price"] = final_price
        target_bid["negotiation_status"] = "ACCEPTED"
        msg = f"{target_bid['buyer_name']} accepted your counter-offer of ₹{int(final_price):,}/qtl!"
    elif pct_inc <= 0.06:
        status = "COUNTERED"
        final_price = round((current_price + proposed) / 2.0, 0)
        target_bid["custom_price"] = final_price
        target_bid["negotiation_status"] = "COUNTERED"
        msg = f"{target_bid['buyer_name']} met you halfway with a final offer of ₹{int(final_price):,}/qtl."
    else:
        status = "DECLINED"
        final_price = round(current_price, 0)
        msg = f"{target_bid['buyer_name']} declined ₹{int(proposed):,}/qtl (exceeds +6% institutional cap); original ₹{int(final_price):,}/qtl stands."

    updated = run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=ACTIVE_BIDS,
        quality=payload.quality,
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
    global ACTIVE_BIDS
    if len(ACTIVE_BIDS) > len(INITIAL_BUYER_BIDS):
        ACTIVE_BIDS.pop()
    elif len(ACTIVE_BIDS) > 0:
        ACTIVE_BIDS.pop()
    return run_full_analysis(
        crop=payload.crop,
        quantity=payload.quantity,
        location=payload.location,
        storage=payload.storage,
        urgency=payload.urgency,
        buyer_bids=ACTIVE_BIDS,
        quality=payload.quality,
    )


@app.delete("/api/auction/bid/latest")
def delete_latest_bid():
    global ACTIVE_BIDS
    if len(ACTIVE_BIDS) > len(INITIAL_BUYER_BIDS):
        removed = ACTIVE_BIDS.pop()
        return {"status": "ok", "deleted": removed, "remaining": len(ACTIVE_BIDS)}
    elif len(ACTIVE_BIDS) > 0:
        removed = ACTIVE_BIDS.pop()
        return {"status": "ok", "deleted": removed, "remaining": len(ACTIVE_BIDS)}
    return {"status": "empty", "message": "No bids to delete"}


@app.post("/api/auction/reset")
def reset_bids(payload: Optional[DeleteBidRequest] = None):
    global ACTIVE_BIDS
    ACTIVE_BIDS = [dict(b) for b in INITIAL_BUYER_BIDS]
    if payload:
        return run_full_analysis(
            crop=payload.crop,
            quantity=payload.quantity,
            location=payload.location,
            storage=payload.storage,
            urgency=payload.urgency,
            buyer_bids=ACTIVE_BIDS,
            quality=payload.quality,
        )
    return {"status": "ok", "message": "Reset to default bids", "total_bids": len(ACTIVE_BIDS)}
