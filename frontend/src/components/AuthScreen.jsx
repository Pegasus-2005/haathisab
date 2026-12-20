import React, { useState } from 'react';
import { Wheat, Phone, ShieldCheck, ArrowRight, Sparkles, CheckCircle2, MapPin } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations.js';

export default function AuthScreen({ apiBase, lang, setLang, onAuthenticated }) {
  const t = TRANSLATIONS[lang] || TRANSLATIONS.bn;

  const [step, setStep] = useState('phone'); // 'phone' | 'otp'
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [demoOtp, setDemoOtp] = useState(null);
  const [isExistingUser, setIsExistingUser] = useState(false);
  const [name, setName] = useState('');
  const [villageCluster, setVillageCluster] = useState('Singur Farm Cluster (Hooghly)');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      setLoading(true);
      const res = await fetch(`${apiBase}/api/auth/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to send OTP');
      setDemoOtp(data.demo_otp);
      setIsExistingUser(Boolean(data.is_existing_user));
      if (data.farmer_name) setName(data.farmer_name);
      setOtp(data.demo_otp || '');
      setStep('otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      setLoading(true);
      const res = await fetch(`${apiBase}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          otp,
          name: name.trim() || undefined,
          village_cluster: villageCluster,
          preferred_lang: lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'OTP verification failed');
      onAuthenticated(data.token, data.farmer);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    try {
      setLoading(true);
      const res = await fetch(`${apiBase}/api/auth/demo-login`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Demo login failed');
      onAuthenticated(data.token, data.farmer);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fafaf9] flex flex-col justify-between overflow-x-hidden">
      {/* Public-Service Top Utility Strip */}
      <div className="bg-[#14532d] text-emerald-50 text-[11px] border-b border-emerald-900/60">
        <div className="max-w-md w-full mx-auto px-4 py-1.5 flex items-center justify-between gap-2">
          <span className="font-semibold truncate">{t.publicServiceStrip}</span>
          <div className="flex items-center bg-emerald-950/60 p-0.5 rounded-lg border border-emerald-700/60 flex-shrink-0">
            {[
              { id: 'bn', label: 'বাংলা' },
              { id: 'hi', label: 'हिंदी' },
              { id: 'en', label: 'English' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLang(item.id)}
                className={`px-2 py-0.5 text-[11px] font-bold rounded-md transition ${
                  lang === item.id
                    ? 'bg-white text-[#14532d] shadow-xs'
                    : 'text-emerald-100 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Passbook Sign-In Card */}
      <div className="max-w-md w-full mx-auto my-6 sm:my-8 px-4">
        <div className="flex items-center space-x-2.5 mb-4">
          <div className="w-9 h-9 rounded-xl bg-[#14532d] flex items-center justify-center text-white shadow-sm">
            <Wheat className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <span className="text-lg font-black text-stone-900 tracking-tight">{t.brandName}</span>
            <span className="ml-2 bg-emerald-50 text-[#14532d] text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-200">
              {t.brandBadge}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 sm:p-8 shadow-[0_4px_20px_rgba(0,0,0,0.06)] border border-stone-200/90 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-[#14532d] via-emerald-600 to-[#14532d]" />

        <div className="mt-1">
          <h1 className="text-2xl font-black text-stone-900 tracking-tight">{t.authTitle}</h1>
          <p className="text-xs text-stone-500 mt-1.5 leading-relaxed">{t.authSubtitle}</p>
        </div>

        {error && (
          <div className="mt-4 bg-rose-50 border border-rose-200 text-rose-800 px-3.5 py-2.5 rounded-xl text-xs font-semibold">
            {error}
          </div>
        )}

        {step === 'phone' ? (
          <form onSubmit={handleRequestOtp} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1.5">{t.phoneLabel}</label>
              <div className="flex items-center bg-stone-50 border border-stone-300 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-[#14532d]">
                <span className="px-3 py-2.5 bg-stone-100 border-r border-stone-300 text-xs font-mono font-bold text-stone-700">
                  +91
                </span>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder={t.phonePlaceholder}
                  className="flex-1 bg-transparent px-3 py-2.5 text-sm font-mono font-bold text-stone-900 focus:outline-none"
                />
                <Phone className="w-4 h-4 text-stone-400 mr-3" />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || phone.length < 10}
              className="w-full bg-[#14532d] hover:bg-[#166534] text-white font-bold py-3 rounded-xl text-sm transition shadow-sm flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              <span>{loading ? t.sendingOtpBtn : t.sendOtpBtn}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
            {demoOtp && (
              <div className="bg-emerald-50 border border-emerald-200 text-[#14532d] px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between">
                <span className="flex items-center space-x-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{t.otpSentBanner}</span>
                </span>
                <span className="font-mono font-black text-sm tracking-wider bg-white px-2 py-0.5 rounded border border-emerald-300">
                  {demoOtp}
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">{t.otpLabel}</label>
              <input
                type="text"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={t.otpPlaceholder}
                className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3.5 py-2.5 text-center text-lg font-mono font-black tracking-[0.4em] text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#14532d]"
              />
            </div>

            {!isExistingUser && (
              <>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">{t.farmerNameLabel}</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t.farmerNamePlaceholder}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-xs font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">{t.clusterLabel}</label>
                  <div className="relative">
                    <select
                      value={villageCluster}
                      onChange={(e) => setVillageCluster(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-xs font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                    >
                      {Object.entries(t.clusters).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading || otp.length < 6}
              className="w-full bg-[#14532d] hover:bg-[#166534] text-white font-bold py-3 rounded-xl text-sm transition shadow-sm flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-300" />
              <span>{loading ? t.verifyingBtn : t.verifySignInBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setStep('phone');
                setOtp('');
                setError(null);
              }}
              className="w-full text-xs font-semibold text-stone-500 hover:text-stone-800 py-1"
            >
              {t.changeNumberBtn}
            </button>
          </form>
        )}

        {/* Quick 1-Click Demo Farmer Sign-In */}
        <div className="mt-6 pt-5 border-t border-stone-100">
          <button
            type="button"
            disabled={loading}
            onClick={handleDemoLogin}
            className="w-full bg-emerald-50 hover:bg-emerald-100 text-[#14532d] border border-emerald-200 font-bold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center space-x-2"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
            <span>{t.demoSignInBtn}</span>
          </button>
        </div>
        </div>
      </div>

      <div className="text-center text-[11px] text-stone-400 font-medium pb-4">
        {t.brandSubtitle}
      </div>
    </div>
  );
}
