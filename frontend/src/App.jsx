import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Wheat,
  TrendingUp,
  Truck,
  AlertTriangle,
  Volume2,
  VolumeX,
  CheckCircle2,
  ShoppingBag,
  ChevronDown,
  X,
  Scale,
  Zap,
  Receipt,
  Check,
  Trash2,
  Handshake,
  LogOut,
  User,
  ClipboardList,
  Loader2,
  Share2,
  MapPin,
  Printer,
  Sparkles,
  SlidersHorizontal,
  CloudRain,
  Landmark,
  Bell,
  Download,
  Snowflake,
  ShieldCheck
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import RouteMap from './components/RouteMap.jsx';
import AuthScreen from './components/AuthScreen.jsx';
import SplitPlanCard from './components/SplitPlanCard.jsx';
import GlutWarning from './components/GlutWarning.jsx';
import SlipAuditDrawer from './components/SlipAuditDrawer.jsx';
import PoolCard from './components/PoolCard.jsx';
import { TRANSLATIONS } from './i18n/translations.js';

const API_BASE = import.meta.env.VITE_API_BASE ?? (import.meta.env.DEV ? 'http://localhost:8000' : '');

const formatRupee = (val) => {
  if (val === undefined || val === null || isNaN(val)) return '₹0';
  return '₹' + Math.round(val).toLocaleString('en-IN');
};

export default function App() {
  // Auth & Farmer Session State
  const [authToken, setAuthToken] = useState(() => localStorage.getItem('ks_token') || '');
  const [farmer, setFarmer] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Language State (drives 100% of UI + Neural TTS)
  const [lang, setLang] = useState(() => localStorage.getItem('ks_lang') || 'bn');
  const t = TRANSLATIONS[lang] || TRANSLATIONS.bn;

  // Global & Seed Data State
  const [seedInfo, setSeedInfo] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Farmer Input State
  const [crop, setCrop] = useState('Tomato');
  const [quantity, setQuantity] = useState(25);
  const [quality, setQuality] = useState('FAQ');
  const [location, setLocation] = useState('Singur Farm Cluster (Hooghly)');
  const [storage, setStorage] = useState('Open / Shed Storage');
  const [cashUrgency, setCashUrgency] = useState('Today / Urgent');
  const [cashNeededToday, setCashNeededToday] = useState(0);
  const [sharedTransport, setSharedTransport] = useState(false);

  const [isOfflineCache, setIsOfflineCache] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [orders, setOrders] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [alertTargetPrice, setAlertTargetPrice] = useState('');
  const [ordersDrawerOpen, setOrdersDrawerOpen] = useState(false);
  const [schemesDrawerOpen, setSchemesDrawerOpen] = useState(false);
  const [slipDrawerOpen, setSlipDrawerOpen] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);

  // Audio Speech State (Neural TTS + fallback)
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);

  // Marketplace Tab State
  const [marketTab, setMarketTab] = useState('all');

  // Reverse Auction Bid Form & Action State
  const [buyerName, setBuyerName] = useState('');
  const [bidPrice, setBidPrice] = useState('');
  const [pickupType] = useState('Farm-Gate Pickup (₹0 Transport)');
  const [submittingBid, setSubmittingBid] = useState(false);
  const [bidSuccessMessage, setBidSuccessMessage] = useState(null);
  const [acceptedDeal, setAcceptedDeal] = useState(null);
  const [negotiatingBidId, setNegotiatingBidId] = useState(null);
  const [negotiatePrice, setNegotiatePrice] = useState('');
  const [negotiationFeedback, setNegotiationFeedback] = useState(null);

  // Evaluator / Technical Mode Drawer & Presets
  const [techDrawerOpen, setTechDrawerOpen] = useState(false);
  const [presetsDropdownOpen, setPresetsDropdownOpen] = useState(false);

  const getBackendStorage = (val) => (val === 'Cold Storage' ? 'Cold Storage' : 'Normal');
  const getBackendUrgency = (val) => {
    if (val === 'Today / Urgent') return 'High';
    if (val === 'Within 3-4 Days') return 'Medium';
    return 'Low';
  };

  // Verify existing token on mount
  useEffect(() => {
    const verifySession = async () => {
      if (!authToken) {
        setCheckingAuth(false);
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/api/auth/me`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) throw new Error('Invalid session');
        const data = await res.json();
        setFarmer(data.farmer);
        if (data.farmer?.preferred_lang) setLang(data.farmer.preferred_lang);
        if (data.farmer?.village_cluster) setLocation(data.farmer.village_cluster);
        if (data.farmer?.default_crop) setCrop(data.farmer.default_crop);
      } catch {
        localStorage.removeItem('ks_token');
        setAuthToken('');
        setFarmer(null);
      } finally {
        setCheckingAuth(false);
      }
    };
    verifySession();
  }, []);

  // Load seed info + orders + alerts once authenticated
  useEffect(() => {
    if (!farmer) return;
    fetchSeedInfo(farmer.default_crop || 'Tomato', farmer.village_cluster || 'Singur Farm Cluster (Hooghly)');
    fetchOrders();
    fetchAlerts();
  }, [farmer?.id]);

  // Listen for PWA install prompt
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Clean up audio on unmount
  useEffect(() => {
    return () => {
      handleStopSpeak();
    };
  }, []);

  const handleAuthenticated = (token, farmerObj) => {
    localStorage.setItem('ks_token', token);
    setAuthToken(token);
    setFarmer(farmerObj);
    if (farmerObj?.preferred_lang) {
      setLang(farmerObj.preferred_lang);
      localStorage.setItem('ks_lang', farmerObj.preferred_lang);
    }
    if (farmerObj?.village_cluster) setLocation(farmerObj.village_cluster);
    if (farmerObj?.default_crop) setCrop(farmerObj.default_crop);
  };

  const handleSignOut = async () => {
    handleStopSpeak();
    if (authToken) {
      fetch(`${API_BASE}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    localStorage.removeItem('ks_token');
    setAuthToken('');
    setFarmer(null);
    setAnalysis(null);
  };

  const handleLanguageChange = (newLang) => {
    handleStopSpeak();
    setLang(newLang);
    localStorage.setItem('ks_lang', newLang);
    if (authToken) {
      fetch(`${API_BASE}/api/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ preferred_lang: newLang }),
      }).catch(() => {});
    }
  };

  const fetchOrders = async () => {
    if (!authToken) return;
    try {
      const res = await fetch(`${API_BASE}/api/orders`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
      }
    } catch {
      // ignore
    }
  };

  const fetchAlerts = async () => {
    if (!authToken) return;
    try {
      const res = await fetch(`${API_BASE}/api/alerts`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAlerts(data.alerts || []);
      }
    } catch {
      // ignore
    }
  };

  const handleCreateAlert = async (e) => {
    e.preventDefault();
    if (!alertTargetPrice || isNaN(alertTargetPrice) || Number(alertTargetPrice) <= 0) return;
    try {
      const res = await fetch(`${API_BASE}/api/alerts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          crop,
          target_price: Number(alertTargetPrice),
          location,
        }),
      });
      if (res.ok) {
        setAlertTargetPrice('');
        fetchAlerts();
      }
    } catch {
      // ignore
    }
  };

  const handleDeleteAlert = async (alertId) => {
    try {
      const res = await fetch(`${API_BASE}/api/alerts/${alertId}`, { method: 'DELETE' });
      if (res.ok) fetchAlerts();
    } catch {
      // ignore
    }
  };

  const handleInstallPwa = async () => {
    if (!installPromptEvent) return;
    installPromptEvent.prompt();
    await installPromptEvent.userChoice;
    setInstallPromptEvent(null);
  };

  const fetchSeedInfo = async (initCrop = 'Tomato', initLoc = 'Singur Farm Cluster (Hooghly)') => {
    try {
      const res = await fetch(`${API_BASE}/api/seed-info`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSeedInfo(data);
      const startCrop = data.crops?.includes(initCrop) ? initCrop : (data.crops?.[0] || 'Tomato');
      const startLoc = data.locations?.includes(initLoc) ? initLoc : (data.locations?.[1] || data.locations?.[0]);
      setCrop(startCrop);
      setLocation(startLoc);
      runAnalysis(startCrop, 25, startLoc, 'Open / Shed Storage', 'Today / Urgent', 'FAQ');
    } catch (err) {
      console.error('Failed to load seed info:', err);
      setErrorMsg(t.backendError);
    }
  };

  const runAnalysis = async (c = crop, q = quantity, loc = location, st = storage, urg = cashUrgency, qual = quality, shared = sharedTransport, cashNeed = cashNeededToday) => {
    try {
      setAnalyzing(true);
      setErrorMsg(null);
      const payload = {
        crop: c,
        quantity: Number(q),
        location: loc,
        storage: getBackendStorage(st),
        urgency: getBackendUrgency(urg),
        quality: qual,
        shared_transport: shared,
        cash_needed_today: Number(cashNeed) || 0,
      };
      const res = await fetch(`${API_BASE}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setAnalysis(data);
      setIsOfflineCache(false);
      try {
        localStorage.setItem('ks_last_analysis', JSON.stringify(data));
      } catch {
        // ignore storage quota
      }
    } catch (err) {
      console.error('Analysis failed:', err);
      try {
        const cached = localStorage.getItem('ks_last_analysis');
        if (cached) {
          setAnalysis(JSON.parse(cached));
          setIsOfflineCache(true);
          setErrorMsg(null);
          return;
        }
      } catch {
        // ignore parse errors
      }
      setErrorMsg(t.analysisError);
    } finally {
      setAnalyzing(false);
    }
  };

  const applyPreset = (presetCrop, presetQty, presetLoc, presetStorage, presetUrgency, presetQuality = 'FAQ') => {
    setCrop(presetCrop);
    setQuantity(presetQty);
    setLocation(presetLoc);
    setStorage(presetStorage);
    setCashUrgency(presetUrgency);
    setQuality(presetQuality);
    setPresetsDropdownOpen(false);
    runAnalysis(presetCrop, presetQty, presetLoc, presetStorage, presetUrgency, presetQuality);
  };

  // Neural TTS Playback via /api/tts with browser speechSynthesis fallback
  const handleStopSpeak = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setLoadingAudio(false);
  };

  const handleToggleSpeak = async () => {
    if (!analysis) return;

    if (isSpeaking || loadingAudio) {
      handleStopSpeak();
      return;
    }

    const spokenText =
      analysis.voice_scripts?.[lang] ||
      analysis.rag_explanations?.[lang] ||
      analysis.rag_explanations?.en;

    if (!spokenText) return;

    try {
      setLoadingAudio(true);
      const res = await fetch(`${API_BASE}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: spokenText, lang }),
      });
      if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;

      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => handleStopSpeak();
      audio.onerror = () => handleStopSpeak();

      setLoadingAudio(false);
      setIsSpeaking(true);
      await audio.play();
    } catch (err) {
      console.warn('Neural TTS unavailable, falling back to browser voice:', err);
      setLoadingAudio(false);
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spokenText);
      const langMap = { bn: 'bn-IN', hi: 'hi-IN', en: 'en-IN' };
      utterance.lang = langMap[lang] || 'en-IN';
      utterance.rate = 0.92;
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    }
  };

  // Submit Reverse Auction Direct Buyer Offer
  const handleBidSubmit = async (e) => {
    e.preventDefault();
    if (!buyerName.trim() || !bidPrice || isNaN(bidPrice)) return;

    try {
      setSubmittingBid(true);
      const payload = {
        buyer_name: buyerName.trim(),
        custom_price: Number(bidPrice),
        pickup: pickupType,
        crop,
        quantity: Number(quantity),
        location,
        storage: getBackendStorage(storage),
        urgency: getBackendUrgency(cashUrgency),
        quality,
        shared_transport: sharedTransport,
        cash_needed_today: Number(cashNeededToday) || 0,
      };

      const res = await fetch(`${API_BASE}/api/auction/bid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updatedAnalysis = await res.json();
      setAnalysis(updatedAnalysis);
      setBidSuccessMessage(`${buyerName.trim()} • ₹${Number(bidPrice).toLocaleString('en-IN')}/${t.qtlUnit}`);
      setBuyerName('');
      setBidPrice('');
      setTimeout(() => setBidSuccessMessage(null), 6000);
      fetch(`${API_BASE}/api/seed-info`).then((r) => r.json()).then(setSeedInfo).catch(() => {});
    } catch (err) {
      console.error('Bid failed:', err);
    } finally {
      setSubmittingBid(false);
    }
  };

  const handleDeleteLatestBid = async () => {
    try {
      setSubmittingBid(true);
      const res = await fetch(`${API_BASE}/api/auction/bid/delete-latest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          crop,
          quantity: Number(quantity),
          location,
          storage: getBackendStorage(storage),
          urgency: getBackendUrgency(cashUrgency),
          quality,
          shared_transport: sharedTransport,
          cash_needed_today: Number(cashNeededToday) || 0,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updatedAnalysis = await res.json();
      setAnalysis(updatedAnalysis);
      fetch(`${API_BASE}/api/seed-info`).then((r) => r.json()).then(setSeedInfo).catch(() => {});
    } catch (err) {
      console.error('Delete bid failed:', err);
    } finally {
      setSubmittingBid(false);
    }
  };

  const handleNegotiateSubmit = async (bidId) => {
    if (!negotiatePrice || isNaN(negotiatePrice) || Number(negotiatePrice) <= 0) return;
    try {
      setSubmittingBid(true);
      const res = await fetch(`${API_BASE}/api/auction/negotiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bid_id: bidId,
          proposed_price: Number(negotiatePrice),
          crop,
          quantity: Number(quantity),
          location,
          storage: getBackendStorage(storage),
          urgency: getBackendUrgency(cashUrgency),
          quality,
          shared_transport: sharedTransport,
          cash_needed_today: Number(cashNeededToday) || 0,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updatedAnalysis = await res.json();
      setAnalysis(updatedAnalysis);
      setNegotiationFeedback(updatedAnalysis.negotiation_result || null);
      setNegotiatingBidId(null);
      setNegotiatePrice('');
      setTimeout(() => setNegotiationFeedback(null), 8000);
      fetch(`${API_BASE}/api/seed-info`).then((r) => r.json()).then(setSeedInfo).catch(() => {});
    } catch (err) {
      console.error('Negotiation failed:', err);
    } finally {
      setSubmittingBid(false);
    }
  };

  // Accept Deal & Persist to SQLite Orders
  const handleAcceptDeal = async (opt) => {
    try {
      const res = await fetch(`${API_BASE}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          buyer_name: opt.option_name.replace('Direct Buyer: ', ''),
          crop,
          quantity: Number(quantity),
          quality,
          agreed_price: opt.listed_price,
          net_payout: opt.net_realization,
          pickup: opt.pickup || t.farmGateZero,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setAcceptedDeal({ ...opt, order_ref: data.order?.order_ref });
        fetchOrders();
        return;
      }
    } catch {
      // fallback to local modal
    }
    setAcceptedDeal(opt);
  };

  const forecastChartData = useMemo(() => {
    if (!analysis?.forecast_series) return [];
    const series = analysis.forecast_series;
    const days = ['Today', 'Day +1', 'Day +2', 'Day +3', 'Day +4', 'Day +5'];
    return days.map((day) => {
      const row = { day };
      Object.keys(series).forEach((mandi) => {
        const item = series[mandi]?.find((x) => x.day === day);
        if (item) row[mandi] = item.price;
      });
      return row;
    });
  }, [analysis]);

  const forecastMandiList = useMemo(() => {
    if (!analysis?.forecast_series) return [];
    return Object.keys(analysis.forecast_series);
  }, [analysis]);

  const chartPalette = ['#16a34a', '#2563eb', '#dc2626', '#d97706', '#7c3aed', '#0891b2', '#e11d48'];
  const getMandiColor = (mandi, idx) => {
    const staticMap = {
      'Koley Market (Kolkata)': '#dc2626',
      'Baruipur Mandi': '#16a34a',
      'Singur Mandi': '#2563eb',
      'Dankuni Market': '#d97706',
      'Burdwan Mandi': '#7c3aed',
    };
    return staticMap[mandi] || chartPalette[idx % chartPalette.length];
  };

  const displayedOptions = useMemo(() => {
    if (!analysis?.ranked_options) return [];
    if (marketTab === 'mandi') return analysis.ranked_options.filter((o) => o.type === 'MANDI_NOW' || o.type === 'MANDI_WAIT');
    if (marketTab === 'buyer') return analysis.ranked_options.filter((o) => o.type === 'REVERSE_AUCTION');
    return analysis.ranked_options;
  }, [analysis, marketTab]);

  const buildWhatsAppUrl = (customDeal = null) => {
    const dealName = customDeal
      ? customDeal.option_name.replace('Direct Buyer: ', '')
      : analysis?.winner?.option_name;
    const netAmt = customDeal ? customDeal.net_realization : analysis?.winner?.net_realization;
    const rateAmt = customDeal ? customDeal.listed_price : analysis?.winner?.listed_price;
    const cropLabel = t.crops?.[crop] || crop;
    const msg =
      lang === 'bn'
        ? `হাট হিসাব পরামর্শ: ${quantity} কুইন্টাল ${cropLabel} (${quality}) বিক্রি — ${dealName}। দর: ₹${Math.round(rateAmt || 0)}/কুইন্টাল, হাতে নগদ: ₹${Math.round(netAmt || 0)}।`
        : lang === 'hi'
          ? `हाट हिसाब सलाह: ${quantity} क्विंटल ${cropLabel} (${quality}) — ${dealName}। दर: ₹${Math.round(rateAmt || 0)}/क्विंटल, हाथ में नकद: ₹${Math.round(netAmt || 0)}।`
          : `HaatHisab Advisory: ${quantity} qtl ${cropLabel} (${quality}) via ${dealName}. Rate: ₹${Math.round(rateAmt || 0)}/qtl, Net Cash in Hand: ₹${Math.round(netAmt || 0)}.`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  // Total Deductions for Winner (exact cash deductions matching Net Realization)
  const winnerTotalDeductions = useMemo(() => {
    if (!analysis?.winner) return 0;
    const w = analysis.winner;
    return (w.transport_cost || 0) + (w.commission_cost || 0) + (w.spoilage_loss || 0) + (w.holding_cost || 0) + (w.glut_risk_loss || 0);
  }, [analysis]);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#fafaf9] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-[#14532d] animate-spin" />
      </div>
    );
  }

  if (!farmer) {
    return (
      <AuthScreen
        apiBase={API_BASE}
        lang={lang}
        setLang={handleLanguageChange}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const winnerPlace = analysis?.winner?.option_name
    ?.replace(' (Wait 3 Days)', '')
    ?.replace(' (Sell Today)', '');

  return (
    <div className="min-h-screen bg-[#fafaf9] text-stone-800 flex flex-col font-sans selection:bg-emerald-100 selection:text-emerald-900 overflow-x-hidden">

      {/* PUBLIC-SERVICE TOP UTILITY STRIP */}
      <div className="bg-[#14532d] text-emerald-50 text-[11px] border-b border-emerald-900/60">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5 flex items-center justify-between gap-2">
          <span className="font-semibold truncate">{t.publicServiceStrip}</span>
          <div className="flex items-center bg-emerald-950/60 p-0.5 rounded-lg border border-emerald-700/60 flex-shrink-0">
            {[
              { id: 'bn', label: 'বাংলা' },
              { id: 'hi', label: 'हिंदी' },
              { id: 'en', label: 'English' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => handleLanguageChange(item.id)}
                className={`px-2 sm:px-2.5 py-0.5 text-[11px] font-bold rounded-md transition ${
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

      {/* 1. TOP NAVIGATION BAR */}
      <nav className="bg-white border-b border-stone-200/80 sticky top-0 z-40 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-0 sm:h-16 flex items-center justify-between gap-2">

          {/* Left Brand Emblem */}
          <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#14532d] flex items-center justify-center text-white shadow-sm border border-emerald-800/40 flex-shrink-0">
              <Wheat className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <span className="text-base sm:text-xl font-black tracking-tight text-stone-900 truncate">{t.brandName}</span>
                <span className="bg-emerald-50 text-[#14532d] text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-200 hidden sm:inline">
                  {t.brandBadge}
                </span>
              </div>
              <p className="text-xs text-stone-500 font-medium hidden lg:block">{t.brandSubtitle}</p>
            </div>
          </div>

          {/* Right Controls: Farmer Pill, Schemes, Orders, Install, Sign Out */}
          <div className="flex items-center space-x-1.5 sm:space-x-2 flex-shrink-0">
            {/* Farmer Account Pill */}
            <div className="hidden md:flex items-center space-x-1.5 bg-emerald-50/80 border border-emerald-200 px-2.5 py-1.5 rounded-xl text-xs">
              <User className="w-3.5 h-3.5 text-[#14532d]" />
              <span className="font-bold text-stone-900">{farmer.name}</span>
              <span className="text-[10px] font-mono text-emerald-800 hidden xl:inline">+91 {farmer.phone}</span>
            </div>

            {/* Install App (PWA) Button */}
            {installPromptEvent && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-2.5 py-2 rounded-xl flex items-center space-x-1 transition shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.installAppBtn}</span>
              </button>
            )}

            {/* Mandi Slip Audit Button */}
            <button
              type="button"
              onClick={() => setSlipDrawerOpen(true)}
              className="bg-stone-100 hover:bg-stone-200/80 text-stone-700 text-xs font-semibold px-2.5 py-2 rounded-xl border border-stone-200 flex items-center space-x-1.5 transition"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#14532d]" />
              <span className="hidden sm:inline">{t.slipAuditBtn}</span>
            </button>

            {/* WB Schemes Button */}
            <button
              type="button"
              onClick={() => setSchemesDrawerOpen(true)}
              className="bg-stone-100 hover:bg-stone-200/80 text-stone-700 text-xs font-semibold px-2.5 py-2 rounded-xl border border-stone-200 flex items-center space-x-1.5 transition"
            >
              <Landmark className="w-3.5 h-3.5 text-[#14532d]" />
              <span className="hidden sm:inline">{t.schemesBtn}</span>
            </button>

            {/* My Orders & Alerts Button */}
            <button
              type="button"
              onClick={() => setOrdersDrawerOpen(true)}
              className="bg-stone-100 hover:bg-stone-200/80 text-stone-700 text-xs font-semibold px-2.5 py-2 rounded-xl border border-stone-200 flex items-center space-x-1.5 transition"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#14532d]" />
              <span className="hidden sm:inline">{t.myOrders}</span>
              {orders.length > 0 && (
                <span className="bg-[#14532d] text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                  {orders.length}
                </span>
              )}
            </button>

            {/* Sign Out */}
            <button
              type="button"
              onClick={handleSignOut}
              title={t.signOut}
              className="bg-stone-100 hover:bg-rose-50 hover:text-rose-700 text-stone-600 text-xs font-semibold p-2 rounded-xl border border-stone-200 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>

        </div>
      </nav>

      {/* OFFLINE CACHE BANNER */}
      {isOfflineCache && (
        <div className="max-w-7xl mx-auto px-3 sm:px-6 mt-3 w-full">
          <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>{t.offlineBanner}</span>
          </div>
        </div>
      )}

      {/* ERROR BANNER IF ANY */}
      {errorMsg && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-4 w-full">
          <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-2xl flex items-center space-x-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 flex-shrink-0" />
            <p className="text-sm font-medium">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex-1 w-full space-y-5 sm:space-y-6">

        {/* STEP 1: MY HARVEST DETAILS */}
        <section id="sec-harvest" className="scroll-mt-28 sm:scroll-mt-20 bg-white rounded-2xl p-4 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-5 border-b border-stone-100 gap-2">
            <div>
              <div className="flex items-center space-x-2">
                <span className="w-6 h-6 rounded-full bg-stone-900 text-white text-xs font-black flex items-center justify-center">
                  1
                </span>
                <h2 className="text-base font-bold text-stone-900 tracking-tight">{t.step1Title}</h2>
              </div>
              <p className="text-xs text-stone-500 mt-0.5 ml-8">{t.step1Sub}</p>
            </div>

            {/* Shared Truck Pooling Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !sharedTransport;
                setSharedTransport(next);
                runAnalysis(crop, quantity, location, storage, cashUrgency, quality, next);
              }}
              className={`self-start sm:self-auto ml-8 sm:ml-0 px-3 py-1.5 rounded-xl text-xs font-bold border transition flex items-center space-x-1.5 ${
                sharedTransport
                  ? 'bg-[#14532d] text-white border-[#14532d] shadow-xs'
                  : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>{sharedTransport ? t.sharedTransportOn : `${t.sharedTransportLabel}: ${t.sharedTransportOff}`}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">

            {/* Crop Selector Pills (4-across app tiles on mobile, 2x2 on tablet/desktop) */}
            <div className="md:col-span-2 lg:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">{t.cropLabel}</label>
              <div className="grid grid-cols-4 md:grid-cols-2 gap-1.5">
                {[
                  { name: 'Tomato', icon: '🍅' },
                  { name: 'Potato', icon: '🥔' },
                  { name: 'Onion', icon: '🧅' },
                  { name: 'Paddy', icon: '🌾' },
                ].map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => {
                      setCrop(item.name);
                      runAnalysis(item.name, quantity, location, storage, cashUrgency, quality);
                    }}
                    className={`px-1.5 py-2.5 md:py-2 rounded-xl text-xs font-bold border transition flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-1.5 min-h-[58px] md:min-h-[42px] touch-manipulation active:scale-[0.98] ${
                      crop === item.name
                        ? 'bg-[#14532d] text-white border-[#14532d] shadow-sm'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <span className="text-base md:text-xs">{item.icon}</span>
                    <span className="text-[11px] md:text-xs leading-tight">{t.crops[item.name] || item.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Quantity Stepper */}
            <div className="lg:col-span-1 space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-stone-600 uppercase tracking-wider">{t.quantityLabel}</label>
                <span className="text-[10px] text-stone-400 font-mono">{quantity * 100} kg</span>
              </div>
              <div className="flex items-center bg-stone-50 border border-stone-200 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.max(5, quantity - 5);
                    setQuantity(next);
                    runAnalysis(crop, next, location, storage, cashUrgency, quality);
                  }}
                  className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-700 font-bold hover:bg-stone-100 flex items-center justify-center text-sm shadow-xs"
                >
                  -
                </button>
                <div className="flex-1 text-center font-mono font-bold text-stone-900 text-sm">
                  {quantity} <span className="text-xs text-stone-500 font-sans font-normal">{t.qtlUnit}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.min(150, quantity + 5);
                    setQuantity(next);
                    runAnalysis(crop, next, location, storage, cashUrgency, quality);
                  }}
                  className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-700 font-bold hover:bg-stone-100 flex items-center justify-center text-sm shadow-xs"
                >
                  +
                </button>
              </div>
              <div className="flex space-x-1 pt-0.5">
                {[15, 25, 50, 100].map((v) => (
                  <button
                    key={v}
                    onClick={() => {
                      setQuantity(v);
                      runAnalysis(crop, v, location, storage, cashUrgency, quality);
                    }}
                    className={`flex-1 py-0.5 text-[10px] rounded font-mono font-semibold border ${
                      quantity === v
                        ? 'bg-stone-800 text-white border-stone-800'
                        : 'bg-stone-50 text-stone-500 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            {/* Farm Cluster */}
            <div className="lg:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">{t.clusterLabel}</label>
              <select
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  runAnalysis(crop, quantity, e.target.value, storage, cashUrgency, quality);
                }}
                className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#14532d]"
              >
                {Object.entries(t.clusters).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {/* Storage Condition */}
            <div className="lg:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">{t.storageLabel}</label>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'Open / Shed Storage', label: t.openShed, icon: '🏠' },
                  { id: 'Cold Storage', label: t.coldStore, icon: '❄️' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setStorage(s.id);
                      runAnalysis(crop, quantity, location, s.id, cashUrgency, quality);
                    }}
                    className={`py-2 px-1 text-center rounded-xl text-xs font-bold border transition ${
                      storage === s.id
                        ? 'bg-[#14532d] text-white border-[#14532d] shadow-sm'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <div className="text-xs">{s.icon}</div>
                    <div className="text-[11px] mt-0.5">{s.label}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Cash Need Urgency */}
            <div className="lg:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">{t.urgencyLabel}</label>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: 'Today / Urgent', label: t.urgencyToday, sub: t.urgencyTodaySub },
                  { id: 'Within 3-4 Days', label: t.urgency34, sub: t.urgency34Sub },
                  { id: 'No Rush', label: t.urgencyNoRush, sub: t.urgencyNoRushSub },
                ].map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setCashUrgency(u.id);
                      runAnalysis(crop, quantity, location, storage, u.id, quality);
                    }}
                    className={`py-1.5 px-1 text-center rounded-xl border transition ${
                      cashUrgency === u.id
                        ? 'bg-[#14532d] text-white border-[#14532d] shadow-sm'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <div className="text-[11px] font-bold">{u.label}</div>
                    <div className={`text-[9px] ${cashUrgency === u.id ? 'text-emerald-200' : 'text-stone-400'}`}>
                      {u.sub}
                    </div>
                  </button>
                ))}
              </div>
              <div className="pt-1">
                <label className="block text-[10px] font-bold text-stone-500 mb-1">
                  {t.cashNeededLabel}
                </label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={cashNeededToday}
                  onChange={(e) => setCashNeededToday(e.target.value)}
                  onBlur={(e) => runAnalysis(crop, quantity, location, storage, cashUrgency, quality, sharedTransport, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      runAnalysis(crop, quantity, location, storage, cashUrgency, quality, sharedTransport, e.currentTarget.value);
                    }
                  }}
                  placeholder={t.cashNeededPlaceholder}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                />
              </div>
            </div>

            {/* Crop Quality Grade */}
            <div className="lg:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">{t.qualityLabel}</label>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: 'Grade A', label: t.qualityGradeA, sub: t.qualityGradeASub },
                  { id: 'FAQ', label: t.qualityFAQ, sub: t.qualityFAQSub },
                  { id: 'Grade B', label: t.qualityGradeB, sub: t.qualityGradeBSub },
                ].map((qOpt) => (
                  <button
                    key={qOpt.id}
                    type="button"
                    onClick={() => {
                      setQuality(qOpt.id);
                      runAnalysis(crop, quantity, location, storage, cashUrgency, qOpt.id);
                    }}
                    className={`py-1.5 px-1 text-center rounded-xl border transition ${
                      quality === qOpt.id
                        ? 'bg-[#14532d] text-white border-[#14532d] shadow-sm'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <div className="text-[11px] font-bold">{qOpt.label}</div>
                    <div className={`text-[9px] ${quality === qOpt.id ? 'text-emerald-200' : 'text-stone-400'}`}>
                      {qOpt.sub}
                    </div>
                  </button>
                ))}
              </div>
            </div>

          </div>
        </section>

        {/* STEP 2: PRIMARY RECOMMENDATION CARD */}
        {analysis && (
          <section id="sec-advice" className="scroll-mt-28 sm:scroll-mt-20 bg-white rounded-3xl p-4 sm:p-7 shadow-[0_2px_8px_rgba(0,0,0,0.06)] border border-emerald-700/40 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-[#14532d] via-emerald-600 to-[#14532d]"></div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-5 sm:pb-6 border-b border-stone-100 gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[#14532d] text-white text-xs font-black flex items-center justify-center flex-shrink-0">
                    2
                  </span>
                  <span className="text-xs font-bold text-emerald-800 uppercase tracking-widest">
                    {t.primaryRecLabel}
                  </span>
                  <span className="bg-emerald-100 text-[#14532d] text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase border border-emerald-300">
                    {t.verifiedOptimal}
                  </span>
                </div>

                <h2 className="text-xl sm:text-3xl font-black text-stone-900 tracking-tight leading-snug mt-2">
                  {analysis.winner?.strategy_tag === 'REVERSE AUCTION' && t.headlineReverseAuction}
                  {analysis.winner?.strategy_tag === 'WAIT' && `${t.headlineWait} ${winnerPlace}`}
                  {analysis.winner?.strategy_tag === 'SELL NOW' && `${t.headlineSellNow} ${winnerPlace}`}
                  {analysis.winner?.strategy_tag === 'CHANGE MARKET' && `${t.headlineChangeMarket} ${winnerPlace}`}
                </h2>
                <p className="text-xs sm:text-sm text-stone-600 mt-1 font-medium">
                  {t.strategyPrefix}{' '}
                  <span className="font-bold text-stone-900">
                    {t.strategyHuman[analysis.winner?.strategy_tag] || analysis.winner?.strategy_tag}
                  </span>{' '}
                  {t.viaPrefix} <span className="font-semibold text-stone-800">{analysis.winner?.option_name}</span>.
                </p>
              </div>

              <div className="w-full lg:w-auto bg-emerald-50/80 rounded-2xl p-4 sm:px-6 sm:py-4 border border-emerald-200 flex flex-col justify-center items-start lg:items-end">
                <span className="text-[11px] sm:text-xs font-bold text-emerald-900 uppercase tracking-wider">
                  {t.estCashInHand}
                </span>
                <div className="text-3xl sm:text-4xl font-black text-[#14532d] tabular-nums tracking-tight mt-0.5">
                  {formatRupee(analysis.winner?.net_realization)}
                </div>
                <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <span>{t.allDeductedNote}</span>
                </div>
              </div>
            </div>

            {/* ARRIVAL-GLUT EARLY WARNING */}
            <GlutWarning alerts={analysis.arrival_glut_alerts} t={t} />

            {/* 3-CHIP WHY THIS WINS STRIP */}
            <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3 text-xs">
              <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                <span className="text-[10px] sm:text-[11px] font-semibold text-emerald-800">{t.whyWinsExtraCash}</span>
                <span className="font-mono font-black text-[#14532d] text-xs sm:text-sm">+{formatRupee(Math.max(0, analysis.net_gain_over_raw || 0))}</span>
              </div>
              <div className="bg-stone-50 border border-stone-200/80 rounded-xl px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                <span className="text-[10px] sm:text-[11px] font-semibold text-stone-600">{t.whyWinsTransport}</span>
                <span className="font-mono font-bold text-stone-900 text-xs sm:text-sm">{formatRupee(analysis.winner?.transport_cost)}</span>
              </div>
              <div className="bg-stone-50 border border-stone-200/80 rounded-xl px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                <span className="text-[10px] sm:text-[11px] font-semibold text-stone-600">{t.whyWinsSpoilage}</span>
                <span className="font-mono font-bold text-stone-900 text-xs sm:text-sm">{formatRupee(analysis.winner?.spoilage_loss)}</span>
              </div>
            </div>

            {/* LIVE WEATHER RISK, PADDY MSP & POTATO COLD-STORE ADVISORIES */}
            <div className="mt-3 space-y-2">
              {analysis.weather?.available && (
                <div className={`rounded-xl px-3.5 py-2.5 border text-xs flex items-start space-x-2 ${
                  analysis.weather.rain_risk || analysis.weather.heat_risk
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-sky-50/70 border-sky-200 text-sky-900'
                }`}>
                  <CloudRain className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">{t.weatherLabel} </span>
                    <span>{analysis.weather[`summary_${lang}`] || analysis.weather.summary_en}</span>
                  </div>
                </div>
              )}

              {analysis.msp_benchmark && (
                <div className={`rounded-xl px-3.5 py-2.5 border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1 ${
                  analysis.msp_benchmark.above_msp
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}>
                  <div className="flex items-start space-x-2">
                    <Landmark className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">{t.mspTitle} </span>
                      <span>
                        {formatRupee(analysis.msp_benchmark.msp_rate)}/{t.qtlUnit} •{' '}
                        <strong>
                          {analysis.msp_benchmark.above_msp ? t.mspAbove : t.mspBelow}{' '}
                          {formatRupee(Math.abs(analysis.msp_benchmark.diff_per_qtl))}/{t.qtlUnit}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <span className="text-[11px] opacity-80">{t.mspProcurementHint}</span>
                </div>
              )}

              {analysis.cold_storage_advisory && storage === 'Cold Storage' && (
                <div className="rounded-xl px-3.5 py-2.5 border bg-indigo-50/70 border-indigo-200 text-indigo-900 text-xs flex items-start space-x-2">
                  <Snowflake className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">{t.coldStoreTitle} </span>
                    <span>{t.coldStoreRent} • </span>
                    <span className="font-semibold">
                      {analysis.cold_storage_advisory.crash_risk ? t.coldStoreCrashWarn : t.coldStoreHoldSafe}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* MANDI PRICE TRAP PROOF BOX */}
            <div className="mt-6 bg-[#fafaf9] rounded-2xl p-4 sm:p-5 border border-stone-200/90">
              <div className="flex items-center space-x-2 mb-3">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider">
                  {t.trapSectionTitle}
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-white rounded-xl p-3.5 border border-amber-200/80">
                  <div className="flex justify-between items-center text-amber-800 font-bold mb-1">
                    <span>{t.highestQuotedTitle}</span>
                    <span className="font-mono text-sm tabular-nums text-stone-900">
                      {formatRupee(analysis.highest_raw_option?.listed_price)} / {t.qtlUnit}
                    </span>
                  </div>
                  <div className="text-stone-600 text-[11px]">
                    {t.marketLabel} <strong className="text-stone-800">{analysis.highest_raw_option?.option_name}</strong>
                  </div>
                  <div className="mt-2 text-stone-500 space-y-0.5 border-t border-stone-100 pt-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span>{t.grossNominalValue}</span>
                      <span className="font-mono tabular-nums">{formatRupee(analysis.highest_raw_option?.gross_revenue)}</span>
                    </div>
                    <div className="flex justify-between text-rose-600">
                      <span>{t.hiddenLosses}</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupee(
                          (analysis.highest_raw_option?.transport_cost || 0) +
                          (analysis.highest_raw_option?.commission_cost || 0) +
                          (analysis.highest_raw_option?.spoilage_loss || 0) +
                          (analysis.highest_raw_option?.holding_cost || 0) +
                          (analysis.highest_raw_option?.glut_risk_loss || 0)
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-stone-800 pt-1 border-t border-stone-100">
                      <span>{t.actualTakeHome}</span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupee(analysis.highest_raw_option?.net_realization)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-emerald-300">
                  <div className="flex justify-between items-center text-emerald-800 font-bold mb-1">
                    <span>{t.recommendedChoiceTitle}</span>
                    <span className="font-mono text-sm tabular-nums text-[#14532d] font-black">
                      {formatRupee(analysis.winner?.listed_price)} / {t.qtlUnit}
                    </span>
                  </div>
                  <div className="text-stone-600 text-[11px]">
                    {t.optionLabel} <strong className="text-stone-800">{analysis.winner?.option_name}</strong>
                  </div>
                  <div className="mt-2 text-stone-500 space-y-0.5 border-t border-stone-100 pt-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span>{t.grossValue}</span>
                      <span className="font-mono tabular-nums">{formatRupee(analysis.winner?.gross_revenue)}</span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>{t.allHiddenDeductions}</span>
                      <span className="font-mono tabular-nums text-stone-700">-{formatRupee(winnerTotalDeductions)}</span>
                    </div>
                    <div className="flex justify-between font-black text-emerald-900 bg-emerald-50 px-2 py-0.5 rounded -mx-1 pt-1">
                      <span>{t.netExtraSaved}</span>
                      <span className="font-mono tabular-nums text-[#14532d] font-black">
                        +{formatRupee(analysis.net_gain_over_raw)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* SHARED-TRUCK POOL MATCHER */}
            <PoolCard
              apiBase={API_BASE}
              authToken={authToken}
              winner={analysis.winner}
              location={location}
              crop={crop}
              quantity={quantity}
              farmerName={farmer?.name}
              sharedTransport={sharedTransport}
              onApplySharedRate={() => {
                setSharedTransport(true);
                runAnalysis(crop, quantity, location, storage, cashUrgency, quality, true, cashNeededToday);
              }}
              formatRupee={formatRupee}
              t={t}
            />

            {/* NEURAL AUDIO ADVISORY STRIP */}
            <div className="mt-6 pt-5 border-t border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start space-x-3 max-w-3xl">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Volume2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                      {t.audioAdvisoryTitle} ({lang === 'bn' ? 'বাংলা' : lang === 'hi' ? 'हिंदी' : 'English'})
                    </span>
                    {isSpeaking && (
                      <span className="inline-flex items-center text-[10px] bg-rose-100 text-rose-800 font-bold px-2 py-0.5 rounded-full animate-pulse">
                        {t.speakingLive}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed font-medium">
                    {analysis.rag_explanations?.[lang] || analysis.rag_explanations?.en}
                  </p>
                </div>
              </div>

              <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={handleToggleSpeak}
                  className={`w-full sm:w-auto justify-center px-4 py-3 sm:py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-sm ${
                    isSpeaking
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-[#14532d] hover:bg-[#166534] text-white'
                  }`}
                >
                  {loadingAudio ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isSpeaking ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                  <span>
                    {loadingAudio ? t.loadingAudio : isSpeaking ? t.pauseAudio : t.listenAdvice}
                  </span>
                </button>
                <a
                  href={buildWhatsAppUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto justify-center px-3.5 py-2.5 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-[#14532d] border border-emerald-200 transition flex items-center space-x-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t.shareWhatsApp}</span>
                </a>
              </div>
            </div>

          </section>
        )}

        {/* STEP 3: TRANSPARENT COST RECEIPT & 5-DAY PRICE TREND */}
        {analysis && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-6">

            {/* Left Card: Passbook Cost Breakdown Receipt */}
            <div className="md:col-span-6 bg-white rounded-2xl p-4 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-stone-100 gap-2">
                  <div className="flex items-center space-x-2">
                    <Receipt className="w-5 h-5 text-[#14532d] flex-shrink-0" />
                    <h3 className="text-base font-bold text-stone-900">{t.costReceiptTitle}</h3>
                  </div>
                  <span className="text-[11px] font-semibold text-stone-400 font-mono flex-shrink-0">
                    {t.crops[crop] || crop} • {quantity} {t.qtlUnit}
                  </span>
                </div>

                <p className="text-xs text-stone-500 mb-4">
                  {t.receiptSubPrefix} <strong className="text-stone-800">{analysis.winner?.option_name}</strong>. {t.receiptSubSuffix}
                </p>

                <div className="space-y-2.5 text-xs font-medium border-t border-b border-stone-100 py-3">
                  <div className="flex justify-between items-center gap-3">
                    <span className="text-stone-600">{t.grossHarvestValue} ({quantity} {t.qtlUnit}):</span>
                    <span className="font-mono tabular-nums text-emerald-700 font-bold text-sm shrink-0">
                      +{formatRupee(analysis.winner?.gross_revenue)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-stone-600 gap-3">
                    <span>{t.transportCostLabel} ({analysis.winner?.distance_km} km):</span>
                    <span className="font-mono tabular-nums text-rose-600 font-semibold shrink-0">
                      -{formatRupee(analysis.winner?.transport_cost)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-stone-600 gap-3">
                    <span>{t.mandiCommissionLabel}:</span>
                    <span className="font-mono tabular-nums text-rose-600 font-semibold shrink-0">
                      -{formatRupee(analysis.winner?.commission_cost)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-stone-600 gap-3">
                    <span>{t.spoilageLossLabel}:</span>
                    <span className="font-mono tabular-nums text-rose-600 font-semibold shrink-0">
                      -{formatRupee(analysis.winner?.spoilage_loss)}
                    </span>
                  </div>
                  {(analysis.winner?.holding_cost || 0) > 0 && (
                    <div className="flex justify-between items-center text-stone-600 gap-3">
                      <span>{t.coldStorageFeeLabel}:</span>
                      <span className="font-mono tabular-nums text-rose-600 font-semibold shrink-0">
                        -{formatRupee(analysis.winner?.holding_cost)}
                      </span>
                    </div>
                  )}
                  {(analysis.winner?.glut_risk_loss || 0) > 0 && (
                    <div className="flex justify-between items-center text-amber-800 gap-3">
                      <span>{t.glutRiskLabel}:</span>
                      <span className="font-mono tabular-nums text-rose-600 font-semibold shrink-0">
                        -{formatRupee(analysis.winner?.glut_risk_loss)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-1 flex justify-between items-baseline">
                  <div>
                    <span className="text-xs font-bold text-stone-900 uppercase tracking-wider block">
                      {t.trueCashInHand}
                    </span>
                    <span className="text-[10px] text-stone-500">{t.netTransferredNote}</span>
                  </div>
                  <div className="text-2xl font-black text-[#14532d] font-mono tabular-nums">
                    {formatRupee(analysis.winner?.net_realization)}
                  </div>
                </div>

                <div className="mt-2 flex justify-between items-center text-[11px] text-stone-400">
                  <span>{t.riskBufferNote}:</span>
                  <span className="font-mono">±{formatRupee(analysis.winner?.uncertainty_risk)}</span>
                </div>

                {/* Weighbridge & Rate Anti-Fraud Check */}
                <div className="mt-3 bg-stone-50 rounded-xl p-3 border border-stone-200/90 text-[11px] space-y-1">
                  <div className="flex items-center justify-between font-bold text-stone-800">
                    <span>{t.weightCheckTitle}</span>
                    <span className="font-mono text-[#14532d]">
                      ₹{((analysis.winner?.listed_price || 0) / 100).toFixed(2)}/kg
                    </span>
                  </div>
                  <div className="text-stone-600 font-mono text-[10px]">
                    {quantity} {t.qtlUnit} = {quantity * 100} kg = {Math.round((quantity * 100) / 50)} {t.weightCheckBags}
                  </div>
                  <div className="text-stone-500 text-[10px] leading-snug">{t.weightCheckReminder}</div>
                  <button
                    type="button"
                    onClick={() => setSlipDrawerOpen(true)}
                    className="mt-2 w-full bg-white hover:bg-emerald-50 text-[#14532d] border border-emerald-300 font-bold py-1.5 px-3 rounded-lg text-[11px] transition flex items-center justify-center space-x-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t.slipAuditCtaBtn}</span>
                  </button>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-stone-100">
                <div className="flex justify-between text-[11px] font-semibold text-stone-600 mb-1.5">
                  <span>{t.netRetentionRate}</span>
                  <span className="font-mono text-emerald-800 font-bold">
                    {analysis.winner?.gross_revenue
                      ? ((analysis.winner.net_realization / analysis.winner.gross_revenue) * 100).toFixed(1)
                      : 0}%
                  </span>
                </div>
                <div className="w-full h-2.5 bg-stone-100 rounded-full overflow-hidden flex">
                  <div
                    className="bg-[#14532d] h-full"
                    style={{
                      width: `${analysis.winner?.gross_revenue ? (analysis.winner.net_realization / analysis.winner.gross_revenue) * 100 : 0}%`,
                    }}
                  ></div>
                  <div
                    className="bg-rose-400 h-full"
                    style={{
                      width: `${analysis.winner?.gross_revenue ? (winnerTotalDeductions / analysis.winner.gross_revenue) * 100 : 0}%`,
                    }}
                  ></div>
                </div>
                <div className="flex justify-between text-[10px] text-stone-400 mt-1 font-medium">
                  <span className="text-emerald-700">■ {t.legendCashInHand}</span>
                  <span className="text-rose-500">■ {t.legendFriction}</span>
                </div>
              </div>
            </div>

            {/* Right Card: 5-Day Mandi Price Outlook Line Chart */}
            <div className="md:col-span-6 bg-white rounded-2xl p-4 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 mb-2 border-b border-stone-100">
                  <div className="flex items-center space-x-2">
                    <TrendingUp className="w-5 h-5 text-[#14532d]" />
                    <h3 className="text-base font-bold text-stone-900">{t.outlookTitle}</h3>
                  </div>
                  <span className="text-[11px] bg-stone-100 text-stone-600 font-semibold px-2 py-0.5 rounded-md border border-stone-200">
                    {t.outlookBadge}
                  </span>
                </div>

                <p className="text-xs text-stone-500 mb-3">{t.outlookSub}</p>

                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={forecastChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f5f5f4" />
                      <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#78716c' }} stroke="#e7e5e4" />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#78716c' }}
                        stroke="#e7e5e4"
                        tickFormatter={(v) => `₹${v}`}
                        domain={['auto', 'auto']}
                      />
                      <Tooltip
                        formatter={(val, name) => [formatRupee(val), name]}
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          borderRadius: '12px',
                          border: '1px solid #e7e5e4',
                          fontSize: '11px',
                          boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '9px', paddingTop: '8px' }} />
                      {forecastMandiList.map((mandi, idx) => (
                        <Line
                          key={mandi}
                          type="monotone"
                          dataKey={mandi}
                          name={mandi}
                          stroke={getMandiColor(mandi, idx)}
                          strokeWidth={2.5}
                          dot={{ r: 3, fill: getMandiColor(mandi, idx) }}
                          activeDot={{ r: 5 }}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="mt-3 pt-3 border-t border-stone-100 text-[11px] text-stone-500 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <span>{t.outlookFootNote}</span>
                <span className="font-semibold text-stone-700">{t.outlookSourceLabel}</span>
              </div>
            </div>

          </div>
        )}

        {/* CASH-NEED SPLIT-LOT SELL PLAN */}
        {analysis?.split_plan && (
          <SplitPlanCard
            splitPlan={analysis.split_plan}
            formatRupee={formatRupee}
            t={t}
          />
        )}

        {/* INTERACTIVE WEST BENGAL ROUTE MAP */}
        {analysis && (
          <div id="sec-map" className="scroll-mt-28 sm:scroll-mt-20">
            <RouteMap analysis={analysis} crop={crop} quantity={quantity} quality={quality} lang={lang} t={t} />
          </div>
        )}

        {/* STEP 4: COMPARE ALL MANDIS & DIRECT BUYER OFFERS */}
        {analysis?.ranked_options && (
          <section id="sec-offers" className="scroll-mt-28 sm:scroll-mt-20 bg-white rounded-2xl p-4 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-stone-100 gap-3">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="w-6 h-6 rounded-full bg-stone-900 text-white text-xs font-black flex items-center justify-center flex-shrink-0">
                    3
                  </span>
                  <h3 className="text-base font-bold text-stone-900">{t.compareTitle}</h3>
                </div>
                <p className="text-xs text-stone-500 mt-0.5 ml-8">{t.compareSub}</p>
              </div>

              <div className="w-full sm:w-auto grid grid-cols-3 sm:flex items-center bg-stone-100 p-1 rounded-xl self-start sm:self-auto border border-stone-200">
                {[
                  { id: 'all', label: `${t.tabAll} (${analysis.ranked_options.length})` },
                  { id: 'mandi', label: t.tabMandis },
                  { id: 'buyer', label: t.tabDirectBuyers },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setMarketTab(tab.id)}
                    className={`px-2 sm:px-3 py-1.5 sm:py-1 text-xs font-bold rounded-lg transition text-center ${
                      marketTab === tab.id
                        ? 'bg-white text-stone-900 shadow-xs border border-stone-200/60'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {analysis.farm_gate_floor_price > 0 && (
              <div className="bg-amber-50/80 border border-amber-200/90 rounded-2xl p-3.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="font-bold text-amber-900">{t.floorPriceTitle}</span>{' '}
                  <span className="text-amber-800">{t.floorPriceHint}</span>
                </div>
                <span className="self-start sm:self-auto bg-white border border-amber-300 text-[#14532d] font-mono font-black text-sm px-3 py-1 rounded-xl shadow-xs whitespace-nowrap">
                  {formatRupee(analysis.farm_gate_floor_price)} / {t.qtlUnit}
                </span>
              </div>
            )}

            {negotiationFeedback && (
              <div className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
                negotiationFeedback.status === 'ACCEPTED'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : negotiationFeedback.status === 'COUNTERED'
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}>
                <span>{negotiationFeedback.message}</span>
                <button type="button" onClick={() => setNegotiationFeedback(null)} className="ml-3 text-stone-500 hover:text-stone-800">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="space-y-2.5">
              {displayedOptions.map((opt, index) => {
                const isOptimal = opt.option_name === analysis.winner?.option_name;
                const isTrap = opt.option_name === analysis.highest_raw_option?.option_name && !isOptimal;
                const totalDeductions =
                  (opt.transport_cost || 0) +
                  (opt.commission_cost || 0) +
                  (opt.spoilage_loss || 0) +
                  (opt.holding_cost || 0) +
                  (opt.glut_risk_loss || 0);

                let riskBadge = { label: t.riskLow, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
                if (opt.type === 'MANDI_WAIT') {
                  riskBadge = { label: t.riskHighSpoilage, color: 'text-rose-700 bg-rose-50 border-rose-200' };
                } else if (opt.distance_km > 30) {
                  riskBadge = { label: t.riskModerateHaul, color: 'text-amber-700 bg-amber-50 border-amber-200' };
                }

                return (
                  <div
                    key={index}
                    className={`rounded-xl p-3.5 sm:px-4 sm:py-3.5 border transition ${
                      isOptimal
                        ? 'bg-emerald-50/70 border-emerald-500/80 shadow-xs ring-1 ring-emerald-400/20'
                        : 'bg-white border-stone-200/80 hover:border-stone-300 hover:bg-stone-50/40'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start sm:items-center space-x-3">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs flex-shrink-0 ${
                          isOptimal ? 'bg-[#14532d] text-white' : 'bg-stone-100 text-stone-600'
                        }`}>
                          {index + 1}
                        </div>
                        <div>
                          <div className="flex items-center space-x-2 flex-wrap">
                            <span className="font-bold text-sm text-stone-900">{opt.option_name}</span>
                            {isOptimal && (
                              <span className="bg-[#14532d] text-white text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                                {t.badgeRecommended}
                              </span>
                            )}
                            {opt.is_negotiated && (
                              <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-blue-300">
                                {opt.negotiation_status === 'ACCEPTED' ? t.badgeOfferAccepted : t.badgeCountered}
                              </span>
                            )}
                            {opt.is_custom && (
                              <span className="bg-purple-100 text-purple-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-purple-300">
                                {t.badgeCustomOffer}
                              </span>
                            )}
                            {opt.is_custom && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteLatestBid();
                                }}
                                className="inline-flex items-center space-x-1 text-[10px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 px-2 py-0.5 rounded-full transition"
                              >
                                <Trash2 className="w-2.5 h-2.5" />
                                <span>{t.deleteBtn}</span>
                              </button>
                            )}
                            {isTrap && (
                              <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-amber-300">
                                {t.badgeQuotedTrap}
                              </span>
                            )}
                            {opt.glut_level && opt.glut_level !== 'NORMAL' && (
                              <span className="bg-amber-50 text-amber-900 text-[10px] font-bold px-2 py-0.5 rounded-full border border-amber-300">
                                {t.glutLevels?.[opt.glut_level] || opt.glut_level}
                              </span>
                            )}
                            {opt.trust && (
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                opt.trust.label === 'TRUSTED'
                                  ? 'bg-emerald-50 text-[#14532d] border-emerald-300'
                                  : opt.trust.label === 'CAUTION'
                                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                                    : 'bg-rose-50 text-rose-900 border-rose-300'
                              }`}>
                                {t.trustLabels?.[opt.trust.label] || opt.trust.label} ({Math.round(opt.trust.score)})
                              </span>
                            )}
                            {opt.type === 'REVERSE_AUCTION' && opt.below_floor && (
                              <span className="bg-rose-100 text-rose-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-rose-300">
                                {t.belowFloorBadge} {formatRupee(opt.floor_gap_per_qtl)}/{t.qtlUnit}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center space-x-3 mt-1 text-xs text-stone-500">
                            <span className="flex items-center">
                              <Truck className="w-3 h-3 mr-1 text-stone-400" />
                              {opt.distance_km === 0 ? t.farmGateZero : `${opt.distance_km} ${t.kmAway}`}
                            </span>
                            <span className={`text-[10px] font-semibold px-1.5 py-0.2 rounded border ${riskBadge.color}`}>
                              {riskBadge.label}
                            </span>
                            <span className="text-[10px] text-stone-400 font-medium">
                              {t.typeLabel} {opt.strategy_tag}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-4 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-stone-100">
                        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:space-x-5">
                          <div className="text-left sm:text-right">
                            <span className="text-[10px] text-stone-400 uppercase font-semibold block">{t.quotedRateLabel}</span>
                            <span className="text-xs font-mono font-bold text-stone-700 tabular-nums">
                              {formatRupee(opt.listed_price)}/{t.qtlUnit}
                            </span>
                          </div>

                          <div className="text-left sm:text-right">
                            <span className="text-[10px] text-stone-400 uppercase font-semibold block">{t.deductionsLabel}</span>
                            <span className="text-xs font-mono font-semibold text-rose-600 tabular-nums">
                              -{formatRupee(totalDeductions)}
                            </span>
                          </div>

                          <div className="text-right sm:pl-3 sm:border-l sm:border-stone-200">
                            <span className="text-[10px] text-stone-500 uppercase font-bold block">{t.cashInHandLabel}</span>
                            <span className="text-sm sm:text-lg font-black text-[#14532d] font-mono tabular-nums">
                              {formatRupee(opt.net_realization)}
                            </span>
                          </div>
                        </div>

                        {opt.type === 'REVERSE_AUCTION' && opt.bid_id && (
                          <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:space-x-1.5 sm:pl-2">
                            <button
                              type="button"
                              onClick={() => handleAcceptDeal(opt)}
                              className="bg-[#14532d] hover:bg-[#166534] text-white text-xs sm:text-[11px] font-bold px-2.5 py-2 sm:py-1.5 rounded-lg transition shadow-xs flex items-center justify-center space-x-1 whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                              <span>{t.acceptDealBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (negotiatingBidId === opt.bid_id) {
                                  setNegotiatingBidId(null);
                                } else {
                                  setNegotiatingBidId(opt.bid_id);
                                  const prefill = opt.below_floor && analysis.farm_gate_floor_price
                                    ? Math.round(analysis.farm_gate_floor_price)
                                    : Math.round(opt.listed_price * 1.03);
                                  setNegotiatePrice(String(prefill));
                                }
                              }}
                              className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-xs sm:text-[11px] font-bold px-2.5 py-2 sm:py-1.5 rounded-lg transition flex items-center justify-center space-x-1 whitespace-nowrap"
                            >
                              <Handshake className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                              <span>{t.negotiateBtn}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {opt.type === 'REVERSE_AUCTION' && negotiatingBidId === opt.bid_id && (
                      <div className="mt-3 pt-3 border-t border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-stone-50/90 p-3 rounded-xl">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-bold text-stone-700">{t.proposeHigherRate}</span>
                          {[2, 4, 6].map((pct) => {
                            const suggested = Math.round(opt.listed_price * (1 + pct / 100));
                            return (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => setNegotiatePrice(String(suggested))}
                                className="px-2 py-1 rounded-md bg-white border border-stone-300 hover:border-[#14532d] font-mono font-semibold text-stone-700"
                              >
                                +{pct}% ({formatRupee(suggested)})
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                          <input
                            type="number"
                            value={negotiatePrice}
                            onChange={(e) => setNegotiatePrice(e.target.value)}
                            className="flex-1 sm:w-28 bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-[#14532d] focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                            placeholder="₹/qtl"
                          />
                          <button
                            type="button"
                            disabled={submittingBid}
                            onClick={() => handleNegotiateSubmit(opt.bid_id)}
                            className="bg-[#14532d] hover:bg-[#166534] text-white text-xs font-bold px-3 py-1.5 rounded-lg transition disabled:opacity-50"
                          >
                            {t.sendCounterBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => setNegotiatingBidId(null)}
                            className="text-xs font-semibold text-stone-500 hover:text-stone-800 px-2 py-1.5"
                          >
                            {t.cancelBtn}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* DIRECT BUYER BID SUBMISSION CARD */}
            <div className="mt-6 pt-6 border-t border-stone-200/90">
              <div className="bg-stone-50/80 rounded-2xl p-5 border border-stone-200/90">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <ShoppingBag className="w-5 h-5 text-amber-600" />
                    <h4 className="text-sm font-bold text-stone-900">{t.submitOfferTitle}</h4>
                  </div>
                  <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full border border-amber-300">
                    {t.liveSimulatorBadge}
                  </span>
                </div>
                <p className="text-xs text-stone-500 mb-4">{t.submitOfferSub}</p>

                {bidSuccessMessage && (
                  <div className="mb-4 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <span>{bidSuccessMessage}</span>
                  </div>
                )}

                <form onSubmit={handleBidSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">{t.buyerEnterpriseLabel}</label>
                    <input
                      type="text"
                      required
                      placeholder={t.buyerPlaceholder}
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">{t.offerRateLabel}</label>
                    <input
                      type="number"
                      required
                      placeholder="e.g. 2650"
                      value={bidPrice}
                      onChange={(e) => setBidPrice(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-[#14532d] focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                    />
                  </div>

                  <div className="sm:col-span-4 flex flex-col sm:flex-row sm:items-end gap-2">
                    <button
                      type="submit"
                      disabled={submittingBid}
                      className="w-full sm:flex-1 bg-[#14532d] hover:bg-[#166534] text-white font-bold py-2.5 sm:py-2 px-3 rounded-xl transition shadow-sm flex items-center justify-center space-x-2 disabled:opacity-50 text-xs"
                    >
                      <Zap className="w-3.5 h-3.5 text-amber-300" />
                      <span>{submittingBid ? t.submittingBtn : t.placeOfferBtn}</span>
                    </button>
                    {(analysis?.custom_bids_count > 0 || seedInfo?.buyer_bids?.length > 3) && (
                      <button
                        type="button"
                        onClick={handleDeleteLatestBid}
                        disabled={submittingBid}
                        className="w-full sm:w-auto bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold py-2.5 sm:py-2 px-3 rounded-xl transition shadow-xs flex items-center justify-center space-x-1.5 text-xs whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                        <span>{t.deleteLatestBtn}</span>
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </div>

          </section>
        )}

      </main>

      {/* FOOTER */}
      <footer className="mt-auto border-t border-stone-200/80 bg-white pt-5 pb-24 lg:py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between text-xs text-stone-500 gap-3 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
            <Wheat className="w-4 h-4 text-[#14532d] flex-shrink-0" />
            <span className="font-bold text-stone-800">{t.brandName}</span>
            <span>— {t.footerTagline}</span>
          </div>
          <div className="flex items-center space-x-4">
            <button onClick={() => setSlipDrawerOpen(true)} className="text-stone-700 font-semibold hover:underline">
              {t.slipAuditBtn}
            </button>
            <button onClick={() => setSchemesDrawerOpen(true)} className="text-stone-700 font-semibold hover:underline">
              {t.schemesBtn}
            </button>
            <button onClick={() => setOrdersDrawerOpen(true)} className="text-stone-700 font-semibold hover:underline">
              {t.myOrders} ({orders.length})
            </button>
            <button onClick={() => setTechDrawerOpen(true)} className="text-[#14532d] font-bold hover:underline">
              {t.evaluatorSpecsBtn}
            </button>
          </div>
        </div>
      </footer>

      {/* MOBILE & TABLET THUMB-ZONE BOTTOM NAVIGATION BAR */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
        <div className="grid grid-cols-5 h-16 max-w-2xl mx-auto">
          <a href="#sec-harvest" className="flex flex-col items-center justify-center gap-0.5 text-stone-600 hover:text-[#14532d] active:bg-stone-100 touch-manipulation">
            <SlidersHorizontal className="w-4 h-4" />
            <span className="text-[10px] font-bold">{t.navHarvest}</span>
          </a>
          <a href="#sec-advice" className="flex flex-col items-center justify-center gap-0.5 text-stone-600 hover:text-[#14532d] active:bg-stone-100 touch-manipulation">
            <Sparkles className="w-4 h-4" />
            <span className="text-[10px] font-bold">{t.navAdvice}</span>
          </a>
          <a href="#sec-map" className="flex flex-col items-center justify-center gap-0.5 text-stone-600 hover:text-[#14532d] active:bg-stone-100 touch-manipulation">
            <MapPin className="w-4 h-4" />
            <span className="text-[10px] font-bold">{t.navMap}</span>
          </a>
          <a href="#sec-offers" className="flex flex-col items-center justify-center gap-0.5 text-stone-600 hover:text-[#14532d] active:bg-stone-100 touch-manipulation">
            <ShoppingBag className="w-4 h-4" />
            <span className="text-[10px] font-bold">{t.navOffers}</span>
          </a>
          <button
            type="button"
            onClick={() => setOrdersDrawerOpen(true)}
            className="relative flex flex-col items-center justify-center gap-0.5 text-stone-600 hover:text-[#14532d] active:bg-stone-100 touch-manipulation"
          >
            <ClipboardList className="w-4 h-4" />
            <span className="text-[10px] font-bold">{t.navOrders}</span>
            {orders.length > 0 && (
              <span className="absolute top-2 right-4 bg-[#14532d] text-white text-[9px] font-black px-1.5 rounded-full">
                {orders.length}
              </span>
            )}
          </button>
        </div>
      </nav>

      {/* DEAL CONFIRMATION RECEIPT MODAL (Bottom Sheet on Mobile) */}
      {acceptedDeal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-emerald-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="w-10 h-1 bg-stone-300 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#14532d] flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-stone-900">{t.orderConfirmedTitle}</h3>
                  <p className="text-[11px] text-emerald-700 font-semibold">{t.orderConfirmedSub}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAcceptedDeal(null)}
                className="w-8 h-8 rounded-lg bg-stone-100 text-stone-500 hover:text-stone-900 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#fafaf9] rounded-2xl p-4 border border-stone-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-stone-500">{t.orderRefLabel}</span>
                <span className="font-mono font-bold text-stone-900">
                  {acceptedDeal.order_ref || `HH-${acceptedDeal.bid_id || 'ORD'}-${quantity}Q`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">{t.buyerLabel}</span>
                <span className="font-bold text-stone-900">{acceptedDeal.option_name.replace('Direct Buyer: ', '')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">{t.harvestLotLabel}</span>
                <span className="font-semibold text-stone-800">
                  {t.crops[crop] || crop} • {quantity} {t.qtlUnit} ({quality})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">{t.pickupLogisticsLabel}</span>
                <span className="font-semibold text-emerald-800">{acceptedDeal.pickup || t.farmGateZero}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">{t.agreedPriceLabel}</span>
                <span className="font-mono font-bold text-stone-900">
                  {formatRupee(acceptedDeal.listed_price)} / {t.qtlUnit}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-stone-200 text-sm">
                <span className="font-black text-stone-900">{t.confirmedPayoutLabel}</span>
                <span className="font-mono font-black text-[#14532d]">{formatRupee(acceptedDeal.net_realization)}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <a
                href={buildWhatsAppUrl(acceptedDeal)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 bg-emerald-50 hover:bg-emerald-100 text-[#14532d] border border-emerald-200 font-bold py-2.5 rounded-xl text-xs transition flex items-center justify-center space-x-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{t.shareWhatsApp}</span>
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 font-bold py-2.5 rounded-xl text-xs transition flex items-center justify-center space-x-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t.printReceipt}</span>
              </button>
              <button
                type="button"
                onClick={() => setAcceptedDeal(null)}
                className="flex-1 bg-[#14532d] hover:bg-[#166534] text-white font-bold py-2.5 rounded-xl text-xs transition"
              >
                {t.doneReturnBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MY ORDERS DRAWER */}
      {ordersDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-stone-200 overflow-y-auto">
            <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50 sticky top-0 z-10">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-[#14532d] text-white rounded-lg">
                  <ClipboardList className="w-4 h-4 text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-900">{t.ordersDrawerTitle}</h3>
                  <p className="text-xs text-stone-500">{t.ordersDrawerSub}</p>
                </div>
              </div>
              <button
                onClick={() => setOrdersDrawerOpen(false)}
                className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-stone-900 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 flex-1">
              {/* Target Price Alerts Section */}
              <div className="bg-amber-50/70 rounded-2xl p-4 border border-amber-200 space-y-3">
                <div className="flex items-center space-x-2">
                  <Bell className="w-4 h-4 text-amber-700" />
                  <h4 className="text-xs font-bold text-stone-900 uppercase tracking-wider">{t.alertsTitle}</h4>
                </div>
                <form onSubmit={handleCreateAlert} className="flex items-center gap-2">
                  <input
                    type="number"
                    required
                    value={alertTargetPrice}
                    onChange={(e) => setAlertTargetPrice(e.target.value)}
                    placeholder={`${t.crops[crop] || crop} ${t.alertTargetPlaceholder}`}
                    className="flex-1 bg-white border border-stone-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-[#14532d] focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                  />
                  <button
                    type="submit"
                    className="bg-[#14532d] hover:bg-[#166534] text-white text-xs font-bold px-3 py-2 rounded-xl transition whitespace-nowrap"
                  >
                    {t.setAlertBtn}
                  </button>
                </form>
                {alerts.length === 0 ? (
                  <p className="text-[11px] text-stone-500">{t.noAlertsYet}</p>
                ) : (
                  <div className="space-y-1.5">
                    {alerts.map((al) => {
                      const currentMax =
                        al.crop === crop && analysis?.highest_raw_option
                          ? analysis.highest_raw_option.listed_price
                          : 0;
                      const triggered = currentMax >= al.target_price;
                      return (
                        <div key={al.id} className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-stone-200 text-xs">
                          <div>
                            <span className="font-bold text-stone-900">{t.crops[al.crop] || al.crop}</span>{' '}
                            <span className="font-mono text-[#14532d] font-bold">≥ {formatRupee(al.target_price)}/{t.qtlUnit}</span>
                            {triggered && (
                              <span className="ml-2 bg-emerald-100 text-emerald-800 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                                {t.alertTriggered}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteAlert(al.id)}
                            className="text-stone-400 hover:text-rose-600 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {orders.length === 0 ? (
                <div className="text-center py-12 text-xs text-stone-500 bg-stone-50 rounded-2xl border border-stone-200 px-4">
                  {t.noOrdersYet}
                </div>
              ) : (
                orders.map((ord) => (
                  <div key={ord.id} className="bg-stone-50 rounded-2xl p-4 border border-stone-200 space-y-1.5 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="font-mono font-bold text-[#14532d]">{ord.order_ref}</span>
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                        {ord.status}
                      </span>
                    </div>
                    <div className="font-bold text-sm text-stone-900">{ord.buyer_name}</div>
                    <div className="text-stone-600">
                      {t.crops[ord.crop] || ord.crop} • {ord.quantity} {t.qtlUnit} ({ord.quality})
                    </div>
                    <div className="flex justify-between pt-2 border-t border-stone-200 font-bold">
                      <span className="text-stone-600">
                        {formatRupee(ord.agreed_price)}/{t.qtlUnit}
                      </span>
                      <span className="font-mono text-[#14532d]">{formatRupee(ord.net_payout)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MANDI SLIP AUDIT DRAWER */}
      <SlipAuditDrawer
        open={slipDrawerOpen}
        onClose={() => setSlipDrawerOpen(false)}
        apiBase={API_BASE}
        authToken={authToken}
        defaultMandi={winnerPlace}
        defaultRate={analysis?.winner?.listed_price}
        crop={crop}
        formatRupee={formatRupee}
        t={t}
      />

      {/* WB FARMER SCHEMES DRAWER */}
      {schemesDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-stone-200 overflow-y-auto">
            <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50 sticky top-0 z-10">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-[#14532d] text-white rounded-lg">
                  <Landmark className="w-4 h-4 text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-900">{t.schemesTitle}</h3>
                  <p className="text-xs text-stone-500">{t.schemesSub}</p>
                </div>
              </div>
              <button
                onClick={() => setSchemesDrawerOpen(false)}
                className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-stone-900 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 flex-1">
              {(t.schemesList || []).map((sc, idx) => (
                <div key={idx} className="bg-stone-50 rounded-2xl p-4 border border-stone-200 space-y-1.5 text-xs">
                  <div className="font-bold text-sm text-[#14532d]">{sc.name}</div>
                  <p className="text-stone-600 leading-relaxed">{sc.benefit}</p>
                  <div className="text-[11px] font-mono text-stone-500 pt-1">{sc.portal}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PLATFORM OVERVIEW & CASE STUDIES DRAWER */}
      {techDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-stone-200 overflow-y-auto">
            <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50 sticky top-0 z-10">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-[#14532d] text-white rounded-lg">
                  <Scale className="w-4 h-4 text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-900">HaatHisab: Platform Overview</h3>
                  <p className="text-xs text-stone-500">Proprietary Market Intelligence & Farmer Advisory</p>
                </div>
              </div>
              <button
                onClick={() => setTechDrawerOpen(false)}
                className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-stone-900 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6 text-xs text-stone-700">
              <div className="bg-gradient-to-br from-emerald-900 to-[#14532d] text-white rounded-2xl p-4 shadow-sm border border-emerald-700 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-[11px] font-bold text-emerald-200 uppercase tracking-wider">
                    Protected Decision Intelligence (Proprietary IP)
                  </span>
                  <span className="bg-emerald-800 text-emerald-200 text-[10px] font-semibold px-2 py-0.5 rounded border border-emerald-600">
                    NDA Required
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="bg-white/10 rounded-xl p-3 backdrop-blur-xs">
                    <span className="font-bold text-white block">Net Realization Optimization</span>
                    <span className="text-[11px] text-emerald-100/90 mt-0.5 block">
                      Ranks every market by actual cash-in-hand after freight, mandi fees, and losses.
                    </span>
                  </div>
                  <div className="bg-white/10 rounded-xl p-3 backdrop-blur-xs">
                    <span className="font-bold text-white block">Perishability & Weather Risk</span>
                    <span className="text-[11px] text-emerald-100/90 mt-0.5 block">
                      Models crop decay, cold-storage economics, and 3-day regional weather risk.
                    </span>
                  </div>
                  <div className="bg-white/10 rounded-xl p-3 backdrop-blur-xs">
                    <span className="font-bold text-white block">Reverse Auction Farm-Gate Desk</span>
                    <span className="text-[11px] text-emerald-100/90 mt-0.5 block">
                      Live direct-buyer bidding and counter-offers benchmarked against local mandis.
                    </span>
                  </div>
                  <div className="bg-white/10 rounded-xl p-3 backdrop-blur-xs">
                    <span className="font-bold text-white block">Indic Voice Advisory</span>
                    <span className="text-[11px] text-emerald-100/90 mt-0.5 block">
                      Natural Bengali, Hindi, and English audio guidance tailored for low-literacy use.
                    </span>
                  </div>
                </div>
                <p className="pt-2.5 border-t border-emerald-800/80 text-[11px] text-emerald-100 leading-relaxed">
                  Forecasting ensembles, risk-weighting models, and logistics cost curves are proprietary to the HaatHisab team. Full technical documentation and validation benchmarks are available under NDA.
                </p>
              </div>

              <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200">
                <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block mb-2">
                  {t.quickLoadHeader}
                </span>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    onClick={() => {
                      applyPreset('Tomato', 25, 'Singur Farm Cluster (Hooghly)', 'Open / Shed Storage', 'Today / Urgent');
                      setTechDrawerOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs bg-white hover:bg-stone-100 rounded-xl border border-stone-200 transition"
                  >
                    <div className="font-bold text-stone-800">{t.presetTomatoTitle}</div>
                    <div className="text-[10px] text-stone-500">{t.presetTomatoSub}</div>
                  </button>
                  <button
                    onClick={() => {
                      applyPreset('Potato', 50, 'Memari Farm Cluster (Purba Bardhaman)', 'Cold Storage', 'No Rush');
                      setTechDrawerOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs bg-white hover:bg-stone-100 rounded-xl border border-stone-200 transition"
                  >
                    <div className="font-bold text-stone-800">{t.presetPotatoTitle}</div>
                    <div className="text-[10px] text-stone-500">{t.presetPotatoSub}</div>
                  </button>
                  <button
                    onClick={() => {
                      applyPreset('Onion', 30, 'Baruipur Farm Cluster (South 24 Parganas)', 'Open / Shed Storage', 'Within 3-4 Days');
                      setTechDrawerOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs bg-white hover:bg-stone-100 rounded-xl border border-stone-200 transition"
                  >
                    <div className="font-bold text-stone-800">{t.presetOnionTitle}</div>
                    <div className="text-[10px] text-stone-500">{t.presetOnionSub}</div>
                  </button>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-stone-200 bg-stone-50 mt-auto flex justify-end">
              <button
                onClick={() => setTechDrawerOpen(false)}
                className="px-4 py-2 bg-stone-800 hover:bg-stone-900 text-white font-bold rounded-xl text-xs transition"
              >
                Close Overview
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
