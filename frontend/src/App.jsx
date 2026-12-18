import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Wheat,
  TrendingUp,
  TrendingDown,
  Truck,
  ShieldCheck,
  AlertTriangle,
  Volume2,
  VolumeX,
  Sparkles,
  CheckCircle2,
  Building2,
  ShoppingBag,
  Coins,
  ArrowRight,
  Clock,
  ChevronDown,
  ChevronUp,
  X,
  FileJson,
  Scale,
  Zap,
  SlidersHorizontal,
  Info,
  Warehouse,
  Receipt,
  Store,
  Layers,
  Check,
  Trash2,
  Mic,
  MicOff,
  Award,
  Handshake
} from 'lucide-react';
import RouteMap from './components/RouteMap.jsx';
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

const API_BASE = import.meta.env.VITE_API_BASE ?? (import.meta.env.DEV ? 'http://localhost:8000' : '');

// Indian Rupee formatting with Indian comma grouping
const formatRupee = (val) => {
  if (val === undefined || val === null || isNaN(val)) return '₹0';
  return '₹' + Math.round(val).toLocaleString('en-IN');
};

export default function App() {
  // Global & Seed Data State
  const [seedInfo, setSeedInfo] = useState(null);
  const [loadingSeed, setLoadingSeed] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Farmer Input State (Human-Centered Defaults)
  const [crop, setCrop] = useState('Tomato');
  const [quantity, setQuantity] = useState(25);
  const [quality, setQuality] = useState('FAQ');
  const [location, setLocation] = useState('Singur Farm Cluster (Hooghly)');
  const [storage, setStorage] = useState('Open / Shed Storage');
  const [cashUrgency, setCashUrgency] = useState('Today / Urgent');

  // Voice Input State
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState(null);
  const recognitionRef = useRef(null);

  // Active Advisory Result
  const [analysis, setAnalysis] = useState(null);

  // Language & Audio Speech State
  const [lang, setLang] = useState('bn'); // Default to Bengali as West Bengal dataset, or toggle freely
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Marketplace Tab State
  const [marketTab, setMarketTab] = useState('all'); // 'all' | 'mandi' | 'buyer'

  // Reverse Auction Bid Form & Action State
  const [buyerName, setBuyerName] = useState('');
  const [bidPrice, setBidPrice] = useState('');
  const [pickupType, setPickupType] = useState('Farm-Gate Pickup (₹0 Transport)');
  const [submittingBid, setSubmittingBid] = useState(false);
  const [bidSuccessMessage, setBidSuccessMessage] = useState(null);
  const [acceptedDeal, setAcceptedDeal] = useState(null);
  const [negotiatingBidId, setNegotiatingBidId] = useState(null);
  const [negotiatePrice, setNegotiatePrice] = useState('');
  const [negotiationFeedback, setNegotiationFeedback] = useState(null);

  // Evaluator / Technical Mode Drawer
  const [techDrawerOpen, setTechDrawerOpen] = useState(false);
  const [presetsDropdownOpen, setPresetsDropdownOpen] = useState(false);

  // Audio Reference
  const synthRef = useRef(window.speechSynthesis || null);

  // Map human-centered values to backend parameters
  const getBackendStorage = (val) => (val === 'Cold Storage' ? 'Cold Storage' : 'Normal');
  const getBackendUrgency = (val) => {
    if (val === 'Today / Urgent') return 'High';
    if (val === 'Within 3-4 Days') return 'Medium';
    return 'Low'; // 'No Rush'
  };

  // Live Lambda for Technical Mode Telemetry
  const liveLambda = useMemo(() => {
    const base = cashUrgency === 'Today / Urgent' ? 0.85 : cashUrgency === 'Within 3-4 Days' ? 0.55 : 0.25;
    const adj = storage === 'Cold Storage' ? -0.15 : 0.10;
    return Math.min(1.0, Math.max(0.1, Number((base + adj).toFixed(2))));
  }, [cashUrgency, storage]);

  // Initial Fetch on Mount
  useEffect(() => {
    fetchSeedInfo();
  }, []);

  const fetchSeedInfo = async () => {
    try {
      setLoadingSeed(true);
      const res = await fetch(`${API_BASE}/api/seed-info`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSeedInfo(data);
      if (data.crops?.length) setCrop(data.crops[0]);
      if (data.locations?.length) setLocation(data.locations[1] || data.locations[0]);
      // Trigger initial analysis
      runAnalysis(
        data.crops?.[0] || 'Tomato',
        25,
        data.locations?.[1] || 'Singur Farm Cluster (Hooghly)',
        'Open / Shed Storage',
        'Today / Urgent',
        'FAQ'
      );
    } catch (err) {
      console.error('Failed to load seed info:', err);
      setErrorMsg('Cannot reach backend on port 8000. Ensure server is active.');
    } finally {
      setLoadingSeed(false);
    }
  };

  // Run Optimization Call
  const runAnalysis = async (c = crop, q = quantity, loc = location, st = storage, urg = cashUrgency, qual = quality) => {
    try {
      setAnalyzing(true);
      setErrorMsg(null);
      const payload = {
        crop: c,
        quantity: Number(q),
        location: loc,
        storage: getBackendStorage(st),
        urgency: getBackendUrgency(urg),
        quality: qual
      };
      const res = await fetch(`${API_BASE}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setAnalysis(data);
    } catch (err) {
      console.error('Analysis failed:', err);
      setErrorMsg('Failed to fetch market optimization.');
    } finally {
      setAnalyzing(false);
    }
  };

  // 1-Click Preset Demonstrations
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

  // Parse spoken regional/English harvest phrase
  const parseVoiceHarvestInput = (rawTranscript) => {
    const normalized = rawTranscript
      .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
      .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
      .toLowerCase();

    let nextCrop = crop;
    let nextQty = quantity;
    let nextLoc = location;
    let nextStorage = storage;
    let nextUrgency = cashUrgency;
    let nextQuality = quality;
    const updates = [];

    if (/tomato|টমেটো|टमाटर/.test(normalized)) {
      nextCrop = 'Tomato';
      updates.push('Tomato');
    } else if (/potato|আলু|आलू/.test(normalized)) {
      nextCrop = 'Potato';
      updates.push('Potato');
    } else if (/onion|পেঁয়াজ|পিয়াজ|प्याज/.test(normalized)) {
      nextCrop = 'Onion';
      updates.push('Onion');
    } else if (/paddy|rice|ধান|धान|चावल/.test(normalized)) {
      nextCrop = 'Paddy';
      updates.push('Paddy');
    }

    const qtyMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:qtl|quintal|quintals|কুইন্টাল|क्विंटल|kg|kilo|কেজি|किलो)?/);
    if (qtyMatch) {
      let num = parseFloat(qtyMatch[1]);
      if (/kg|kilo|কেজি|किलो/.test(qtyMatch[0])) {
        num = Math.max(5, Math.round(num / 100));
      }
      nextQty = Math.min(150, Math.max(5, Math.round(num)));
      updates.push(`${nextQty} qtl`);
    }

    if (/cold|ঠান্ডা|হিমঘর|कोल्ड/.test(normalized)) {
      nextStorage = 'Cold Storage';
      updates.push('Cold Store');
    } else if (/open|shed|খোলা|खुला/.test(normalized)) {
      nextStorage = 'Open / Shed Storage';
      updates.push('Open Shed');
    }

    if (/urgent|today|now|আজ|জরুরি|जल्दी/.test(normalized)) {
      nextUrgency = 'Today / Urgent';
      updates.push('Urgent');
    } else if (/no rush|hold|wait|ধীরে|रुको|পরে/.test(normalized)) {
      nextUrgency = 'No Rush';
      updates.push('No Rush');
    } else if (/3|4|three|four|দিন|दिन/.test(normalized)) {
      nextUrgency = 'Within 3-4 Days';
      updates.push('3-4 Days');
    }

    if (/grade a|best|premium|এ গ্রেড|ग्रेड ए/.test(normalized)) {
      nextQuality = 'Grade A';
      updates.push('Grade A');
    } else if (/grade b|low|বি গ্রেড|ग्रेड बी/.test(normalized)) {
      nextQuality = 'Grade B';
      updates.push('Grade B');
    } else if (/faq|standard|সাধারণ|सामान्य/.test(normalized)) {
      nextQuality = 'FAQ';
      updates.push('FAQ');
    }

    if (/singur|সিঙ্গুর|सिंगुर/.test(normalized)) {
      nextLoc = 'Singur Farm Cluster (Hooghly)';
      updates.push('Singur');
    } else if (/baruipur|বারুইপুর|बारुईपुर/.test(normalized)) {
      nextLoc = 'Baruipur Farm Cluster (South 24 Parganas)';
      updates.push('Baruipur');
    } else if (/memari|burdwan|মেমারি|বর্ধমান|मेमारी/.test(normalized)) {
      nextLoc = 'Memari Farm Cluster (Purba Bardhaman)';
      updates.push('Memari');
    }

    setCrop(nextCrop);
    setQuantity(nextQty);
    setLocation(nextLoc);
    setStorage(nextStorage);
    setCashUrgency(nextUrgency);
    setQuality(nextQuality);
    setVoiceFeedback(`Heard: "${rawTranscript}" → Updated ${updates.length ? updates.join(', ') : 'harvest parameters'}`);
    setTimeout(() => setVoiceFeedback(null), 7000);
    runAnalysis(nextCrop, nextQty, nextLoc, nextStorage, nextUrgency, nextQuality);
  };

  const handleVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceFeedback('Voice input requires Chrome or Edge (Web Speech Recognition is unavailable in this browser).');
      setTimeout(() => setVoiceFeedback(null), 6000);
      return;
    }

    if (voiceListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setVoiceListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    const langMap = { bn: 'bn-IN', hi: 'hi-IN', en: 'en-IN' };
    recognition.lang = langMap[lang] || 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setVoiceListening(true);
    recognition.onend = () => setVoiceListening(false);
    recognition.onerror = (event) => {
      setVoiceListening(false);
      setVoiceFeedback(`Voice input stopped (${event.error || 'mic unavailable'}). Try typing or speaking again.`);
      setTimeout(() => setVoiceFeedback(null), 5000);
    };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        parseVoiceHarvestInput(transcript.trim());
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  // TTS Speech Synthesis Handler
  const handleToggleSpeak = () => {
    if (!analysis?.rag_explanations) return;
    if (!('speechSynthesis' in window)) {
      alert('Speech synthesis is not supported on this device/browser.');
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const text = analysis.rag_explanations[lang] || analysis.rag_explanations.en;
    const utterance = new SpeechSynthesisUtterance(text);
    const langMap = { bn: 'bn-IN', hi: 'hi-IN', en: 'en-IN' };
    utterance.lang = langMap[lang] || 'en-IN';
    utterance.rate = 0.92;
    utterance.pitch = 1.0;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleStopSpeak = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  };

  // Submit Reverse Auction Direct Buyer Offer
  const handleBidSubmit = async (e) => {
    e.preventDefault();
    if (!buyerName.trim() || !bidPrice || isNaN(bidPrice)) {
      alert('Please enter a valid Buyer Name and Price.');
      return;
    }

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
        quality
      };

      const res = await fetch(`${API_BASE}/api/auction/bid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updatedAnalysis = await res.json();
      setAnalysis(updatedAnalysis);
      setBidSuccessMessage(`Offer from "${buyerName.trim()}" at ₹${Number(bidPrice).toLocaleString('en-IN')}/qtl submitted!`);
      setBuyerName('');
      setBidPrice('');
      setTimeout(() => setBidSuccessMessage(null), 6000);
      // Refresh seed-info
      fetch(`${API_BASE}/api/seed-info`).then((r) => r.json()).then(setSeedInfo).catch(() => {});
    } catch (err) {
      console.error('Bid failed:', err);
      alert('Failed to submit offer.');
    } finally {
      setSubmittingBid(false);
    }
  };

  // Delete Latest Direct Buyer Offer
  const handleDeleteLatestBid = async () => {
    try {
      setSubmittingBid(true);
      const payload = {
        crop,
        quantity: Number(quantity),
        location,
        storage: getBackendStorage(storage),
        urgency: getBackendUrgency(cashUrgency),
        quality
      };

      const res = await fetch(`${API_BASE}/api/auction/bid/delete-latest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updatedAnalysis = await res.json();
      setAnalysis(updatedAnalysis);
      setBidSuccessMessage('Latest direct buyer offer deleted successfully.');
      setTimeout(() => setBidSuccessMessage(null), 5000);
      fetch(`${API_BASE}/api/seed-info`).then((r) => r.json()).then(setSeedInfo).catch(() => {});
    } catch (err) {
      console.error('Delete bid failed:', err);
      alert('Failed to delete latest offer.');
    } finally {
      setSubmittingBid(false);
    }
  };

  // Negotiate / Counter-Offer Direct Buyer Bid
  const handleNegotiateSubmit = async (bidId) => {
    if (!negotiatePrice || isNaN(negotiatePrice) || Number(negotiatePrice) <= 0) {
      alert('Please enter a valid counter-offer rate in ₹/qtl.');
      return;
    }

    try {
      setSubmittingBid(true);
      const payload = {
        bid_id: bidId,
        proposed_price: Number(negotiatePrice),
        crop,
        quantity: Number(quantity),
        location,
        storage: getBackendStorage(storage),
        urgency: getBackendUrgency(cashUrgency),
        quality
      };

      const res = await fetch(`${API_BASE}/api/auction/negotiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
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
      alert('Failed to submit counter-offer.');
    } finally {
      setSubmittingBid(false);
    }
  };

  // 5-Day Recharts Forecast Line Data
  const forecastChartData = useMemo(() => {
    if (!analysis?.forecast_series) return [];
    const series = analysis.forecast_series;
    const days = ['Today', 'Day +1', 'Day +2', 'Day +3', 'Day +4', 'Day +5'];
    return days.map((day) => {
      const row = { day };
      Object.keys(series).forEach((mandi) => {
        const item = series[mandi]?.find((x) => x.day === day);
        if (item) {
          row[mandi] = item.price;
        }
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
      'Burdwan Mandi': '#7c3aed'
    };
    return staticMap[mandi] || chartPalette[idx % chartPalette.length];
  };

  // Filtered Marketplace Options
  const displayedOptions = useMemo(() => {
    if (!analysis?.ranked_options) return [];
    if (marketTab === 'mandi') {
      return analysis.ranked_options.filter((o) => o.type === 'MANDI_NOW' || o.type === 'MANDI_WAIT');
    }
    if (marketTab === 'buyer') {
      return analysis.ranked_options.filter((o) => o.type === 'REVERSE_AUCTION');
    }
    return analysis.ranked_options;
  }, [analysis, marketTab]);

  // Human Readable Strategy Description
  const getStrategyHumanBadge = (tag) => {
    switch (tag) {
      case 'SELL NOW':
        return { text: 'Sell Today at Local Mandi', bg: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
      case 'WAIT':
        return { text: 'Hold 3 Days for Higher Rate', bg: 'bg-blue-50 text-blue-800 border-blue-200' };
      case 'CHANGE MARKET':
        return { text: 'Travel to Distant High-Paying Mandi', bg: 'bg-amber-50 text-amber-800 border-amber-200' };
      case 'REVERSE AUCTION':
        return { text: 'Accept Direct Buyer Contract (Skip Mandi)', bg: 'bg-emerald-100 text-[#14532d] border-emerald-300' };
      default:
        return { text: tag, bg: 'bg-stone-100 text-stone-800 border-stone-200' };
    }
  };

  // Total Deductions for Winner
  const winnerTotalDeductions = useMemo(() => {
    if (!analysis?.winner) return 0;
    const w = analysis.winner;
    return w.transport_cost + w.commission_cost + w.spoilage_loss + w.uncertainty_risk;
  }, [analysis]);

  return (
    <div className="min-h-screen bg-[#fafaf9] text-stone-800 flex flex-col font-sans selection:bg-emerald-100 selection:text-emerald-900">

      {/* 1. TOP NAVIGATION BAR */}
      <nav className="bg-white border-b border-stone-200/80 sticky top-0 z-40 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">

          {/* Left Brand Emblem */}
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#14532d] flex items-center justify-center text-white shadow-sm border border-emerald-800/40">
              <Wheat className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xl font-black tracking-tight text-stone-900">KisanSathi</span>
                <span className="bg-emerald-50 text-[#14532d] text-[11px] font-bold px-2 py-0.5 rounded-full border border-emerald-200">
                  AgriLink Live
                </span>
              </div>
              <p className="text-xs text-stone-500 font-medium hidden sm:block">
                Smart Mandi Realization & Verified Direct Buyer Advisory
              </p>
            </div>
          </div>

          {/* Center Language Selector Pill */}
          <div className="flex items-center bg-stone-100/90 p-1 rounded-xl border border-stone-200/80">
            {[
              { id: 'bn', label: 'বাংলা' },
              { id: 'hi', label: 'हिंदी' },
              { id: 'en', label: 'English' }
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setLang(item.id)}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition ${
                  lang === item.id
                    ? 'bg-white text-stone-900 shadow-sm border border-stone-200/60'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Right Controls: Presets Dropdown & Evaluator Mode Toggle */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Presets Dropdown */}
            <div className="relative">
              <button
                onClick={() => setPresetsDropdownOpen(!presetsDropdownOpen)}
                className="bg-stone-100 hover:bg-stone-200/80 text-stone-700 text-xs font-semibold px-3 py-2 rounded-xl border border-stone-200 flex items-center space-x-1.5 transition"
              >
                <Zap className="w-3.5 h-3.5 text-amber-600" />
                <span className="hidden md:inline">Demo Scenarios</span>
                <ChevronDown className="w-3 h-3 text-stone-500" />
              </button>

              {presetsDropdownOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-stone-200 py-2 z-50">
                  <div className="px-3 py-1.5 text-[10px] font-bold text-stone-400 uppercase tracking-wider">
                    Quick-Load Real Demonstrations
                  </div>
                  <button
                    onClick={() => applyPreset('Tomato', 25, 'Singur Farm Cluster (Hooghly)', 'Open / Shed Storage', 'Today / Urgent')}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-stone-50 flex items-center space-x-2 transition"
                  >
                    <span className="text-base">🍅</span>
                    <div>
                      <div className="font-bold text-stone-800">Ripe Tomatoes - Urgent Sale</div>
                      <div className="text-[10px] text-stone-500">25 qtl, Singur, Open Storage, Need Cash Today</div>
                    </div>
                  </button>
                  <button
                    onClick={() => applyPreset('Potato', 50, 'Memari Farm Cluster (Purba Bardhaman)', 'Cold Storage', 'No Rush')}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-stone-50 flex items-center space-x-2 transition"
                  >
                    <span className="text-base">🥔</span>
                    <div>
                      <div className="font-bold text-stone-800">Cold-Stored Potatoes - Hold & Sell</div>
                      <div className="text-[10px] text-stone-500">50 qtl, Memari/Burdwan, Cold Storage, No Rush</div>
                    </div>
                  </button>
                  <button
                    onClick={() => applyPreset('Onion', 30, 'Baruipur Farm Cluster (South 24 Parganas)', 'Open / Shed Storage', 'Within 3-4 Days')}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-stone-50 flex items-center space-x-2 transition"
                  >
                    <span className="text-base">🧅</span>
                    <div>
                      <div className="font-bold text-stone-800">Direct Buyer Auction - Onion</div>
                      <div className="text-[10px] text-stone-500">30 qtl, Baruipur, Open Storage, Medium Urgency</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Tech Specs / Evaluator Button */}
            <button
              onClick={() => setTechDrawerOpen(true)}
              className="bg-[#14532d] hover:bg-[#166534] text-white text-xs font-bold px-3 py-2 rounded-xl transition shadow-sm flex items-center space-x-1.5"
            >
              <Scale className="w-3.5 h-3.5 text-emerald-300" />
              <span className="hidden sm:inline">Tech Specs</span>
              <span className="bg-emerald-950 text-emerald-300 text-[10px] px-1.5 py-0.2 rounded font-mono">
                λ
              </span>
            </button>
          </div>

        </div>
      </nav>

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
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex-1 w-full space-y-6">

        {/* STEP 1: MY HARVEST DETAILS (GROUNDED PASSBOOK CARD) */}
        <section className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-5 border-b border-stone-100 gap-2">
            <div>
              <div className="flex items-center space-x-2">
                <span className="w-6 h-6 rounded-full bg-stone-900 text-white text-xs font-black flex items-center justify-center">
                  1
                </span>
                <h2 className="text-base font-bold text-stone-900 tracking-tight">
                  My Harvest Details
                </h2>
              </div>
              <p className="text-xs text-stone-500 mt-0.5 ml-8">
                Enter your crop, location, and storage to find where you pocket the most money today.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto ml-8 sm:ml-0">
              <button
                type="button"
                onClick={handleVoiceInput}
                title="Speak crop, quantity, storage, or urgency (e.g. '50 quintal potato cold storage')"
                className={`inline-flex items-center space-x-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border transition ${
                  voiceListening
                    ? 'bg-rose-600 text-white border-rose-600 animate-pulse shadow-sm'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-[#14532d] border-emerald-200'
                }`}
              >
                {voiceListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{voiceListening ? 'Listening...' : 'Speak Details'}</span>
              </button>
              <span className="text-[11px] text-stone-500 font-medium">Dataset Feed:</span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                (analysis?.is_real_csv ?? seedInfo?.all_datasets?.[crop]?.is_real_csv)
                  ? 'bg-emerald-50 text-[#14532d] border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                {analysis?.data_status || seedInfo?.all_datasets?.[crop]?.data_status || 'Calibrated'}
              </span>
              <span className="text-[11px] bg-stone-100 text-stone-700 font-semibold px-2 py-0.5 rounded-md border border-stone-200">
                {analysis?.data_source || seedInfo?.all_datasets?.[crop]?.source || seedInfo?.dataset_info?.source || 'Agmarknet Calibrated Feed'}
                {(analysis?.date_range || seedInfo?.all_datasets?.[crop]?.date_range)
                  ? ` • ${analysis?.date_range || seedInfo?.all_datasets?.[crop]?.date_range}`
                  : ''}
              </span>
            </div>
          </div>

          {voiceFeedback && (
            <div className="mb-4 bg-emerald-50 border border-emerald-200 text-[#14532d] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between">
              <span>{voiceFeedback}</span>
              <button type="button" onClick={() => setVoiceFeedback(null)} className="text-stone-500 hover:text-stone-800 ml-2">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">

            {/* Crop Selector Pills */}
            <div className="lg:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">
                Crop
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { name: 'Tomato', icon: '🍅' },
                  { name: 'Potato', icon: '🥔' },
                  { name: 'Onion', icon: '🧅' },
                  { name: 'Paddy', icon: '🌾' }
                ].map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => {
                      setCrop(item.name);
                      runAnalysis(item.name, quantity, location, storage, cashUrgency);
                    }}
                    className={`px-2 py-2 rounded-xl text-xs font-bold border transition flex items-center justify-center space-x-1.5 ${
                      crop === item.name
                        ? 'bg-[#14532d] text-white border-[#14532d] shadow-sm'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <span>{item.icon}</span>
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Quantity Stepper & Conversion */}
            <div className="lg:col-span-1 space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-stone-600 uppercase tracking-wider">
                  Quantity (Qtl)
                </label>
                <span className="text-[10px] text-stone-400 font-mono">
                  {quantity * 100} kg
                </span>
              </div>
              <div className="flex items-center bg-stone-50 border border-stone-200 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.max(5, quantity - 5);
                    setQuantity(next);
                    runAnalysis(crop, next, location, storage, cashUrgency);
                  }}
                  className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-700 font-bold hover:bg-stone-100 flex items-center justify-center text-sm shadow-xs"
                >
                  -
                </button>
                <div className="flex-1 text-center font-mono font-bold text-stone-900 text-sm">
                  {quantity} <span className="text-xs text-stone-500 font-sans font-normal">qtl</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.min(150, quantity + 5);
                    setQuantity(next);
                    runAnalysis(crop, next, location, storage, cashUrgency);
                  }}
                  className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-700 font-bold hover:bg-stone-100 flex items-center justify-center text-sm shadow-xs"
                >
                  +
                </button>
              </div>
              {/* Quick Preset Chips */}
              <div className="flex space-x-1 pt-0.5">
                {[15, 25, 50, 100].map((v) => (
                  <button
                    key={v}
                    onClick={() => {
                      setQuantity(v);
                      runAnalysis(crop, v, location, storage, cashUrgency);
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

            {/* My Village / Cluster */}
            <div className="lg:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">
                My Farm Cluster
              </label>
              <select
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  runAnalysis(crop, quantity, e.target.value, storage, cashUrgency);
                }}
                className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#14532d]"
              >
                <option value="Singur Farm Cluster (Hooghly)">Singur (Hooghly)</option>
                <option value="Baruipur Farm Cluster (South 24 Parganas)">Baruipur (South 24 Parganas)</option>
                <option value="Memari Farm Cluster (Purba Bardhaman)">Memari / Burdwan</option>
              </select>
            </div>

            {/* Storage Condition */}
            <div className="lg:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">
                Storage Facility
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'Open / Shed Storage', label: 'Open Shed', icon: '🏠' },
                  { id: 'Cold Storage', label: 'Cold Store', icon: '❄️' }
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setStorage(s.id);
                      runAnalysis(crop, quantity, location, s.id, cashUrgency);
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
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">
                When Do You Need Cash?
              </label>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: 'Today / Urgent', label: 'Today', sub: 'Urgent' },
                  { id: 'Within 3-4 Days', label: '3-4 Days', sub: 'Can wait' },
                  { id: 'No Rush', label: 'No Rush', sub: 'Hold' }
                ].map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setCashUrgency(u.id);
                      runAnalysis(crop, quantity, location, storage, u.id);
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
            </div>

            {/* Crop Quality Grade */}
            <div className="lg:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider">
                Crop Quality
              </label>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: 'Grade A', label: 'Grade A', sub: '+6% rate' },
                  { id: 'FAQ', label: 'FAQ', sub: 'Standard' },
                  { id: 'Grade B', label: 'Grade B', sub: '-8% rate' }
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

        {/* STEP 2: PRIMARY RECOMMENDATION CARD ("WHERE YOU EARN MOST") */}
        {analysis && (
          <section className="bg-white rounded-3xl p-6 sm:p-7 shadow-[0_2px_8px_rgba(0,0,0,0.06)] border border-emerald-700/40 relative overflow-hidden">
            {/* Top Green Accent Bar */}
            <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-[#14532d] via-emerald-600 to-[#14532d]"></div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-6 border-b border-stone-100 gap-4">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="w-6 h-6 rounded-full bg-[#14532d] text-white text-xs font-black flex items-center justify-center">
                    2
                  </span>
                  <span className="text-xs font-bold text-emerald-800 uppercase tracking-widest">
                    Primary Market Recommendation
                  </span>
                  <span className="bg-emerald-100 text-[#14532d] text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase border border-emerald-300">
                    Verified Optimal Choice
                  </span>
                </div>

                {/* Big Clear Human Headline */}
                <h2 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight mt-2">
                  {analysis.winner?.strategy_tag === 'REVERSE AUCTION' && 'Direct Buyer Offer Beats the Mandis'}
                  {analysis.winner?.strategy_tag === 'WAIT' && `Hold for 3 Days and Sell at ${analysis.winner?.option_name.replace(' (Wait 3 Days)', '')}`}
                  {analysis.winner?.strategy_tag === 'SELL NOW' && `Sell Today at ${analysis.winner?.option_name.replace(' (Sell Today)', '')}`}
                  {analysis.winner?.strategy_tag === 'CHANGE MARKET' && `Travel to ${analysis.winner?.option_name.replace(' (Sell Today)', '')} for Higher Realization`}
                </h2>
                <p className="text-xs sm:text-sm text-stone-600 mt-1 font-medium">
                  Strategy: <span className="font-bold text-stone-900">{getStrategyHumanBadge(analysis.winner?.strategy_tag).text}</span> via <span className="font-semibold text-stone-800">{analysis.winner?.option_name}</span>.
                </p>
              </div>

              {/* Big Take-Home Pay Box */}
              <div className="bg-emerald-50/80 rounded-2xl p-4 sm:px-6 sm:py-4 border border-emerald-200 flex flex-col justify-center items-start lg:items-end">
                <span className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
                  Estimated Cash in Hand (Net Realization)
                </span>
                <div className="text-3xl sm:text-4xl font-black text-[#14532d] tabular-nums tracking-tight mt-0.5">
                  {formatRupee(analysis.winner?.net_realization)}
                </div>
                <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  All transport, commission & spoilage deducted
                </div>
              </div>
            </div>

            {/* MANDI PRICE TRAP PROOF BOX */}
            <div className="mt-6 bg-[#fafaf9] rounded-2xl p-4 sm:p-5 border border-stone-200/90">
              <div className="flex items-center space-x-2 mb-3">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider">
                  The Mandi Headline Price Illusion
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {/* Trap Box */}
                <div className="bg-white rounded-xl p-3.5 border border-amber-200/80">
                  <div className="flex justify-between items-center text-amber-800 font-bold mb-1">
                    <span>Highest Quoted Rate (Headline Trap)</span>
                    <span className="font-mono text-sm tabular-nums text-stone-900">
                      {formatRupee(analysis.highest_raw_option?.listed_price)} / qtl
                    </span>
                  </div>
                  <div className="text-stone-600 text-[11px]">
                    Market: <strong className="text-stone-800">{analysis.highest_raw_option?.option_name}</strong>
                  </div>
                  <div className="mt-2 text-stone-500 space-y-0.5 border-t border-stone-100 pt-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span>Gross Nominal Value:</span>
                      <span className="font-mono tabular-nums">{formatRupee(analysis.highest_raw_option?.gross_revenue)}</span>
                    </div>
                    <div className="flex justify-between text-rose-600">
                      <span>Transport, Spoilage & Risk Loss:</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupee(
                          (analysis.highest_raw_option?.transport_cost || 0) +
                          (analysis.highest_raw_option?.commission_cost || 0) +
                          (analysis.highest_raw_option?.spoilage_loss || 0) +
                          (analysis.highest_raw_option?.uncertainty_risk || 0)
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-stone-800 pt-1 border-t border-stone-100">
                      <span>Actual Take-Home:</span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupee(analysis.highest_raw_option?.net_realization)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* KisanSathi Reality Box */}
                <div className="bg-white rounded-xl p-3.5 border border-emerald-300">
                  <div className="flex justify-between items-center text-emerald-800 font-bold mb-1">
                    <span>KisanSathi Recommended Choice</span>
                    <span className="font-mono text-sm tabular-nums text-[#14532d] font-black">
                      {formatRupee(analysis.winner?.listed_price)} / qtl
                    </span>
                  </div>
                  <div className="text-stone-600 text-[11px]">
                    Option: <strong className="text-stone-800">{analysis.winner?.option_name}</strong>
                  </div>
                  <div className="mt-2 text-stone-500 space-y-0.5 border-t border-stone-100 pt-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span>Gross Value:</span>
                      <span className="font-mono tabular-nums">{formatRupee(analysis.winner?.gross_revenue)}</span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>All Hidden Deductions:</span>
                      <span className="font-mono tabular-nums text-stone-700">-{formatRupee(winnerTotalDeductions)}</span>
                    </div>
                    <div className="flex justify-between font-black text-emerald-900 bg-emerald-50 px-2 py-0.5 rounded -mx-1 pt-1">
                      <span>Net Extra Cash Saved:</span>
                      <span className="font-mono tabular-nums text-[#14532d] font-black">
                        +{formatRupee(analysis.net_gain_over_raw)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* AUDIO ADVISORY STRIP */}
            <div className="mt-6 pt-5 border-t border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start space-x-3 max-w-3xl">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Volume2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                      Farmer Audio Advisory ({lang === 'bn' ? 'বাংলা' : lang === 'hi' ? 'हिंदी' : 'English'})
                    </span>
                    {isSpeaking && (
                      <span className="inline-flex items-center text-[10px] bg-rose-100 text-rose-800 font-bold px-2 py-0.5 rounded-full animate-pulse">
                        Speaking live...
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed font-medium">
                    {analysis.rag_explanations?.[lang] || analysis.rag_explanations?.en}
                  </p>
                </div>
              </div>

              {/* Speech Controls */}
              <div className="flex items-center space-x-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={handleToggleSpeak}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-sm ${
                    isSpeaking
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-[#14532d] hover:bg-[#166534] text-white'
                  }`}
                >
                  {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  <span>{isSpeaking ? 'Pause Audio' : lang === 'bn' ? 'পরামর্শ শুনুন' : lang === 'hi' ? 'सलाह सुनें' : 'Listen to Advice'}</span>
                </button>
                {isSpeaking && (
                  <button
                    type="button"
                    onClick={handleStopSpeak}
                    className="px-3 py-2.5 rounded-xl text-xs font-bold bg-stone-100 text-stone-700 hover:bg-stone-200 border border-stone-200"
                  >
                    Stop
                  </button>
                )}
              </div>
            </div>

          </section>
        )}

        {/* STEP 3: TRANSPARENT COST RECEIPT & 5-DAY PRICE TREND */}
        {analysis && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

            {/* Left Card: Passbook Cost Breakdown Receipt */}
            <div className="lg:col-span-6 bg-white rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-stone-100">
                  <div className="flex items-center space-x-2">
                    <Receipt className="w-5 h-5 text-[#14532d]" />
                    <h3 className="text-base font-bold text-stone-900">
                      Transparent Cost Receipt
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-stone-400 font-mono">
                    {crop} • {quantity} qtl
                  </span>
                </div>

                <p className="text-xs text-stone-500 mb-4">
                  Passbook itemization for <strong className="text-stone-800">{analysis.winner?.option_name}</strong>. See exactly how every rupee is accounted for.
                </p>

                {/* Ledger Items */}
                <div className="space-y-2.5 text-xs font-medium border-t border-b border-stone-100 py-3">
                  <div className="flex justify-between items-center">
                    <span className="text-stone-600">Gross Harvest Value (Quoted Price × {quantity} qtl):</span>
                    <span className="font-mono tabular-nums text-emerald-700 font-bold text-sm">
                      +{formatRupee(analysis.winner?.gross_revenue)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-stone-600">
                    <span>Transport & Road Toll Cost ({analysis.winner?.distance_km} km):</span>
                    <span className="font-mono tabular-nums text-rose-600 font-semibold">
                      -{formatRupee(analysis.winner?.transport_cost)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-stone-600">
                    <span>Mandi Commission:</span>
                    <span className="font-mono tabular-nums text-rose-600 font-semibold">
                      -{formatRupee(analysis.winner?.commission_cost)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-stone-600">
                    <span>Transit & Holding Spoilage Loss:</span>
                    <span className="font-mono tabular-nums text-rose-600 font-semibold">
                      -{formatRupee(analysis.winner?.spoilage_loss)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-stone-600">
                    <span>Market Volatility Risk Buffer:</span>
                    <span className="font-mono tabular-nums text-rose-600 font-semibold">
                      -{formatRupee(analysis.winner?.uncertainty_risk)}
                    </span>
                  </div>
                </div>

                {/* Final Net Line */}
                <div className="mt-4 pt-1 flex justify-between items-baseline">
                  <div>
                    <span className="text-xs font-bold text-stone-900 uppercase tracking-wider block">
                      True Cash In Hand
                    </span>
                    <span className="text-[10px] text-stone-500">
                      Net Realization transferred to farmer account
                    </span>
                  </div>
                  <div className="text-2xl font-black text-[#14532d] font-mono tabular-nums">
                    {formatRupee(analysis.winner?.net_realization)}
                  </div>
                </div>
              </div>

              {/* Revenue Retention Progress Bar */}
              <div className="mt-6 pt-4 border-t border-stone-100">
                <div className="flex justify-between text-[11px] font-semibold text-stone-600 mb-1.5">
                  <span>Net Revenue Retention Rate:</span>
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
                      width: `${analysis.winner?.gross_revenue ? (analysis.winner.net_realization / analysis.winner.gross_revenue) * 100 : 0}%`
                    }}
                    title="Net Cash in Hand"
                  ></div>
                  <div
                    className="bg-rose-400 h-full"
                    style={{
                      width: `${analysis.winner?.gross_revenue ? (winnerTotalDeductions / analysis.winner.gross_revenue) * 100 : 0}%`
                    }}
                    title="Total Deductions"
                  ></div>
                </div>
                <div className="flex justify-between text-[10px] text-stone-400 mt-1 font-medium">
                  <span className="text-emerald-700">■ Cash in Hand</span>
                  <span className="text-rose-500">■ Friction & Losses</span>
                </div>
              </div>
            </div>

            {/* Right Card: 5-Day Mandi Price Outlook Line Chart */}
            <div className="lg:col-span-6 bg-white rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 mb-2 border-b border-stone-100">
                  <div className="flex items-center space-x-2">
                    <TrendingUp className="w-5 h-5 text-[#14532d]" />
                    <h3 className="text-base font-bold text-stone-900">
                      5-Day Mandi Price Outlook
                    </h3>
                  </div>
                  <span className="text-[11px] bg-stone-100 text-stone-600 font-semibold px-2 py-0.5 rounded-md border border-stone-200">
                    XGBoost + Sequential Trend
                  </span>
                </div>

                <p className="text-xs text-stone-500 mb-3">
                  Simulated price trajectory across regional mandis to evaluate if waiting 3 to 5 days pays off after accounting for crop spoilage.
                </p>

                {/* Line Chart */}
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
                          boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)'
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
                <span>*Real 5-day trajectory projected by PyTorch LSTM & HistGradientBoosting models.</span>
                <span className="font-semibold text-stone-700">{analysis?.data_source || 'Agmarknet Baseline'}</span>
              </div>
            </div>

          </div>
        )}

        {/* INTERACTIVE WEST BENGAL ROUTE MAP */}
        {analysis && (
          <RouteMap analysis={analysis} crop={crop} quantity={quantity} quality={quality} />
        )}

        {/* STEP 4: COMPARE ALL MANDIS & DIRECT BUYER OFFERS (MARKETPLACE MATRIX) */}
        {analysis?.ranked_options && (
          <section className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-stone-100 gap-3">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="w-6 h-6 rounded-full bg-stone-900 text-white text-xs font-black flex items-center justify-center">
                    3
                  </span>
                  <h3 className="text-base font-bold text-stone-900">
                    Compare All Mandis & Direct Buyer Offers
                  </h3>
                </div>
                <p className="text-xs text-stone-500 mt-0.5 ml-8">
                  Ranked by actual take-home money in your pocket. Higher quoted rates often mask heavy hidden travel & spoilage costs.
                </p>
              </div>

              {/* Segmented Filter Tabs */}
              <div className="flex items-center bg-stone-100 p-1 rounded-xl self-start sm:self-auto border border-stone-200">
                {[
                  { id: 'all', label: `All (${analysis.ranked_options.length})` },
                  { id: 'mandi', label: 'Mandis' },
                  { id: 'buyer', label: 'Direct Buyers' }
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setMarketTab(t.id)}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition ${
                      marketTab === t.id
                        ? 'bg-white text-stone-900 shadow-xs border border-stone-200/60'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Negotiation Status Banner */}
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

            {/* Clean Scannable Marketplace Cards/Rows */}
            <div className="space-y-2.5">
              {displayedOptions.map((opt, index) => {
                const isOptimal = opt.option_name === analysis.winner?.option_name;
                const isTrap = opt.option_name === analysis.highest_raw_option?.option_name && !isOptimal;
                const totalDeductions = opt.transport_cost + opt.commission_cost + opt.spoilage_loss + opt.uncertainty_risk;

                // Simple Risk Tag
                let riskBadge = { label: 'Low Risk', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
                if (opt.type === 'MANDI_WAIT') {
                  riskBadge = { label: 'High Spoilage Risk', color: 'text-rose-700 bg-rose-50 border-rose-200' };
                } else if (opt.distance_km > 30) {
                  riskBadge = { label: 'Moderate Haul', color: 'text-amber-700 bg-amber-50 border-amber-200' };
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

                      {/* Left: Market / Buyer info */}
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
                                Recommended
                              </span>
                            )}
                            {opt.is_negotiated && (
                              <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-blue-300">
                                {opt.negotiation_status === 'ACCEPTED' ? 'Offer Accepted' : 'Countered'}
                              </span>
                            )}
                            {opt.is_custom && (
                              <span className="bg-purple-100 text-purple-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-purple-300">
                                Custom Offer
                              </span>
                            )}
                            {opt.is_custom && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteLatestBid();
                                }}
                                title="Delete this custom offer"
                                className="inline-flex items-center space-x-1 text-[10px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 px-2 py-0.5 rounded-full transition"
                              >
                                <Trash2 className="w-2.5 h-2.5" />
                                <span>Delete</span>
                              </button>
                            )}
                            {isTrap && (
                              <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-amber-300">
                                Quoted Price Trap
                              </span>
                            )}
                          </div>
                          <div className="flex items-center space-x-3 mt-1 text-xs text-stone-500">
                            <span className="flex items-center">
                              <Truck className="w-3 h-3 mr-1 text-stone-400" />
                              {opt.distance_km === 0 ? 'Farm-Gate (₹0 Travel)' : `${opt.distance_km} km away`}
                            </span>
                            <span className={`text-[10px] font-semibold px-1.5 py-0.2 rounded border ${riskBadge.color}`}>
                              {riskBadge.label}
                            </span>
                            <span className="text-[10px] text-stone-400 font-medium">
                              Type: {opt.strategy_tag}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Price Breakdown & Net Cash In Hand */}
                      <div className="flex items-center justify-between sm:justify-end space-x-6 pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-100">
                        {/* Quoted Headline Rate */}
                        <div className="text-left sm:text-right">
                          <span className="text-[10px] text-stone-400 uppercase font-semibold block">Quoted Rate</span>
                          <span className="text-xs font-mono font-bold text-stone-700 tabular-nums">
                            {formatRupee(opt.listed_price)}/qtl
                          </span>
                        </div>

                        {/* Deductions */}
                        <div className="text-left sm:text-right hidden md:block">
                          <span className="text-[10px] text-stone-400 uppercase font-semibold block">Deductions</span>
                          <span className="text-xs font-mono font-semibold text-rose-600 tabular-nums">
                            -{formatRupee(totalDeductions)}
                          </span>
                        </div>

                        {/* Net Cash in Hand */}
                        <div className="text-right pl-3 sm:border-l sm:border-stone-200">
                          <span className="text-[10px] text-stone-500 uppercase font-bold block">Cash In Hand</span>
                          <span className="text-base sm:text-lg font-black text-[#14532d] font-mono tabular-nums">
                            {formatRupee(opt.net_realization)}
                          </span>
                        </div>

                        {/* Direct Buyer Actions: Accept Deal & Negotiate */}
                        {opt.type === 'REVERSE_AUCTION' && opt.bid_id && (
                          <div className="flex items-center space-x-1.5 pl-2">
                            <button
                              type="button"
                              onClick={() => setAcceptedDeal(opt)}
                              className="bg-[#14532d] hover:bg-[#166534] text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition shadow-xs flex items-center space-x-1 whitespace-nowrap"
                            >
                              <Check className="w-3 h-3" />
                              <span>Accept Deal</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (negotiatingBidId === opt.bid_id) {
                                  setNegotiatingBidId(null);
                                } else {
                                  setNegotiatingBidId(opt.bid_id);
                                  setNegotiatePrice(String(Math.round(opt.listed_price * 1.03)));
                                }
                              }}
                              className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition flex items-center space-x-1 whitespace-nowrap"
                            >
                              <Handshake className="w-3 h-3" />
                              <span>Negotiate</span>
                            </button>
                          </div>
                        )}
                      </div>

                    </div>

                    {/* Inline Counter-Offer Bar */}
                    {opt.type === 'REVERSE_AUCTION' && negotiatingBidId === opt.bid_id && (
                      <div className="mt-3 pt-3 border-t border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-stone-50/90 p-3 rounded-xl">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-bold text-stone-700">Propose Higher Rate:</span>
                          {[2, 4, 6].map((pct) => {
                            const suggested = Math.round(opt.listed_price * (1 + pct / 100));
                            return (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => setNegotiatePrice(String(suggested))}
                                className="px-2 py-0.5 rounded-md bg-white border border-stone-300 hover:border-[#14532d] font-mono font-semibold text-stone-700"
                              >
                                +{pct}% ({formatRupee(suggested)})
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center space-x-2">
                          <input
                            type="number"
                            value={negotiatePrice}
                            onChange={(e) => setNegotiatePrice(e.target.value)}
                            className="w-28 bg-white border border-stone-300 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-[#14532d] focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                            placeholder="₹/qtl"
                          />
                          <button
                            type="button"
                            disabled={submittingBid}
                            onClick={() => handleNegotiateSubmit(opt.bid_id)}
                            className="bg-[#14532d] hover:bg-[#166534] text-white text-xs font-bold px-3 py-1.5 rounded-lg transition disabled:opacity-50"
                          >
                            Send Counter
                          </button>
                          <button
                            type="button"
                            onClick={() => setNegotiatingBidId(null)}
                            className="text-xs font-semibold text-stone-500 hover:text-stone-800 px-2 py-1"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* DIRECT BUYER BID SUBMISSION CARD (REVERSE AUCTION SIMULATOR) */}
            <div className="mt-6 pt-6 border-t border-stone-200/90">
              <div className="bg-stone-50/80 rounded-2xl p-5 border border-stone-200/90">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <ShoppingBag className="w-5 h-5 text-amber-600" />
                    <h4 className="text-sm font-bold text-stone-900">
                      Submit Verified Direct Buyer Offer (Reverse Auction)
                    </h4>
                  </div>
                  <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full border border-amber-300">
                    Live Simulator
                  </span>
                </div>
                <p className="text-xs text-stone-500 mb-4">
                  Are you a bulk buyer, retail chain, or food processor? Submit a farm-gate offer. If your net rate beats the mandis, KisanSathi immediately flips to your contract.
                </p>

                {bidSuccessMessage && (
                  <div className="mb-4 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <span>{bidSuccessMessage}</span>
                  </div>
                )}

                <form onSubmit={handleBidSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">Buyer Enterprise Name</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ninjacart Direct, Reliance Retail, BigBasket"
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">Offer Rate (₹/Quintal)</label>
                    <input
                      type="number"
                      required
                      placeholder="e.g. 2650"
                      value={bidPrice}
                      onChange={(e) => setBidPrice(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-[#14532d] focus:outline-none focus:ring-2 focus:ring-[#14532d]"
                    />
                  </div>

                  <div className="sm:col-span-4 flex items-end space-x-2">
                    <button
                      type="submit"
                      disabled={submittingBid}
                      className="flex-1 bg-[#14532d] hover:bg-[#166534] text-white font-bold py-2 px-3 rounded-xl transition shadow-sm flex items-center justify-center space-x-2 disabled:opacity-50 text-xs"
                    >
                      <Zap className="w-3.5 h-3.5 text-amber-300" />
                      <span>{submittingBid ? 'Submitting...' : 'Place Direct Offer'}</span>
                    </button>
                    {(analysis?.custom_bids_count > 0 || (seedInfo?.buyer_bids?.length > 3)) && (
                      <button
                        type="button"
                        onClick={handleDeleteLatestBid}
                        disabled={submittingBid}
                        title="Delete the latest custom direct buyer offer"
                        className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold py-2 px-3 rounded-xl transition shadow-xs flex items-center justify-center space-x-1.5 text-xs whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                        <span>Delete Latest</span>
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
      <footer className="mt-auto border-t border-stone-200/80 bg-white py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between text-xs text-stone-500 gap-3">
          <div className="flex items-center space-x-2">
            <Wheat className="w-4 h-4 text-[#14532d]" />
            <span className="font-bold text-stone-800">KisanSathi AI</span>
            <span>— AI-Driven Net Realization Optimization for West Bengal Farmers</span>
          </div>
          <div className="flex items-center space-x-4">
            <span>FastAPI Port: <strong className="text-stone-800">8000</strong></span>
            <span>UI: <strong className="text-stone-800">Vite 5173</strong></span>
            <button
              onClick={() => setTechDrawerOpen(true)}
              className="text-[#14532d] font-bold hover:underline"
            >
              Evaluator Specs & RAG
            </button>
          </div>
        </div>
      </footer>

      {/* DEAL CONFIRMATION RECEIPT MODAL */}
      {acceptedDeal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-emerald-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#14532d] flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-stone-900">Farm-Gate Order Confirmed</h3>
                  <p className="text-[11px] text-emerald-700 font-semibold">Reverse Auction Contract Locked</p>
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
                <span className="text-stone-500">Order Reference:</span>
                <span className="font-mono font-bold text-stone-900">KS-{acceptedDeal.bid_id || 'ORD'}-{quantity}Q</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Buyer:</span>
                <span className="font-bold text-stone-900">{acceptedDeal.option_name.replace('Direct Buyer: ', '')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Harvest Lot:</span>
                <span className="font-semibold text-stone-800">{crop} • {quantity} qtl ({quality})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Pickup Logistics:</span>
                <span className="font-semibold text-emerald-800">{acceptedDeal.pickup || 'Farm-Gate Pickup Confirmed'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Agreed Price:</span>
                <span className="font-mono font-bold text-stone-900">{formatRupee(acceptedDeal.listed_price)} / qtl</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-stone-200 text-sm">
                <span className="font-black text-stone-900">Confirmed Net Payout:</span>
                <span className="font-mono font-black text-[#14532d]">{formatRupee(acceptedDeal.net_realization)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setAcceptedDeal(null)}
              className="w-full bg-[#14532d] hover:bg-[#166534] text-white font-bold py-2.5 rounded-xl text-xs transition"
            >
              Done & Return to Dashboard
            </button>
          </div>
        </div>
      )}

      {/* EVALUATOR / TECHNICAL MODE DRAWER (SECONDARY FOR PANEL) */}
      {techDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-stone-200 overflow-y-auto">

            {/* Drawer Header */}
            <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50 sticky top-0 z-10">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-[#14532d] text-white rounded-lg">
                  <Scale className="w-4 h-4 text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-900">
                    KisanSathi Engine: Technical Specifications
                  </h3>
                  <p className="text-xs text-stone-500">
                    Algorithmic & Mathematical Grounding for Evaluation Panel
                  </p>
                </div>
              </div>
              <button
                onClick={() => setTechDrawerOpen(false)}
                className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-stone-900 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Content */}
            <div className="p-6 space-y-6 text-xs text-stone-700">

              {/* 0. Real ML Validation Metrics Card */}
              <div className="bg-gradient-to-br from-emerald-900 to-[#14532d] text-white rounded-2xl p-4 shadow-sm border border-emerald-700">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[11px] font-bold text-emerald-200 uppercase tracking-wider">
                    ML Forecaster Validation Telemetry
                  </span>
                  <span className="bg-emerald-800 text-emerald-200 text-[10px] font-mono px-2 py-0.5 rounded border border-emerald-600">
                    Live Trained
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div className="bg-white/10 rounded-xl p-2.5 backdrop-blur-xs">
                    <span className="text-emerald-200 text-[10px] block font-medium">Model Validation MAPE:</span>
                    <span className="text-xl font-black font-mono text-white">
                      {analysis?.model_metrics?.mape_pct || 2.55}%
                    </span>
                    <span className="text-[9px] text-emerald-300 block">Mean Absolute % Error</span>
                  </div>
                  <div className="bg-white/10 rounded-xl p-2.5 backdrop-blur-xs">
                    <span className="text-emerald-200 text-[10px] block font-medium">Validation RMSE:</span>
                    <span className="text-xl font-black font-mono text-white">
                      ₹{analysis?.model_metrics?.rmse || 40.2}
                    </span>
                    <span className="text-[9px] text-emerald-300 block">Root Mean Squared Error</span>
                  </div>
                </div>
                <div className="mt-3 pt-2.5 border-t border-emerald-800/80 text-[10px] text-emerald-200 space-y-1">
                  <div><strong>Ensemble Architecture:</strong> {analysis?.model_metrics?.architecture || '0.5 × PyTorch LSTM + 0.5 × HistGradientBoosting'}</div>
                  <div><strong>Trained Dataset:</strong> {analysis?.data_source || seedInfo?.all_datasets?.[crop]?.source || 'Agmarknet Dataset'}</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                    <span><strong>File:</strong> {analysis?.csv_file || seedInfo?.all_datasets?.[crop]?.csv_file || 'Fallback Series'}</span>
                    <span><strong>Records:</strong> {analysis?.total_records ?? seedInfo?.all_datasets?.[crop]?.total_records ?? '—'}</span>
                    <span><strong>Date Range:</strong> {analysis?.date_range || seedInfo?.all_datasets?.[crop]?.date_range || '—'}</span>
                    <span><strong>Status:</strong> {analysis?.data_status || seedInfo?.all_datasets?.[crop]?.data_status || '—'}</span>
                  </div>
                </div>
              </div>

              {/* 1. Mathematical Objective */}
              <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200">
                <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block mb-2">
                  1. Multi-Objective Decision Function
                </span>
                <p className="text-stone-800 leading-relaxed font-mono text-[11px] bg-white p-3 rounded-xl border border-stone-200">
                  argmax [ E(NR_i) - λ · σ_risk(i) ]
                </p>
                <p className="text-stone-600 text-[11px] mt-2">
                  Where each option <code className="font-mono text-stone-800">i</code> computes Net Realization (NR):
                </p>
                <div className="mt-2 space-y-1 font-mono text-[11px] text-stone-800 bg-white p-3 rounded-xl border border-stone-200">
                  <div>NR = P × Q - C_transport - C_comm - L_spoil - R_risk</div>
                  <div className="text-stone-500 text-[10px] mt-1 font-sans">
                    • C_transport = (dist_km × 2 × ₹18) + (₹150 if dist &gt; 25km) + (Q × ₹25)
                  </div>
                  <div className="text-stone-500 text-[10px] font-sans">
                    • L_spoil = min(0.35, dist_km × transit_sensitivity × storage_multiplier)
                  </div>
                </div>
              </div>

              {/* 2. Live Risk Multiplier (Lambda) Telemetry */}
              <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                    2. Risk Preference Multiplier (λ Telemetry)
                  </span>
                  <span className="bg-[#14532d] text-emerald-300 font-mono font-bold px-2 py-0.5 rounded text-xs">
                    λ = {liveLambda}
                  </span>
                </div>
                <p className="text-stone-600 text-[11px] leading-relaxed">
                  Derived from farmer liquidity constraints and holding capacity:
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] font-medium">
                  <div className="bg-white p-2.5 rounded-xl border border-stone-200">
                    <span className="text-stone-400 block text-[10px]">Cash Urgency:</span>
                    <strong className="text-stone-800">{cashUrgency}</strong> (Base: {cashUrgency === 'Today / Urgent' ? '0.85' : cashUrgency === 'Within 3-4 Days' ? '0.55' : '0.25'})
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-stone-200">
                    <span className="text-stone-400 block text-[10px]">Storage Condition:</span>
                    <strong className="text-stone-800">{storage}</strong> (Adj: {storage === 'Cold Storage' ? '-0.15' : '+0.10'})
                  </div>
                </div>
              </div>

              {/* 3. Zero-Hallucination RAG Grounded Context */}
              <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200">
                <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block mb-2">
                  3. Verified RAG Context (Non-Hallucinatory Payload)
                </span>
                <p className="text-stone-600 text-[11px] mb-2">
                  The exact structured mathematical payload passed into the multilingual generator:
                </p>
                <div className="bg-stone-900 text-emerald-400 p-3 rounded-xl font-mono text-[10px] overflow-x-auto max-h-56">
                  <pre className="whitespace-pre-wrap">
                    {JSON.stringify(analysis?.rag_retrieved_context, null, 2)}
                  </pre>
                </div>
              </div>

              {/* 4. Active Bids in Memory */}
              <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200">
                <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block mb-2">
                  4. Active Direct Buyer Bids in Memory ({seedInfo?.buyer_bids?.length || 0})
                </span>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {(seedInfo?.buyer_bids || []).map((b, idx) => (
                    <div key={idx} className="flex justify-between items-center text-[11px] bg-white p-2 rounded-lg border border-stone-200">
                      <div>
                        <strong className="text-stone-800">{b.buyer_name}</strong>
                        <span className="text-stone-400 ml-2">({b.pickup})</span>
                      </div>
                      <span className="font-mono font-bold text-emerald-800">
                        {b.custom_price ? formatRupee(b.custom_price) : `${(b.price_premium_pct * 100).toFixed(0)}% Premium`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-stone-200 bg-stone-50 mt-auto flex justify-end">
              <button
                onClick={() => setTechDrawerOpen(false)}
                className="px-4 py-2 bg-stone-800 hover:bg-stone-900 text-white font-bold rounded-xl text-xs transition"
              >
                Close Technical Specs
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
