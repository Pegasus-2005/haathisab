import React from 'react';
import { Split, ArrowRight, Info } from 'lucide-react';

export default function SplitPlanCard({ splitPlan, formatRupee, t }) {
  if (!splitPlan) return null;

  const {
    mode,
    reason,
    cash_needed,
    today,
    hold,
    total_expected,
    extra_vs_all_today,
    cash_shortfall,
    hold_cost_per_qtl,
  } = splitPlan;

  return (
    <section className="bg-white rounded-2xl p-4 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100">
        <div className="flex items-center space-x-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-[#14532d] flex items-center justify-center flex-shrink-0">
            <Split className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-stone-900">{t.splitPlanTitle}</h3>
            <p className="text-xs text-stone-500">{t.splitPlanSub}</p>
          </div>
        </div>
        {cash_needed > 0 && (
          <span className="text-xs font-mono font-bold bg-stone-100 text-stone-700 px-2.5 py-1 rounded-lg border border-stone-200 self-start sm:self-auto">
            {t.cashNeededChip}: {formatRupee(cash_needed)}
          </span>
        )}
      </div>

      {mode === 'NO_CASH_CONSTRAINT' && (
        <div className="bg-stone-50 rounded-xl p-3.5 border border-stone-200 text-xs text-stone-600 flex items-start space-x-2">
          <Info className="w-4 h-4 text-[#14532d] flex-shrink-0 mt-0.5" />
          <span>{t.splitNoConstraintHint}</span>
        </div>
      )}

      {mode === 'SELL_ALL_TODAY' && (
        <div className="bg-amber-50/70 rounded-xl p-3.5 border border-amber-200 text-xs text-amber-950 space-y-1.5">
          <div className="font-bold">
            {t.splitModeLabels?.SELL_ALL_TODAY || 'Sell Entire Lot Today'}
          </div>
          <p className="text-amber-900">
            {t.splitReasons?.[reason] || reason}
          </p>
          {cash_shortfall > 0 && (
            <p className="font-mono font-semibold text-rose-700">
              {t.splitShortfallNote}: {formatRupee(cash_shortfall)}
            </p>
          )}
        </div>
      )}

      {mode === 'SPLIT' && today && hold && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                {t.splitSellTodayLabel}
              </div>
              <div className="text-sm font-black text-stone-900 flex items-center flex-wrap gap-1.5">
                <span className="font-mono">{today.qty} {t.qtlUnit}</span>
                <ArrowRight className="w-3.5 h-3.5 text-emerald-700" />
                <span className="text-[#14532d] font-mono">{formatRupee(today.net_cash)}</span>
              </div>
              <div className="text-xs text-stone-600 font-medium">{today.option_name}</div>
            </div>

            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-stone-600">
                {t.splitHoldLabel}
              </div>
              <div className="text-sm font-black text-stone-900 flex items-center flex-wrap gap-1.5">
                <span className="font-mono">{hold.qty} {t.qtlUnit}</span>
                <ArrowRight className="w-3.5 h-3.5 text-stone-500" />
                <span className="text-[#14532d] font-mono">{formatRupee(hold.expected_net)}</span>
              </div>
              <div className="text-xs text-stone-600 font-medium">{hold.option_name}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-50 rounded-xl px-3.5 py-2.5 border border-stone-200 text-xs">
            <div>
              <span className="text-stone-500">{t.splitTotalExpected}: </span>
              <span className="font-mono font-black text-stone-900">{formatRupee(total_expected)}</span>
            </div>
            <div className="font-mono font-bold text-[#14532d]">
              +{formatRupee(extra_vs_all_today)} {t.splitExtraVsAllToday}
            </div>
            <div className="text-stone-500 font-mono">
              {t.splitHoldCostLabel}: {formatRupee(hold_cost_per_qtl)}/{t.qtlUnit}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
