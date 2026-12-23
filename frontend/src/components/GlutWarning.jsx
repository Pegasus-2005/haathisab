import React from 'react';
import { AlertTriangle } from 'lucide-react';

export default function GlutWarning({ alerts, t }) {
  if (!alerts || alerts.length === 0) return null;

  const topAlerts = alerts.slice(0, 3);

  return (
    <div className="mt-3 rounded-xl px-3.5 py-3 border bg-amber-50 border-amber-300 text-amber-950 text-xs space-y-1.5">
      <div className="flex items-center space-x-2 font-bold">
        <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
        <span>{t.glutBannerTitle}</span>
      </div>
      <div className="space-y-1 pl-6">
        {topAlerts.map((a, idx) => {
          const surgePct = Math.round((a.glut_ratio - 1) * 100);
          const levelText = t.glutLevels?.[a.glut_level] || a.glut_level;
          return (
            <div key={idx} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
              <span className="font-bold text-stone-900">{a.mandi}</span>
              <span className="px-1.5 py-0.5 rounded bg-amber-200/70 text-amber-900 font-bold text-[10px]">
                {levelText}
              </span>
              <span className="text-amber-900">
                +{surgePct}% {t.glutArrivalsVsUsual}, {t.glutPossibleDip} ~{a.expected_dip_pct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
