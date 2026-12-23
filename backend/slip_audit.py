from typing import Optional

REF_HAMALI_PER_QTL = 15.0


def audit_slip(p: dict, reference_commission_pct: float, market_price: Optional[float] = None) -> dict:
    """Audit a mandi weighbridge/payment slip against expected deductions and market rates."""
    gross = max(0.0, float(p.get("gross_weight_kg") or 0.0))
    tare = max(0.0, float(p.get("tare_weight_kg") or 0.0))
    dharta = max(0.0, float(p.get("dharta_kg") or 0.0))
    rate = max(0.0, float(p.get("rate_per_qtl") or 0.0))
    commission = max(0.0, float(p.get("commission_charged") or 0.0))
    hamali = max(0.0, float(p.get("hamali_charged") or 0.0))
    other = max(0.0, float(p.get("other_deductions") or 0.0))
    amount_paid = max(0.0, float(p.get("amount_paid") or 0.0))

    net_kg = max(0.0, gross - tare)
    qtl = net_kg / 100.0
    gross_value = qtl * rate
    slip_due = (max(0.0, net_kg - dharta) / 100.0) * rate - commission - hamali - other

    findings = []

    if dharta > 0:
        findings.append({
            "code": "DHARTA",
            "severity": "HIGH",
            "amount": round((dharta / 100.0) * rate, 0),
        })

    excess_comm = commission - (gross_value * float(reference_commission_pct))
    if excess_comm > 1.0:
        findings.append({
            "code": "EXCESS_COMMISSION",
            "severity": "HIGH",
            "amount": round(excess_comm, 0),
        })

    excess_hamali = hamali - (qtl * REF_HAMALI_PER_QTL * 1.5)
    if excess_hamali > 1.0:
        findings.append({
            "code": "EXCESS_HAMALI",
            "severity": "MEDIUM",
            "amount": round(excess_hamali, 0),
        })

    if other > 0:
        findings.append({
            "code": "UNEXPLAINED_DEDUCTION",
            "severity": "MEDIUM",
            "amount": round(other, 0),
        })

    short_pay = slip_due - amount_paid
    if short_pay > 1.0:
        findings.append({
            "code": "SHORT_PAYMENT",
            "severity": "HIGH",
            "amount": round(short_pay, 0),
        })

    if market_price and float(market_price) > 0 and rate < (0.92 * float(market_price)):
        rate_gap = (float(market_price) * 0.92 - rate) * qtl
        findings.append({
            "code": "RATE_BELOW_MARKET",
            "severity": "MEDIUM",
            "amount": round(rate_gap, 0),
        })

    total_leakage = round(sum(float(f["amount"]) for f in findings), 0)
    leakage_pct = round(total_leakage / max(gross_value, 1.0), 4)
    fair_payout = round(gross_value * (1.0 - float(reference_commission_pct)) - (qtl * REF_HAMALI_PER_QTL), 0)

    if leakage_pct < 0.005:
        verdict = "CLEAN"
    elif leakage_pct < 0.03:
        verdict = "CHECK"
    else:
        verdict = "DISPUTE"

    return {
        "gross_weight_kg": round(gross, 1),
        "tare_weight_kg": round(tare, 1),
        "net_kg": round(net_kg, 1),
        "qtl": round(qtl, 2),
        "dharta_kg": round(dharta, 1),
        "rate_per_qtl": round(rate, 0),
        "gross_value": round(gross_value, 0),
        "slip_due": round(slip_due, 0),
        "amount_paid": round(amount_paid, 0),
        "fair_payout": fair_payout,
        "total_leakage": total_leakage,
        "leakage_pct": leakage_pct,
        "verdict": verdict,
        "findings": findings,
    }
