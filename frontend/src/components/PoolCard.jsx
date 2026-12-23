import React, { useState } from 'react';
import { Truck, Users, Loader2, CheckCircle2 } from 'lucide-react';

export default function PoolCard({
  apiBase,
  authToken,
  winner,
  location,
  crop,
  quantity,
  farmerName,
  sharedTransport,
  onApplySharedRate,
  formatRupee,
  t,
}) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [dispatchDate, setDispatchDate] = useState(todayStr);
  const [loading, setLoading] = useState(false);
  const [poolData, setPoolData] = useState(null);
  const [error, setError] = useState(null);

  if (!winner || !String(winner.type || '').startsWith('MANDI')) return null;

  const mandiBase = (winner.option_name || '')
    .replace(' (Sell Today)', '')
    .replace(' (Wait 3 Days)', '')
    .trim();

  const handleFindPool = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/api/pool/intent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          cluster: location,
          mandi_name: mandiBase,
          crop,
          quantity: Number(quantity) || 25,
          road_km: Number(winner.distance_km) || 20,
          dispatch_date: dispatchDate,
          contact_name: farmerName || undefined,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setPoolData(data);
    } catch {
      setError(t.poolError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4 bg-stone-50 rounded-2xl p-4 border border-stone-200/90 space-y-3 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start space-x-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-[#14532d] flex items-center justify-center flex-shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-bold text-stone-900 text-sm">{t.poolCardTitle}</h4>
            <p className="text-[11px] text-stone-500">{t.poolCardSub}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={dispatchDate}
            onChange={(e) => setDispatchDate(e.target.value)}
            className="bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs font-mono font-semibold text-stone-800"
          />
          <button
            type="button"
            disabled={loading}
            onClick={handleFindPool}
            className="bg-[#14532d] hover:bg-[#166534] text-white font-bold px-3.5 py-2 rounded-xl transition flex items-center space-x-1.5 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Truck className="w-3.5 h-3.5" />}
            <span>
              {t.poolFindBtn} {mandiBase}
            </span>
          </button>
        </div>
      </div>

      {error && <p className="text-rose-600 font-semibold">{error}</p>}

      {poolData && (
        <div className="bg-white rounded-xl p-3.5 border border-stone-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-stone-800">
              {t.poolMembersTitle} ({poolData.total_qty} / {poolData.truck_capacity_qtl} {t.qtlUnit})
            </div>
            {poolData.over_capacity && (
              <span className="text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                {t.poolOverCapacity}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(poolData.members || []).map((m, idx) => (
              <span
                key={idx}
                className="inline-flex items-center space-x-1.5 bg-stone-50 border border-stone-200 px-2.5 py-1 rounded-lg text-[11px]"
              >
                <span className="font-bold text-stone-800">{m.contact_name}</span>
                <span className="font-mono text-stone-600">{m.quantity} {t.qtlUnit}</span>
                {m.is_demo && (
                  <span className="text-[9px] bg-stone-200 text-stone-700 font-bold px-1.5 py-0.2 rounded">
                    {t.poolDemoTag}
                  </span>
                )}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-stone-100">
            <div>
              <span className="text-[10px] text-stone-500 block">{t.poolSoloFreight}</span>
              <span className="font-mono font-bold text-stone-700">{formatRupee(poolData.solo_freight)}</span>
            </div>
            <div>
              <span className="text-[10px] text-stone-500 block">{t.poolMyShare}</span>
              <span className="font-mono font-bold text-[#14532d]">{formatRupee(poolData.my_share)}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-stone-500 block">{t.poolSaving}</span>
              <span className="font-mono font-black text-emerald-700">+{formatRupee(poolData.saving)}</span>
            </div>
          </div>

          {!sharedTransport ? (
            <button
              type="button"
              onClick={onApplySharedRate}
              className="w-full bg-emerald-50 hover:bg-emerald-100 text-[#14532d] border border-emerald-300 font-bold py-2 rounded-xl transition"
            >
              {t.poolApplyRateBtn}
            </button>
          ) : (
            <div className="flex items-center justify-center space-x-1.5 text-emerald-800 font-bold py-1">
              <CheckCircle2 className="w-4 h-4" />
              <span>{t.poolRateApplied}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
