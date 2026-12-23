import os
import glob
import re
import csv
import math
import random
import statistics
from datetime import datetime, timedelta

try:
    import pandas as pd
    HAS_PANDAS = True
except ImportError:
    pd = None
    HAS_PANDAS = False

try:
    import numpy as np
    HAS_NUMPY = True
except ImportError:
    np = None
    HAS_NUMPY = False

WB_MANDI_COORDS = {
    "Koley Market (Kolkata)": {"lat": 22.5675, "lon": 88.3700, "commission_pct": 0.05},
    "Baruipur Mandi": {"lat": 22.3597, "lon": 88.4318, "commission_pct": 0.03},
    "Singur Mandi": {"lat": 22.8117, "lon": 88.2323, "commission_pct": 0.025},
    "Dankuni Market": {"lat": 22.6716, "lon": 88.2995, "commission_pct": 0.04},
    "Burdwan Mandi": {"lat": 23.2324, "lon": 87.8615, "commission_pct": 0.03},
}

WB_APMC_COORDS = {
    "alipurduar": (26.4919, 89.5271),
    "asansol": (23.6739, 86.9524),
    "balarampur": (23.0956, 86.2185),
    "balurghat": (25.2330, 88.7810),
    "barasat": (22.7220, 88.4810),
    "baruipur": (22.3597, 88.4318),
    "birbhum": (23.9136, 87.5300),
    "bolpur": (23.6687, 87.6828),
    "burdwan": (23.2324, 87.8615),
    "chakdah": (23.0802, 88.5198),
    "champadanga": (22.8425, 87.9892),
    "coochbehar": (26.3242, 89.4462),
    "darjeeling": (27.0410, 88.2663),
    "dhupguri": (26.5973, 89.0132),
    "diamond harbour": (22.1927, 88.1895),
    "durgapur": (23.5204, 87.3119),
    "egra": (21.9016, 87.5349),
    "falakata": (26.5240, 89.2054),
    "gajol": (25.2179, 88.1886),
    "gangarampur": (25.4017, 88.5282),
    "garbeta": (22.8630, 87.3627),
    "ghatal": (22.6686, 87.7219),
    "habra": (22.8380, 88.6512),
    "jalpaiguri": (26.5435, 88.7196),
    "kalipur": (22.8850, 87.7850),
    "kalna": (23.2188, 88.3688),
    "karsiyang": (26.8821, 88.2789),
    "katwa": (23.6430, 88.1288),
    "khatra": (22.9781, 86.8548),
    "medinipur": (22.4257, 87.3199),
    "memari": (23.1750, 88.1050),
    "nimdhighi": (24.0800, 88.2500),
    "pandua": (23.0772, 88.2820),
    "pundibari": (26.3961, 89.3832),
    "purulia": (23.3322, 86.3616),
    "ramkrishanpur": (22.5830, 88.3270),
    "ranaghat": (23.1779, 88.5675),
    "sainthia": (23.9457, 87.6749),
    "koley": (22.5675, 88.3700),
    "sealdah": (22.5675, 88.3700),
    "sheoraphuly": (22.7731, 88.3210),
    "siliguri": (26.7271, 88.3953),
    "singur": (22.8117, 88.2323),
    "dankuni": (22.6716, 88.2995),
    "bankura": (23.2324, 87.0716),
    "bishnupur": (23.0679, 87.3199),
    "howrah": (22.5958, 88.2636),
    "hooghly": (22.9012, 88.3890),
    "malda": (25.0108, 88.1411),
    "murshidabad": (24.1759, 88.2802),
    "nadia": (23.4710, 88.5565),
    "toofanganj": (26.3228, 89.6694),
    "tufanganj": (26.3228, 89.6694),
    "jangipur": (24.4716, 88.0744),
    "jiaganj": (24.2422, 88.2738),
    "kandi": (23.9510, 88.0342),
    "rampurhat": (24.1731, 87.7819),
    "indus": (23.1445, 87.6203),
    "bara bazar": (22.5818, 88.3536),
    "posta": (22.5818, 88.3536),
    "tamluk": (22.2886, 87.9242),
    "contai": (21.7781, 87.7517),
    "haldia": (22.0667, 88.0698),
    "krishnagar": (23.4013, 88.5021),
    "berhampore": (24.0983, 88.2684),
    "raiganj": (25.6129, 88.1256),
    "islampur": (26.2654, 88.1984),
    "kalimpong": (27.0594, 88.4695),
    "arambagh": (22.8852, 87.7850),
    "tarakeswar": (22.8902, 88.0156),
    "bongaon": (23.0435, 88.8318),
    "basirhat": (22.6574, 88.8672),
    "uluberia": (22.4744, 88.1000),
    "kalyani": (22.9751, 88.4345),
    "suri": (23.9136, 87.5300),
    "english bazar": (25.0108, 88.1411),
    "malbazar": (26.8669, 88.7418),
    "mathabhanga": (26.3375, 89.2116),
    "dinhata": (26.1281, 89.4695),
    "mekhliganj": (26.3458, 88.9061),
    "haldibari": (26.3385, 88.7745),
}


def resolve_market_coords(market_name: str, fallback_ref: dict, idx: int = 0) -> tuple[float, float]:
    """Resolve West Bengal APMC coordinates by keyword, falling back to reference coords."""
    lower = (market_name or "").lower()
    for key, (lat, lon) in WB_APMC_COORDS.items():
        if key in lower:
            return float(lat), float(lon)
    return float(fallback_ref["lat"] + (idx * 0.08)), float(fallback_ref["lon"] - (idx * 0.06))

DEFAULT_CROP_PRICES = {
    "Tomato": {"Koley Market (Kolkata)": 2650, "Baruipur Mandi": 2400, "Singur Mandi": 2350, "Dankuni Market": 2520, "Burdwan Mandi": 2300},
    "Potato": {"Koley Market (Kolkata)": 1850, "Baruipur Mandi": 1750, "Singur Mandi": 1920, "Dankuni Market": 1880, "Burdwan Mandi": 1960},
    "Onion":  {"Koley Market (Kolkata)": 2900, "Baruipur Mandi": 2700, "Singur Mandi": 2650, "Dankuni Market": 2800, "Burdwan Mandi": 2600},
    "Paddy":  {"Koley Market (Kolkata)": 2350, "Baruipur Mandi": 2280, "Singur Mandi": 2310, "Dankuni Market": 2320, "Burdwan Mandi": 2410},
}

FARMER_LOCATIONS = {
    "Singur Farm Cluster (Hooghly)": {"lat": 22.8050, "lon": 88.2250},
    "Baruipur Farm Cluster (South 24 Parganas)": {"lat": 22.3450, "lon": 88.4200},
    "Memari Farm Cluster (Purba Bardhaman)": {"lat": 23.1750, "lon": 88.1050},
    "Tamluk Farm Cluster (Purba Medinipur)": {"lat": 22.2886, "lon": 87.9242},
    "Krishnagar Farm Cluster (Nadia)": {"lat": 23.4013, "lon": 88.5021},
    "Bolpur Farm Cluster (Birbhum)": {"lat": 23.6687, "lon": 87.6828},
    "Siliguri Farm Cluster (Darjeeling)": {"lat": 26.7271, "lon": 88.3953},
}

CROP_PROFILES = {
    "Tomato": {"shelf_life_days": 4, "spoilage_rate_per_day": 0.045, "transit_sensitivity": 0.0012},
    "Potato": {"shelf_life_days": 30, "spoilage_rate_per_day": 0.005, "transit_sensitivity": 0.0002},
    "Onion": {"shelf_life_days": 21, "spoilage_rate_per_day": 0.008, "transit_sensitivity": 0.0003},
    "Paddy": {"shelf_life_days": 90, "spoilage_rate_per_day": 0.001, "transit_sensitivity": 0.0001},
}

INITIAL_BUYER_BIDS = [
    {"id": "B1", "buyer_name": "FreshCart Retail Direct", "rating": 4.8, "pickup": "Farm-Gate Pickup (₹0 Transport)", "price_premium_pct": -0.06, "commission_pct": 0.0},
    {"id": "B2", "buyer_name": "Bengal Agro Exports Ltd", "rating": 4.6, "pickup": "Farm-Gate Pickup (₹0 Transport)", "price_premium_pct": -0.035, "commission_pct": 0.01},
    {"id": "B3", "buyer_name": "Metro Cash & Carry Sourcing", "rating": 4.9, "pickup": "Collection Hub (5 km)", "price_premium_pct": -0.02, "commission_pct": 0.0},
]

def normalize_commodity_name(raw_text: str, filename: str = "") -> str:
    """Normalize Agmarknet commodity headers (e.g. 'Paddy(Common)') and filenames to canonical crop names."""
    match = re.search(r"commodity\s*:\s*([^,\r\n]+)", raw_text or "", re.IGNORECASE)
    token = match.group(1).lower() if match else (filename or "").lower()
    if "tomato" in token:
        return "Tomato"
    if "potato" in token:
        return "Potato"
    if "onion" in token:
        return "Onion"
    if "paddy" in token or "rice" in token:
        return "Paddy"
    fn = (filename or "").lower()
    if "tomato" in fn:
        return "Tomato"
    if "potato" in fn:
        return "Potato"
    if "onion" in fn:
        return "Onion"
    if "paddy" in fn or "rice" in fn:
        return "Paddy"
    return "Potato"


def _try_parse_date(val: str):
    s = (val or "").strip()
    if not s:
        return None
    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%d/%m/%y", "%d-%b-%Y", "%d %b %Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    return None


def parse_single_csv(csv_path: str):
    if not os.path.exists(csv_path):
        return None

    fname = os.path.basename(csv_path)
    with open(csv_path, "r", errors="ignore") as f:
        first_lines = [f.readline() for _ in range(5)]
    text = " ".join(first_lines)
    crop = normalize_commodity_name(text, fname)

    current_market = None
    market_records = {}  # market -> list of (date_or_none, price)
    daily_agg = {}       # date -> [prices_sum, arrivals_sum, count]
    all_prices = []
    all_arrivals = []
    all_dates = []

    if HAS_PANDAS:
        df = None
        modal_col = None
        for skip in [3, 0, 1, 2, 4, 5]:
            try:
                t_df = pd.read_csv(csv_path, skiprows=skip)
                m_col = next((c for c in t_df.columns if "modal" in str(c).lower()), None)
                if m_col:
                    df = t_df
                    modal_col = m_col
                    break
            except Exception:
                pass

        if df is None or modal_col is None:
            return None

        col0 = df.columns[0]
        arrival_col = next((c for c in df.columns if "arrival" in str(c).lower() and "date" not in str(c).lower()), None)

        for _, row in df.iterrows():
            val0 = str(row[col0])
            if "market name" in val0.lower():
                current_market = val0.split(":")[-1].strip()
                if "mandi" not in current_market.lower() and "market" not in current_market.lower() and "apmc" not in current_market.lower():
                    current_market = current_market + " Mandi"
            elif current_market and pd.notnull(row[modal_col]):
                try:
                    p = float(row[modal_col])
                    if p > 0:
                        arr = 100.0
                        if arrival_col and pd.notnull(row[arrival_col]):
                            try:
                                arr = float(row[arrival_col])
                            except ValueError:
                                arr = 100.0
                        all_prices.append(p)
                        all_arrivals.append(arr)
                        parsed_d = _try_parse_date(val0)
                        if parsed_d:
                            all_dates.append(parsed_d)
                            if parsed_d not in daily_agg:
                                daily_agg[parsed_d] = [0.0, 0.0, 0]
                            daily_agg[parsed_d][0] += p
                            daily_agg[parsed_d][1] += arr
                            daily_agg[parsed_d][2] += 1

                        if current_market not in market_records:
                            market_records[current_market] = []
                        market_records[current_market].append((parsed_d, p, arr))
                except ValueError:
                    pass
    else:
        with open(csv_path, "r", errors="ignore", newline="") as f:
            rows = list(csv.reader(f))
        header_idx = None
        modal_idx = None
        arrival_idx = None
        for idx in [3, 0, 1, 2, 4, 5]:
            if idx < len(rows):
                hdr = rows[idx]
                m_idx = next((i for i, c in enumerate(hdr) if "modal" in str(c).lower()), None)
                if m_idx is not None:
                    header_idx = idx
                    modal_idx = m_idx
                    arrival_idx = next(
                        (i for i, c in enumerate(hdr) if "arrival" in str(c).lower() and "date" not in str(c).lower()),
                        None,
                    )
                    break

        if header_idx is None or modal_idx is None:
            return None

        for row in rows[header_idx + 1:]:
            if not row:
                continue
            val0 = str(row[0]).strip()
            if "market name" in val0.lower():
                current_market = val0.split(":")[-1].strip()
                if "mandi" not in current_market.lower() and "market" not in current_market.lower() and "apmc" not in current_market.lower():
                    current_market = current_market + " Mandi"
            elif current_market and modal_idx < len(row) and str(row[modal_idx]).strip():
                try:
                    p = float(str(row[modal_idx]).strip())
                    if p > 0:
                        arr = 100.0
                        if arrival_idx is not None and arrival_idx < len(row) and str(row[arrival_idx]).strip():
                            try:
                                arr = float(str(row[arrival_idx]).strip())
                            except ValueError:
                                arr = 100.0
                        all_prices.append(p)
                        all_arrivals.append(arr)
                        parsed_d = _try_parse_date(val0)
                        if parsed_d:
                            all_dates.append(parsed_d)
                            if parsed_d not in daily_agg:
                                daily_agg[parsed_d] = [0.0, 0.0, 0]
                            daily_agg[parsed_d][0] += p
                            daily_agg[parsed_d][1] += arr
                            daily_agg[parsed_d][2] += 1

                        if current_market not in market_records:
                            market_records[current_market] = []
                        market_records[current_market].append((parsed_d, p, arr))
                except ValueError:
                    pass

    if len(all_prices) < 5:
        return None

    # Build chronological daily West Bengal series for time-series ML training
    if len(daily_agg) >= 10:
        sorted_days = sorted(daily_agg.keys())
        chrono_prices = [round(daily_agg[d][0] / daily_agg[d][2], 2) for d in sorted_days]
        chrono_arrivals = [round(daily_agg[d][1], 2) for d in sorted_days]
    else:
        chrono_prices = all_prices[-60:] if len(all_prices) >= 60 else all_prices
        chrono_arrivals = all_arrivals[-60:] if len(all_arrivals) >= 60 else all_arrivals

    # Keep ALL real markets with chronological sorting, volatility, and momentum
    real_markets = {}
    for m, recs in market_records.items():
        if not recs:
            continue
        recs_sorted = sorted(recs, key=lambda x: (x[0] is None, x[0] or datetime.min.date()))
        p_list = [r[1] for r in recs_sorted]
        a_list = [r[2] for r in recs_sorted]
        latest_arrival_t = float(a_list[-1])
        avg_arrival_t = (sum(a_list[:-1]) / len(a_list[:-1])) if len(a_list) >= 2 else latest_arrival_t
        glut_ratio = round(latest_arrival_t / max(avg_arrival_t, 0.01), 2) if len(a_list) >= 3 else 1.0
        if len(p_list) > 1:
            mean_val = sum(p_list) / len(p_list)
            std_val = statistics.stdev(p_list)
        else:
            mean_val = float(p_list[0])
            std_val = 0.0
        vol = round(min(0.18, max(0.03, std_val / mean_val)), 3) if mean_val > 0 and std_val > 0 else 0.06

        # Real historical momentum (% change from earlier window to latest 5 observations)
        if len(p_list) >= 6:
            early_avg = sum(p_list[:-5]) / len(p_list[:-5])
            recent_avg = sum(p_list[-5:]) / 5.0
            mom = (recent_avg - early_avg) / max(early_avg, 1.0)
            mom = round(max(-0.06, min(0.06, mom)), 4)
        else:
            mom = 0.0

        real_markets[m] = {
            "latest_price": float(p_list[-1]),
            "volatility": vol,
            "momentum_pct": mom,
            "records": len(p_list),
            "latest_arrival_t": round(latest_arrival_t, 2),
            "avg_arrival_t": round(avg_arrival_t, 2),
            "glut_ratio": glut_ratio,
        }

    # Data hygiene: exclude sparse (<3 rows) & extreme outlier markets (>1.45x or <0.50x state median)
    if len(real_markets) >= 5:
        multi_rec = {m: d for m, d in real_markets.items() if d["records"] >= 3}
        if len(multi_rec) >= 5:
            real_markets = multi_rec
        med_price = statistics.median(d["latest_price"] for d in real_markets.values())
        filtered = {
            m: d for m, d in real_markets.items()
            if (0.50 * med_price) <= d["latest_price"] <= (1.45 * med_price)
        }
        if len(filtered) >= 5:
            real_markets = filtered

    backend_dir = os.path.dirname(os.path.abspath(__file__))
    project_root = os.path.dirname(backend_dir)
    rel_path = os.path.relpath(os.path.realpath(csv_path), project_root)
    date_min = min(all_dates).isoformat() if all_dates else None
    date_max = max(all_dates).isoformat() if all_dates else None
    date_range = f"{date_min} to {date_max}" if date_min and date_max else None

    return {
        "source": f"Agmarknet Real Dataset ({fname} • {len(all_prices)} records)",
        "csv_file": fname,
        "csv_path": rel_path,
        "is_real_csv": True,
        "data_status": "Real CSV",
        "detected_crop": crop,
        "total_records": len(all_prices),
        "date_min": date_min,
        "date_max": date_max,
        "date_range": date_range,
        "price_series": chrono_prices,
        "arrival_series": chrono_arrivals,
        "real_markets": real_markets
    }

def get_calibrated_fallback(crop: str):
    base = 2800.0 if crop == "Onion" else 2300.0
    prices, arrivals = [], []
    if HAS_NUMPY:
        rng = np.random.default_rng(42 if crop == "Onion" else 99)
        for t in range(60):
            seasonal = 50 * np.sin(2 * np.pi * t / 14.0)
            trend = t * 1.5
            noise = rng.normal(0, 20)
            prices.append(round(base + seasonal + trend + noise, 1))
            arrivals.append(round(140 - 0.3 * seasonal + rng.normal(0, 12), 1))
    else:
        rng = random.Random(42 if crop == "Onion" else 99)
        for t in range(60):
            seasonal = 50 * math.sin(2 * math.pi * t / 14.0)
            trend = t * 1.5
            noise = rng.gauss(0, 20)
            prices.append(round(base + seasonal + trend + noise, 1))
            arrivals.append(round(140 - 0.3 * seasonal + rng.gauss(0, 12), 1))
    return {
        "source": f"Calibrated West Bengal Historical Series (60-Day Window • {crop})",
        "csv_file": None,
        "csv_path": None,
        "is_real_csv": False,
        "data_status": "Fallback",
        "detected_crop": crop,
        "total_records": len(prices),
        "date_min": None,
        "date_max": None,
        "date_range": "Synthetic 60-Day Baseline",
        "price_series": prices,
        "arrival_series": arrivals,
        "real_markets": {}
    }

def parse_all_agmarknet_csvs():
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    project_root = os.path.dirname(backend_dir)
    search_patterns = [
        os.path.join(project_root, "*.csv"),
        os.path.join(project_root, "data", "*.csv"),
        os.path.join(backend_dir, "*.csv"),
        os.path.join(backend_dir, "data", "*.csv"),
        "../*.csv",
        "*.csv",
        "data/*.csv",
    ]
    candidates = []
    for pat in search_patterns:
        candidates.extend(sorted(glob.glob(pat)))

    seen = set()
    parsed_by_crop = {}
    for f in candidates:
        real_p = os.path.realpath(f)
        if real_p not in seen and ".venv" not in real_p and "node_modules" not in real_p and os.path.isfile(real_p):
            seen.add(real_p)
            parsed = parse_single_csv(f)
            if parsed and parsed.get("detected_crop"):
                parsed_by_crop[parsed["detected_crop"]] = parsed

    return parsed_by_crop

def parse_agmarknet_csv(crop: str = "Potato"):
    all_data = parse_all_agmarknet_csvs()
    return all_data.get(crop) or get_calibrated_fallback(crop)

def load_market_history(crop: str):
    parsed = parse_agmarknet_csv(crop)
    return {
        "source": parsed["source"],
        "is_real_csv": parsed["is_real_csv"],
        "data_status": parsed["data_status"],
        "detected_crop": parsed["detected_crop"],
        "total_records": parsed["total_records"],
        "records_trained": len(parsed["price_series"]),
        "csv_file": parsed.get("csv_file"),
        "csv_path": parsed.get("csv_path"),
        "date_min": parsed.get("date_min"),
        "date_max": parsed.get("date_max"),
        "date_range": parsed.get("date_range"),
    }
