import json
import time
import urllib.request

_WEATHER_CACHE = {}
_CACHE_TTL_SEC = 1800  # 30 minutes


def get_cluster_weather(lat: float, lon: float) -> dict:
    """Fetch 3-day rain probability & max temperature from Open-Meteo (free, no API key)."""
    key = f"{round(lat, 2)},{round(lon, 2)}"
    now = time.time()
    cached = _WEATHER_CACHE.get(key)
    if cached and (now - cached["ts"]) < _CACHE_TTL_SEC:
        return cached["data"]

    default_resp = {
        "available": False,
        "max_rain_prob_3d": 0,
        "max_temp_3d": 30.0,
        "rain_risk": False,
        "heat_risk": False,
        "spoilage_multiplier": 1.0,
        "summary_en": "Weather feed offline — using baseline spoilage rates.",
        "summary_hi": "मौसम जानकारी उपलब्ध नहीं — मानक दर लागू।",
        "summary_bn": "আবহাওয়ার তথ্য এখন পাওয়া যাচ্ছে না — সাধারণ হিসাব ধরা হয়েছে।",
    }

    url = (
        f"https://api.open-meteo.com/v1/forecast?"
        f"latitude={lat}&longitude={lon}"
        f"&daily=precipitation_probability_max,temperature_2m_max"
        f"&forecast_days=3&timezone=Asia%2FKolkata"
    )
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "KisanSathiAI/1.0"})
        with urllib.request.urlopen(req, timeout=2.5) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        daily = payload.get("daily", {})
        probs = [p for p in daily.get("precipitation_probability_max", []) if p is not None]
        temps = [t for t in daily.get("temperature_2m_max", []) if t is not None]
        max_rain = int(max(probs)) if probs else 0
        max_temp = round(float(max(temps)), 1) if temps else 30.0
        rain_risk = max_rain >= 60
        heat_risk = max_temp >= 36.0
        spoil_mult = 1.25 if rain_risk else (1.15 if heat_risk else 1.0)

        if rain_risk:
            sum_en = f"Rain alert ({max_rain}% chance in next 3 days, {max_temp}°C max) — holding in open shed increases spoilage."
            sum_hi = f"बारिश की संभावना ({max_rain}%, अधिकतम {max_temp}°C) — खुले में फसल रखने से नुकसान बढ़ सकता है।"
            sum_bn = f"বৃষ্টির পূর্বাভাস ({max_rain}% সম্ভাবনা, সর্বোচ্চ {max_temp}°C) — খোলা জায়গায় রাখলে পচন বাড়তে পারে।"
        elif heat_risk:
            sum_en = f"High heat alert ({max_temp}°C max in next 3 days) — faster perishability in open storage."
            sum_hi = f"तेज़ गर्मी ({max_temp}°C) — खुले भंडारण में फसल जल्दी खराब हो सकती है।"
            sum_bn = f"তীব্র গরম ({max_temp}°C) — খোলা জায়গায় রাখলে ফসল তাড়াতাড়ি নষ্ট হতে পারে।"
        else:
            sum_en = f"Clear 3-day outlook ({max_rain}% rain chance, {max_temp}°C max) — normal transit & storage conditions."
            sum_hi = f"अगले 3 दिन मौसम सामान्य ({max_rain}% बारिश, {max_temp}°C) — भंडारण और परिवहन सुरक्षित।"
            sum_bn = f"আগামী ৩ দিন আবহাওয়া ভালো ({max_rain}% বৃষ্টি, {max_temp}°C) — যাতায়াত ও রাখার পরিস্থিতি স্বাভাবিক।"

        data = {
            "available": True,
            "max_rain_prob_3d": max_rain,
            "max_temp_3d": max_temp,
            "rain_risk": rain_risk,
            "heat_risk": heat_risk,
            "spoilage_multiplier": spoil_mult,
            "summary_en": sum_en,
            "summary_hi": sum_hi,
            "summary_bn": sum_bn,
        }
        _WEATHER_CACHE[key] = {"ts": now, "data": data}
        return data
    except Exception:
        return default_resp
