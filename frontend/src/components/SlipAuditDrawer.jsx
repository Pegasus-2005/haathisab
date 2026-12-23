import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';

export default function SlipAuditDrawer({
  open,
  onClose,
  apiBase,
  authToken,
  defaultMandi,
  defaultRate,
  crop,
  formatRupee,
  t,
}) {
  const [mandiName, setMandiName] = useState(defaultMandi || '');
  const [grossKg, setGrossKg] = useState('2550');
  const [tareKg, setTareKg] = useState('50');
  const [dhartaKg, setDhartaKg] = useState('0');
  const [ratePerQtl, setRatePerQtl] = useState(defaultRate ? String(Math.round(defaultRate)) : '2000');
  const [commission, setCommission] = useState('0');
  const [hamali, setHamali] = useState('375');
  const [otherDed, setOtherDed] = useState('0');
  const [amountPaid, setAmountPaid] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [auditResult, setAuditResult] = useState(null);
  const [trustList, setTrustList] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (defaultMandi) setMandiName(defaultMandi);
  }, [defaultMandi]);

  useEffect(() => {
    if (defaultRate) setRatePerQtl(String(Math.round(defaultRate)));
  }, [defaultRate]);

  const fetchTrust = async () => {
    try {
      const res = await fetch(`${apiBase}/api/mandi-trust`);
      if (res.ok) {
        const data = await res.json();
        setTrustList(data.mandis || []);
      }
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    if (open) {
      fetchTrust();
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${apiBase}/api/slip-audit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          mandi_name: mandiName.trim() || 'Singur Mandi',
          crop,
          gross_weight_kg: Number(grossKg) || 0,
          tare_weight_kg: Number(tareKg) || 0,
          dharta_kg: Number(dhartaKg) || 0,
          rate_per_qtl: Number(ratePerQtl) || 0,
          commission_charged: Number(commission) || 0,
          hamali_charged: Number(hamali) || 0,
          other_deductions: Number(otherDed) || 0,
          amount_paid: Number(amountPaid) || 0,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setAuditResult(data.audit);
      fetchTrust();
    } catch {
      setError(t.slipAuditError);
    } finally {
      setSubmitting(false);
    }
  };

  const verdictStyle = (verdict) => {
    if (verdict === 'CLEAN') return 'bg-emerald-100 text-[#14532d] border-emerald-300';
    if (verdict === 'CHECK') return 'bg-amber-100 text-amber-900 border-amber-300';
    return 'bg-rose-100 text-rose-900 border-rose-300';
  };

  const trustColor = (label) => {
    if (label === 'TRUSTED') return 'bg-emerald-100 text-[#14532d] border-emerald-300';
    if (label === 'CAUTION') return 'bg-amber-100 text-amber-900 border-amber-300';
    return 'bg-rose-100 text-rose-900 border-rose-300';
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col border-l border-stone-200 overflow-y-auto">
        <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50 sticky top-0 z-10">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-[#14532d] text-white rounded-lg">
              <ShieldCheck className="w-4 h-4 text-emerald-300" />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900">{t.slipAuditTitle}</h3>
              <p className="text-xs text-stone-500">{t.slipAuditSub}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-stone-900 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 flex-1">
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-stone-700 mb-1">{t.slipMandiLabel}</label>
              <input
                type="text"
                required
                value={mandiName}
                onChange={(e) => setMandiName(e.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 font-semibold text-stone-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-stone-700 mb-1">{t.slipGrossKgLabel}</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={grossKg}
                  onChange={(e) => setGrossKg(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 font-mono font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">{t.slipTareKgLabel}</label>
                <input
                  type="number"
                  min="0"
                  value={tareKg}
                  onChange={(e) => setTareKg(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 font-mono font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">{t.slipDhartaKgLabel}</label>
                <input
                  type="number"
                  min="0"
                  value={dhartaKg}
                  onChange={(e) => setDhartaKg(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 font-mono font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">{t.slipRateLabel}</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={ratePerQtl}
                  onChange={(e) => setRatePerQtl(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 font-mono font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">{t.slipCommissionLabel}</label>
                <input
                  type="number"
                  min="0"
                  value={commission}
                  onChange={(e) => setCommission(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 font-mono font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">{t.slipHamaliLabel}</label>
                <input
                  type="number"
                  min="0"
                  value={hamali}
                  onChange={(e) => setHamali(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 font-mono font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">{t.slipOtherLabel}</label>
                <input
                  type="number"
                  min="0"
                  value={otherDed}
                  onChange={(e) => setOtherDed(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 font-mono font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">{t.slipPaidLabel}</label>
                <input
                  type="number"
                  required
                  min="0"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  placeholder="₹"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 font-mono font-bold text-stone-900"
                />
              </div>
            </div>

            {error && <p className="text-rose-600 font-semibold">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#14532d] hover:bg-[#166534] text-white font-bold py-2.5 rounded-xl transition flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t.slipAuditSubmitBtn}</span>
            </button>
          </form>

          {auditResult && (
            <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-stone-800">{t.slipResultHeading}</span>
                <span className={`px-2.5 py-0.5 rounded-full font-extrabold text-[11px] border ${verdictStyle(auditResult.verdict)}`}>
                  {t.slipVerdicts?.[auditResult.verdict] || auditResult.verdict}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-white p-3 rounded-xl border border-stone-200">
                <div>
                  <span className="text-[10px] text-stone-500 block">{t.slipFairPayout}</span>
                  <span className="font-mono font-black text-[#14532d] text-sm">{formatRupee(auditResult.fair_payout)}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-stone-500 block">{t.slipAmountPaid}</span>
                  <span className="font-mono font-black text-stone-900 text-sm">{formatRupee(auditResult.amount_paid)}</span>
                </div>
              </div>

              {auditResult.findings?.length > 0 ? (
                <div className="space-y-1.5">
                  {auditResult.findings.map((f, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border ${
                        f.severity === 'HIGH'
                          ? 'bg-rose-50 border-rose-200 text-rose-900'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <span className="font-semibold flex items-center space-x-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>{t.slipFindings?.[f.code] || f.code}</span>
                      </span>
                      <span className="font-mono font-bold">-{formatRupee(f.amount)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-1 font-bold text-rose-800">
                    <span>{t.slipTotalLeakage}</span>
                    <span className="font-mono">
                      -{formatRupee(auditResult.total_leakage)} ({(auditResult.leakage_pct * 100).toFixed(1)}%)
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center space-x-2 text-emerald-800 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t.slipCleanNote}</span>
                </div>
              )}
            </div>
          )}

          {/* Community Mandi Trust */}
          <div className="pt-2 border-t border-stone-200 space-y-2.5 text-xs">
            <div>
              <h4 className="font-bold text-stone-900">{t.communityTrustTitle}</h4>
              <p className="text-[11px] text-stone-500">{t.communityTrustSub}</p>
            </div>
            {trustList.length === 0 ? (
              <p className="text-stone-400 italic">{t.noTrustAuditsYet}</p>
            ) : (
              <div className="space-y-1.5">
                {trustList.map((m, idx) => (
                  <div key={idx} className="bg-stone-50 rounded-xl px-3 py-2 border border-stone-200 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-stone-900">{m.mandi_name}</div>
                      <div className="text-[10px] text-stone-500">
                        {m.audits} {t.trustAuditsCount}
                        {m.low_sample ? ` • ${t.trustLowSample}` : ''}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${trustColor(m.label)}`}>
                      {t.trustLabels?.[m.label] || m.label} ({Math.round(m.score)})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
