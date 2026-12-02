import React, { useState, useEffect, useRef, useMemo } from 'react';
import { X, ExternalLink, FileText, TrendingUp, Calendar, Tag, RefreshCw, BarChart2, Newspaper, FileSpreadsheet, AlertCircle, Save, Check, Volume2, Square, Play, Edit3, Trash2, List, MessageSquare } from 'lucide-react';
import { Stock, Category, StockMemo } from '../types';
import { Language, i18n } from '../i18n';
import { Theme } from '../App';
import { openExternalWindow } from '../lib/windowUtils';
import { getPriceLimit } from '../lib/priceLimitUtils';
import { getStockUrls, getCurrencySymbol, isUsStockCode } from '../lib/stockUtils';

interface Props {
  stock: Stock | null;
  category?: Category;
  onClose: () => void;
  onUpdateStock: (id: string, updates: Partial<Stock>) => void;
  onRefreshPrice?: (code: string) => Promise<void>;
  isRefreshingPrice?: boolean;
  language: Language;
  theme: Theme;
  priceColor: string;
  limitFontSize?: number;
  memoFontSize?: number;
  onMemoFontSizeChange?: (size: number) => void;
}

export default function StockDetailModal({
  stock,
  category,
  onClose,
  onUpdateStock,
  onRefreshPrice,
  isRefreshingPrice,
  language,
  theme,
  priceColor,
  limitFontSize = 11,
  memoFontSize: memoFontSizeProp,
  onMemoFontSizeChange
}: Props) {
  const t = i18n[language];
  const [memoText, setMemoText] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [descText, setDescText] = useState('');
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [history, setHistory] = useState<number[]>([]);
  
  // BWP (買値) state
  const [bwp, setBwp] = useState<{ price: string; comment?: string; setAt?: string } | null>(null);
  const [isEditingBwp, setIsEditingBwp] = useState(false);
  const [bwpPriceInput, setBwpPriceInput] = useState('');
  const [bwpDateInput, setBwpDateInput] = useState('');

  // Memo view mode: 'preview' (段落再生) or 'edit' (テキスト編集)
  const [memoViewMode, setMemoViewMode] = useState<'preview' | 'edit'>('preview');

  const [localMemoFontSize, setLocalMemoFontSize] = useState<number>(() => {
    const saved = localStorage.getItem('KNAV_DETAIL_FONT_SIZE');
    return saved ? parseInt(saved, 10) : 14;
  });

  const memoFontSize = memoFontSizeProp !== undefined ? memoFontSizeProp : localMemoFontSize;
  const setMemoFontSize = (valOrFn: number | ((prev: number) => number)) => {
    const nextVal = typeof valOrFn === 'function' ? valOrFn(memoFontSize) : valOrFn;
    const clamped = Math.min(24, Math.max(11, nextVal));
    if (onMemoFontSizeChange) {
      onMemoFontSizeChange(clamped);
    } else {
      setLocalMemoFontSize(clamped);
      localStorage.setItem('KNAV_DETAIL_FONT_SIZE', clamped.toString());
    }
  };

  // Speech Synthesis (TTS) state - Ichiro & Haruka settings stored independently
  const [voiceType, setVoiceType] = useState<'ichiro' | 'haruka'>(() => {
    return (localStorage.getItem('KNAV_TTS_VOICE') as 'ichiro' | 'haruka') || 'ichiro';
  });

  // Ichiro settings
  const [ichiroRate, setIchiroRate] = useState<number>(() => {
    const v = localStorage.getItem('KNAV_TTS_RATE_ICHIRO');
    if (v) return parseFloat(v);
    const legacy = localStorage.getItem('KNAV_TTS_RATE');
    return legacy ? parseFloat(legacy) : 2.0;
  });
  const [ichiroPitch, setIchiroPitch] = useState<number>(() => {
    const v = localStorage.getItem('KNAV_TTS_PITCH_ICHIRO');
    if (v) return parseFloat(v);
    const legacy = localStorage.getItem('KNAV_TTS_PITCH');
    return legacy ? parseFloat(legacy) : 1.0;
  });

  // Haruka settings
  const [harukaRate, setHarukaRate] = useState<number>(() => {
    const v = localStorage.getItem('KNAV_TTS_RATE_HARUKA');
    if (v) return parseFloat(v);
    return 1.6;
  });
  const [harukaPitch, setHarukaPitch] = useState<number>(() => {
    const v = localStorage.getItem('KNAV_TTS_PITCH_HARUKA');
    if (v) return parseFloat(v);
    return 1.0;
  });

  // Current active rate and pitch based on selected voice
  const currentRate = voiceType === 'ichiro' ? ichiroRate : harukaRate;
  const currentPitch = voiceType === 'ichiro' ? ichiroPitch : harukaPitch;

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeSpeakingParagraph, setActiveSpeakingParagraph] = useState<number | null>(null);
  const [speakingSection, setSpeakingSection] = useState<'desc' | 'memo' | 'all' | null>(null);
  const keepAliveRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const handleVoiceTypeChange = (newVoice: 'ichiro' | 'haruka') => {
    if (isSpeaking) {
      stopTTS();
    }
    setVoiceType(newVoice);
    localStorage.setItem('KNAV_TTS_VOICE', newVoice);
  };

  // Helper for voice button styling: active gets theme accent with white text, inactive gets white background
  const getVoiceButtonClass = (isActive: boolean) => {
    if (!isActive) {
      return (theme === 'light' || theme === 'gray' || theme === 'paper')
        ? 'bg-white text-text-dim hover:text-text-bright'
        : 'bg-panel-bg text-text-dim hover:text-text-bright';
    }
    switch (theme) {
      case 'paper':
        return 'bg-[#D95430] text-white shadow-xs';
      case 'dark':
        return 'bg-[#2563eb] text-white shadow-xs';
      case 'black':
        return 'bg-[#2e3646] text-white shadow-xs';
      case 'red':
        return 'bg-[#dc2626] text-white shadow-xs';
      case 'gray':
        return 'bg-[#262626] text-white shadow-xs';
      case 'light':
      default:
        return 'bg-[#171717] text-white shadow-xs';
    }
  };

  const handleRateChange = (newRate: number) => {
    const cleanRate = Math.round(newRate * 10) / 10;
    if (voiceType === 'ichiro') {
      setIchiroRate(cleanRate);
      localStorage.setItem('KNAV_TTS_RATE_ICHIRO', cleanRate.toFixed(1));
    } else {
      setHarukaRate(cleanRate);
      localStorage.setItem('KNAV_TTS_RATE_HARUKA', cleanRate.toFixed(1));
    }
  };

  const handlePitchChange = (newPitch: number) => {
    const cleanPitch = Math.round(newPitch * 10) / 10;
    if (voiceType === 'ichiro') {
      setIchiroPitch(cleanPitch);
      localStorage.setItem('KNAV_TTS_PITCH_ICHIRO', cleanPitch.toFixed(1));
    } else {
      setHarukaPitch(cleanPitch);
      localStorage.setItem('KNAV_TTS_PITCH_HARUKA', cleanPitch.toFixed(1));
    }
  };

  const stopTTS = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (keepAliveRef.current) {
      clearInterval(keepAliveRef.current);
      keepAliveRef.current = null;
    }
    setIsSpeaking(false);
    setActiveSpeakingParagraph(null);
    setSpeakingSection(null);
  };

  useEffect(() => {
    return () => {
      stopTTS();
    };
  }, [stock?.id]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
      const onVoicesChanged = () => {
        window.speechSynthesis.getVoices();
      };
      window.speechSynthesis.onvoiceschanged = onVoicesChanged;
    }
  }, []);

  // Split memo into readable/playable paragraphs
  const memoParagraphs = useMemo(() => {
    if (!memoText.trim()) return [];
    const doubleSplit = memoText.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    if (doubleSplit.length > 1) {
      return doubleSplit;
    }
    return memoText.split(/\n/).map(p => p.trim()).filter(Boolean);
  }, [memoText]);

  // Core TTS speak function
  const speakText = (text: string, onEnd?: () => void) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      alert('お使いのブラウザは音声合成 (Web Speech API) に対応していません。');
      return;
    }

    stopTTS();

    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    utterance.rate = currentRate;
    utterance.pitch = currentPitch;

    const allVoices = synth.getVoices();
    const jaVoices = allVoices.filter(v => 
      v.lang.toLowerCase().startsWith('ja') || v.lang.toLowerCase() === 'ja_jp' || v.lang.toLowerCase() === 'ja' || /japanese|日本語/i.test(v.name)
    );

    if (jaVoices.length > 0) {
      if (voiceType === 'ichiro') {
        const ichiroVoice = 
          jaVoices.find(v => /ichiro|一郎/i.test(v.name)) ||
          jaVoices.find(v => /keita|takumi|otoya|daichi|kenji/i.test(v.name)) ||
          jaVoices.find(v => /male|男性/i.test(v.name)) ||
          jaVoices.find(v => !/haruka|はるか|nanami|ayumi|female|女性|kyoko|sayaka|mizuki/i.test(v.name)) ||
          jaVoices[0];
        utterance.voice = ichiroVoice;
      } else {
        const harukaVoice = 
          jaVoices.find(v => /haruka|はるか/i.test(v.name)) ||
          jaVoices.find(v => /nanami|ayumi|kyoko|sayaka|mizuki/i.test(v.name)) ||
          jaVoices.find(v => /female|女性/i.test(v.name)) ||
          jaVoices[0];
        utterance.voice = harukaVoice;
      }
    }

    utterance.onstart = () => {
      setIsSpeaking(true);
    };

    utterance.onend = () => {
      stopTTS();
      if (onEnd) onEnd();
    };

    utterance.onerror = () => {
      stopTTS();
      if (onEnd) onEnd();
    };

    synth.speak(utterance);
    setIsSpeaking(true);

    if (keepAliveRef.current) clearInterval(keepAliveRef.current);
    keepAliveRef.current = setInterval(() => {
      if (synth.speaking && !synth.paused) {
        synth.pause();
        synth.resume();
      }
    }, 10000);
  };

  // 1. Overall play button: starts from Company Description, then Memo
  const handleToggleTTS = () => {
    if (isSpeaking) {
      stopTTS();
      return;
    }

    // Selected text takes first priority
    const selectedText = window.getSelection()?.toString().trim();
    if (selectedText) {
      setSpeakingSection('all');
      speakText(selectedText);
      return;
    }

    // Start with Company Overview, then continue to Memo
    const parts: string[] = [];
    if (descText.trim()) {
      parts.push(`企業概要。${descText.trim()}`);
    }
    if (memoText.trim()) {
      parts.push(`考察メモ。${memoText.trim()}`);
    }
    if (parts.length === 0) {
      parts.push(`${stock?.code || ''} ${stock?.name || ''}`);
    }

    setSpeakingSection('all');
    speakText(parts.join('。\n\n'));
  };

  // 2. Play only company description
  const handleSpeakDescOnly = () => {
    if (isSpeaking && speakingSection === 'desc') {
      stopTTS();
      return;
    }
    if (!descText.trim()) return;
    setSpeakingSection('desc');
    speakText(`企業概要。${descText.trim()}`);
  };

  // 3. Play memo starting from a specific clicked paragraph
  const handlePlayFromParagraph = (startIndex: number) => {
    if (isSpeaking && activeSpeakingParagraph === startIndex) {
      stopTTS();
      return;
    }
    const targetParagraphs = memoParagraphs.slice(startIndex);
    if (targetParagraphs.length === 0) return;

    setActiveSpeakingParagraph(startIndex);
    setSpeakingSection('memo');

    speakText(targetParagraphs.join('。\n\n'), () => {
      setActiveSpeakingParagraph(null);
    });
  };

  const changeFontSize = (delta: number) => {
    setMemoFontSize(prev => {
      const next = Math.max(12, Math.min(22, prev + delta));
      localStorage.setItem('KNAV_DETAIL_FONT_SIZE', String(next));
      return next;
    });
  };

  useEffect(() => {
    if (!stock) return;
    setDescText(stock.description || '');
    setIsEditingDesc(false);

    // Load memo from localStorage
    try {
      const rawMemo = localStorage.getItem('KNAV_SX_MEMO_' + stock.code);
      if (rawMemo) {
        const parsed: StockMemo = JSON.parse(rawMemo);
        setMemoText(parsed.text || '');
        setTargetPrice(parsed.targetPrice || '');
        setMemoViewMode(parsed.text ? 'preview' : 'edit');
      } else {
        setMemoText('');
        setTargetPrice('');
        setMemoViewMode('edit');
      }
    } catch {
      setMemoText('');
      setTargetPrice('');
      setMemoViewMode('edit');
    }

    // Load history
    try {
      const rawHist = localStorage.getItem('KNAV_SX_HIST_' + stock.code);
      if (rawHist) {
        const parsed = JSON.parse(rawHist);
        if (Array.isArray(parsed)) {
          setHistory(parsed);
        }
      } else {
        setHistory([]);
      }
    } catch {
      setHistory([]);
    }

    // Load BWP
    try {
      const rawBwp = localStorage.getItem('KNAV_SX_BWP_' + stock.code);
      if (rawBwp) {
        const parsed = JSON.parse(rawBwp);
        setBwp(parsed);
        setBwpPriceInput(parsed.price || '');
        setBwpDateInput(parsed.setAt || '');
      } else {
        setBwp(null);
        setBwpPriceInput('');
        setBwpDateInput('');
      }
    } catch {
      setBwp(null);
      setBwpPriceInput('');
      setBwpDateInput('');
    }

    setIsEditingBwp(false);
    setIsSaved(false);
  }, [stock]);

  if (!stock) return null;

  const handleSaveMemo = () => {
    const memoObj: StockMemo = {
      text: memoText,
      targetPrice: targetPrice.trim(),
      savedAt: new Date().toLocaleString('ja-JP')
    };
    localStorage.setItem('KNAV_SX_MEMO_' + stock.code, JSON.stringify(memoObj));
    if (descText !== (stock.description || '')) {
      onUpdateStock(stock.id, { description: descText.trim() });
    }
    if (isEditingBwp) {
      handleSaveBwp();
    }
    setIsEditingDesc(false);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  };

  // BWP Save / Delete
  const handleSaveBwp = () => {
    const p = bwpPriceInput.trim();
    if (!p) {
      handleDeleteBwp();
      return;
    }
    const newBwp = {
      price: p,
      setAt: bwpDateInput.trim() || new Date().toLocaleString('ja-JP')
    };
    localStorage.setItem('KNAV_SX_BWP_' + stock.code, JSON.stringify(newBwp));
    setBwp(newBwp);
    setIsEditingBwp(false);
  };

  const handleDeleteBwp = () => {
    localStorage.removeItem('KNAV_SX_BWP_' + stock.code);
    setBwp(null);
    setBwpPriceInput('');
    setBwpDateInput('');
    setIsEditingBwp(false);
  };

  const formatDate = (ms?: number) => {
    if (!ms) return '-';
    const d = new Date(ms);
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  };

  const stockUrls = getStockUrls(stock.code);
  const isUs = isUsStockCode(stock.code);
  const currency = getCurrencySymbol(stock.code);
  const kabutanBaseUrl = stockUrls.kabutanBase;
  const kabutanChartUrl = stockUrls.kabutanChart;
  const kabutanKessanUrl = stockUrls.kabutanKessan;
  const kabutanNewsUrl = stockUrls.kabutanNews;
  const yahooFinanceUrl = stockUrls.yahooFinance;
  const yahooBbsUrl = stockUrls.yahooBbs;

  const maxPrice = history.length > 0 ? Math.max(...history) : null;
  const minPrice = history.length > 0 ? Math.min(...history) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-150">
      <div 
        className="w-full max-w-4xl max-h-[92vh] flex flex-col bg-panel-bg border border-border-main shadow-2xl overflow-hidden font-sans"
        style={{ color: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#262626' : '#adbac7' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border-main bg-base-bg">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <span 
              className={`font-mono text-lg sm:text-xl font-black px-2.5 py-1 border tracking-wider shrink-0 ${
                theme === 'paper'
                  ? 'border-[#c24523] bg-[#d95430] text-white shadow-xs'
                  : `border-border-main ${(theme === 'light' || theme === 'gray') ? 'bg-black text-white' : 'bg-white text-black'}`
              }`}
            >
              {stock.code}
            </span>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-2xl font-black text-text-bright tracking-wide flex items-center gap-2 truncate">
                <span className="truncate">{stock.name}</span>
                {stock.isShortcut && (
                  <span className="text-[11px] font-mono border border-border-main bg-base-bg text-text-dim px-2 py-0.5 select-none font-normal shrink-0">
                    SHORTCUT
                  </span>
                )}
              </h2>
              <div className="flex items-center gap-2 text-xs text-text-dim mt-0.5">
                <span className="font-bold text-text-normal">{category?.name || '未分類'}</span>
                <span>•</span>
                <span>登録: {formatDate(stock.createdAt)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-3">
            {/* Font Size Adjuster for Details/Memo */}
            <div className="flex items-center border border-border-main bg-panel-bg text-xs font-mono px-2 py-1 rounded-xs gap-1.5" title="本文(企業概要・メモ)文字サイズ">
              <span className="text-text-dim hidden sm:inline text-[11px]">本文:</span>
              <button 
                onClick={() => changeFontSize(-1)}
                className="w-5 h-5 flex items-center justify-center hover:bg-border-main hover:text-text-bright rounded font-bold transition-colors"
                title="本文の文字を小さく"
              >
                -
              </button>
              <span className="font-bold text-text-bright min-w-[34px] text-center">
                {memoFontSize}px
              </span>
              <button 
                onClick={() => changeFontSize(1)}
                className="w-5 h-5 flex items-center justify-center hover:bg-border-main hover:text-text-bright rounded font-bold transition-colors"
                title="本文の文字を大きく"
              >
                +
              </button>
            </div>

            <button
              onClick={onClose}
              className="p-2 border border-border-main rounded hover:bg-border-main text-text-dim hover:text-text-bright transition-colors"
              title="閉じる (Esc)"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body Content (scrollable) */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-5 text-xs">
          
          {/* Price & Target Bar */}
          <div 
            className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 border border-border-main"
            style={{
              backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
            }}
          >
            <div>
              <div className="text-xs text-text-dim font-bold tracking-wider mb-1.5 flex items-center justify-between">
                <span>{language === 'EN' ? 'CURRENT PRICE' : '現在値 / 終値'}</span>
                {onRefreshPrice && (
                  <button
                    onClick={() => onRefreshPrice(stock.code)}
                    disabled={isRefreshingPrice}
                    title={t.updatePrice}
                    className="text-text-dim hover:text-text-bright p-0.5 disabled:opacity-40 transition-colors"
                  >
                    <RefreshCw size={12} className={isRefreshingPrice ? 'animate-spin text-[#58a6ff]' : ''} />
                  </button>
                )}
              </div>
              <div 
                className="text-2xl sm:text-3xl font-black font-mono tracking-tight"
                style={{ color: priceColor === 'red' ? '#C41414' : undefined }}
              >
                {stock.price && stock.price !== '?' ? `${currency}${stock.price}` : '未取得'}
              </div>
              {(() => {
                const limit = isUs ? null : getPriceLimit(stock.price);
                if (!limit) return null;
                return (
                  <div 
                    className="font-mono text-text-dim mt-1 select-all leading-tight text-xs"
                    style={{ fontSize: `${Math.max(11, limitFontSize)}px` }}
                    title={`東証公定制限値幅: ${limit.fullText} (ストップ安: ${limit.low.toLocaleString()}円 / ストップ高: ${limit.high.toLocaleString()}円)`}
                  >
                    <span className="text-text-normal font-bold">値幅: </span>
                    <span className="text-text-bright font-bold">{limit.displayText}</span>
                    <span className="text-text-dim/80 ml-1 text-[0.9em]">(±{limit.range.toLocaleString()}円)</span>
                  </div>
                );
              })()}
              {stock.priceUpdatedAt && (
                <div className="text-[10px] text-text-dim mt-1">
                  更新: {new Date(stock.priceUpdatedAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}
                </div>
              )}
            </div>

            <div>
              <div className="text-xs text-text-dim font-bold tracking-wider mb-1.5">
                {t.targetPrice}
              </div>
              <div className="flex items-center gap-1 font-mono text-lg sm:text-xl font-bold text-text-bright">
                <span>{currency}</span>
                <input
                  type="text"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  placeholder="---"
                  className="w-28 border border-border-main px-2 py-1 text-sm sm:text-base text-text-bright focus:outline-none focus:border-border-light font-mono"
                  style={{
                    backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                  }}
                />
              </div>
            </div>

            {/* Buy Watch Price (BWP / 買値) with Edit Capability */}
            <div>
              <div className="text-xs text-text-dim font-bold tracking-wider mb-1.5 flex items-center justify-between">
                <span>買値 / BWP</span>
                {!isEditingBwp && (
                  <button
                    type="button"
                    onClick={() => {
                      setBwpPriceInput(bwp?.price || '');
                      setBwpDateInput(bwp?.setAt || new Date().toLocaleString('ja-JP'));
                      setIsEditingBwp(true);
                    }}
                    className="text-xs text-[#58a6ff] hover:underline flex items-center gap-0.5 font-bold"
                    title="買値を変更・登録"
                  >
                    <Edit3 size={11} />
                    <span>{bwp ? '編集' : '+ 登録'}</span>
                  </button>
                )}
              </div>

              {isEditingBwp ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-1 font-mono text-sm font-bold text-text-bright">
                    <span>{currency}</span>
                    <input
                      type="text"
                      value={bwpPriceInput}
                      onChange={(e) => setBwpPriceInput(e.target.value)}
                      placeholder="例: 2981"
                      className="w-24 border border-border-main px-1.5 py-1 text-sm text-text-bright focus:outline-none focus:border-[#58a6ff] font-mono"
                      style={{
                        backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                      }}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveBwp();
                        if (e.key === 'Escape') setIsEditingBwp(false);
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleSaveBwp}
                      className="px-2 py-1 bg-[#2ea043] text-white text-xs font-bold rounded-xs hover:bg-[#3fb950]"
                      title="保存"
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingBwp(false)}
                      className="px-2 py-1 bg-border-main text-text-dim hover:text-text-bright text-xs rounded-xs"
                      title="キャンセル"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <input
                      type="text"
                      value={bwpDateInput}
                      onChange={(e) => setBwpDateInput(e.target.value)}
                      placeholder="設定日"
                      className="w-28 border border-border-main/50 px-1.5 py-0.5 text-[10px] text-text-dim focus:outline-none font-mono"
                      style={{
                        backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                      }}
                    />
                    {bwp && (
                      <button
                        type="button"
                        onClick={handleDeleteBwp}
                        className="text-xs text-red-400 hover:underline"
                        title="買値データを削除"
                      >
                        削除
                      </button>
                    )}
                  </div>
                </div>
              ) : bwp ? (
                <div>
                  <div 
                    onClick={() => {
                      setBwpPriceInput(bwp.price);
                      setBwpDateInput(bwp.setAt || '');
                      setIsEditingBwp(true);
                    }}
                    className="text-lg sm:text-xl font-bold font-mono text-text-bright cursor-pointer hover:text-text-bright transition-colors"
                    title="クリックして買値を編集"
                  >
                    {currency}{bwp.price}
                  </div>
                  {bwp.setAt && (
                    <div className="text-[11px] text-text-dim truncate mt-0.5">{bwp.setAt}</div>
                  )}
                </div>
              ) : (
                <div 
                  onClick={() => {
                    setBwpPriceInput('');
                    setBwpDateInput(new Date().toLocaleString('ja-JP'));
                    setIsEditingBwp(true);
                  }}
                  className="text-text-dim/60 text-xs italic cursor-pointer hover:text-text-dim py-1"
                  title="クリックして買値を登録"
                >
                  未設定 (クリックで登録)
                </div>
              )}
            </div>

            {history.length > 0 && (
              <div>
                <div className="text-xs text-text-dim font-bold tracking-wider mb-1.5">
                  過去高値 / 安値
                </div>
                <div className="text-sm sm:text-base font-mono font-black text-text-bright">
                  <span className="text-text-dim text-xs font-normal mr-1">高値:</span>
                  {currency}{maxPrice?.toLocaleString()}
                </div>
                <div className="text-sm sm:text-base font-mono font-bold text-text-dim mt-0.5">
                  <span className="text-text-dim/70 text-xs font-normal mr-1">安値:</span>
                  {currency}{minPrice?.toLocaleString()}
                </div>
              </div>
            )}
          </div>

          {/* Direct Quick Links to Kabutan & Yahoo Finance */}
          <div>
            <div className="text-xs text-text-dim font-bold tracking-wider mb-2 flex items-center gap-1.5">
              <ExternalLink size={13} />
              <span>{t.links} (KABUTAN / YAHOO)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 sm:gap-2.5">
              <a
                href={kabutanBaseUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openExternalWindow(kabutanBaseUrl);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 border border-border-main hover:border-border-light hover:text-text-bright transition-colors font-bold text-xs sm:text-sm"
                style={{
                  backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                }}
                title="株探の基本情報を完全に独立した新規ウィンドウで開く"
              >
                <ExternalLink size={14} className="text-text-bright" />
                {t.openKabutan}
              </a>
              <a
                href={kabutanChartUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openExternalWindow(kabutanChartUrl);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 border border-border-main hover:border-border-light hover:text-text-bright transition-colors font-bold text-xs sm:text-sm"
                style={{
                  backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                }}
                title="株探のチャート画面を完全に独立した新規ウィンドウで開く"
              >
                <BarChart2 size={14} className="text-[#2ea043]" />
                {t.openChart}
              </a>
              <a
                href={kabutanKessanUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openExternalWindow(kabutanKessanUrl);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 border border-border-main hover:border-border-light hover:text-text-bright transition-colors font-bold text-xs sm:text-sm"
                style={{
                  backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                }}
                title="株探の決算・業績画面を完全に独立した新規ウィンドウで開く"
              >
                <FileSpreadsheet size={14} className="text-[#d29922]" />
                {t.openKessan}
              </a>
              <a
                href={kabutanNewsUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openExternalWindow(kabutanNewsUrl);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 border border-border-main hover:border-border-light hover:text-text-bright transition-colors font-bold text-xs sm:text-sm"
                style={{
                  backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                }}
                title="株探のニュース画面を完全に独立した新規ウィンドウで開く"
              >
                <Newspaper size={14} className="text-[#a371f7]" />
                {t.openNews}
              </a>
              <a
                href={yahooFinanceUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openExternalWindow(yahooFinanceUrl);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 border border-border-main hover:border-border-light hover:text-text-bright transition-colors font-bold text-xs sm:text-sm"
                style={{
                  backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                }}
                title="Yahoo!ファイナンス公式トップを開く（リアルタイム株価・板情報・制限値幅）"
              >
                <ExternalLink size={14} className="text-[#58a6ff]" />
                {t.openYahoo}
              </a>
              <a
                href={yahooBbsUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openExternalWindow(yahooBbsUrl);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 border border-border-main hover:border-border-light hover:text-text-bright transition-colors font-bold text-xs sm:text-sm"
                style={{
                  backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                }}
                title="Yahoo!ファイナンスの銘柄別掲示板を開く"
              >
                <MessageSquare size={14} className="text-[#58a6ff]" />
                {t.openYahooBbs}
              </a>
            </div>
          </div>

          {/* Company Details / Overview Section (企業概要・詳細情報) */}
          <div className="flex flex-col gap-2">
            {/* Header: Title and TTS Audio Controls (グレー枠の上・外側に配置) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="text-sm font-bold tracking-wider flex items-center gap-1.5 text-text-bright">
                <Tag size={14} className="text-text-bright" />
                <span>企業概要・詳細情報 (銘柄詳細)</span>
              </div>

              {/* TTS Audio Controls */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="h-8 px-2.5 flex items-center gap-2 bg-base-bg border border-border-main text-xs rounded-xs box-border shrink-0">
                  {/* Voice: ICHIRO / HARUKA */}
                  <div 
                    className="h-6 flex items-stretch border border-border-main rounded-xs overflow-hidden box-border"
                    style={{
                      backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleVoiceTypeChange('ichiro')}
                      className={`px-2.5 flex items-center justify-center text-[10px] font-mono font-bold transition-colors leading-none tracking-wider ${getVoiceButtonClass(voiceType === 'ichiro')}`}
                      title="男性音声 (ICHIRO) - 速度・トーンは個別に記憶・維持されます"
                    >
                      ICHIRO
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVoiceTypeChange('haruka')}
                      className={`px-2.5 flex items-center justify-center text-[10px] font-mono font-bold transition-colors leading-none tracking-wider ${getVoiceButtonClass(voiceType === 'haruka')}`}
                      title="女性音声 (HARUKA) - 速度・トーンは個別に記憶・維持されます"
                    >
                      HARUKA
                    </button>
                  </div>

                  {/* Rate / Speed (速度: 一郎/はるか個別に記憶) */}
                  <div className="flex items-center gap-1 text-xs text-text-dim pl-0.5">
                    <span className="shrink-0 leading-none">速度:</span>
                    <select
                      value={currentRate.toFixed(1)}
                      onChange={(e) => handleRateChange(parseFloat(e.target.value))}
                      className="h-6 bg-panel-bg text-text-bright border border-border-main px-1 rounded-xs text-xs focus:outline-none cursor-pointer font-mono box-border"
                      title={`${voiceType === 'ichiro' ? '一郎' : 'はるか'}の読み上げ速度`}
                    >
                      <option value="0.7">0.7x</option>
                      <option value="0.8">0.8x</option>
                      <option value="0.9">0.9x</option>
                      <option value="1.0">1.0x</option>
                      <option value="1.1">1.1x</option>
                      <option value="1.2">1.2x</option>
                      <option value="1.3">1.3x</option>
                      <option value="1.4">1.4x</option>
                      <option value="1.5">1.5x</option>
                      <option value="1.6">1.6x</option>
                      <option value="1.8">1.8x</option>
                      <option value="2.0">2.0x</option>
                    </select>
                  </div>

                  {/* Pitch / Tone (トーン: 一郎/はるか個別に記憶) */}
                  <div className="flex items-center gap-1 text-xs text-text-dim pl-0.5">
                    <span className="shrink-0 leading-none">トーン:</span>
                    <select
                      value={currentPitch.toFixed(1)}
                      onChange={(e) => handlePitchChange(parseFloat(e.target.value))}
                      className="h-6 bg-panel-bg text-text-bright border border-border-main px-1 rounded-xs text-xs focus:outline-none cursor-pointer font-mono box-border"
                      title={`${voiceType === 'ichiro' ? '一郎' : 'はるか'}の声のトーン`}
                    >
                      <option value="0.8">0.8(低)</option>
                      <option value="0.9">0.9(やや低)</option>
                      <option value="1.0">1.0(標準)</option>
                      <option value="1.1">1.1(やや高)</option>
                      <option value="1.2">1.2(高)</option>
                      <option value="1.3">1.3(より高)</option>
                      <option value="1.4">1.4(超高)</option>
                    </select>
                  </div>

                  {/* Play / Stop Button - テーマに応じた白抜き/黒文字 & 太め枠線 */}
                  <button
                    type="button"
                    onClick={handleToggleTTS}
                    className={`w-[72px] min-w-[72px] max-w-[72px] h-6 flex items-center justify-center gap-1 font-bold text-xs transition-colors rounded-xs border-[1.5px] ml-0.5 shrink-0 box-border ${
                      isSpeaking
                        ? 'bg-red-500/20 text-red-400 border-red-500/60 hover:bg-red-500/30'
                        : (theme === 'light' || theme === 'gray' || theme === 'paper')
                          ? 'bg-panel-bg text-black border-neutral-500 hover:border-black hover:bg-border-main'
                          : 'bg-panel-bg text-white border-white/50 hover:border-white/80 hover:bg-border-main'
                    }`}
                    title={isSpeaking ? "読み上げを停止" : "企業概要から文章を音声読み上げ（テキスト選択時は選択部分）"}
                  >
                    <span className="w-3 h-3 flex items-center justify-center shrink-0">
                      {isSpeaking ? (
                        <Square size={11} className="fill-current text-red-400" />
                      ) : (
                        <Volume2 
                          size={12} 
                          className={(theme === 'light' || theme === 'gray' || theme === 'paper') ? 'text-black shrink-0' : 'text-white shrink-0'} 
                        />
                      )}
                    </span>
                    <span className={`shrink-0 leading-none ${(theme === 'light' || theme === 'gray' || theme === 'paper') ? (isSpeaking ? 'text-red-600' : 'text-black') : (isSpeaking ? 'text-red-400' : 'text-white')}`}>
                      {isSpeaking ? '停止' : '再生'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (isEditingDesc) {
                      if (descText.trim() !== (stock.description || '')) {
                        onUpdateStock(stock.id, { description: descText.trim() });
                      }
                    }
                    setIsEditingDesc(!isEditingDesc);
                  }}
                  className={`h-8 px-3 bg-base-bg border border-border-main hover:border-border-light text-xs font-bold inline-flex items-center gap-1.5 rounded-xs transition-colors box-border shrink-0 ${
                    isEditingDesc 
                      ? 'text-[#3fb950] border-[#2ea043]/50' 
                      : 'text-text-bright hover:text-text-bright'
                  }`}
                  title={isEditingDesc ? "編集を完了" : "企業概要・詳細情報を編集"}
                >
                  {isEditingDesc ? (
                    <>
                      <Check size={13} className="text-[#3fb950]" />
                      <span>完了</span>
                    </>
                  ) : (
                    <>
                      <Edit3 size={13} />
                      <span>{descText ? '編集' : '+ 詳細を追加'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Container for Description Text */}
            <div 
              className="p-4 border border-border-main"
              style={{
                backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
              }}
            >
              {isEditingDesc ? (
                <textarea
                  value={descText}
                  onChange={(e) => setDescText(e.target.value)}
                  placeholder="事業内容、主力製品、特色、テーマ、注目ポイントなどを記入..."
                  className="w-full h-28 border border-border-light p-3 text-text-bright leading-relaxed focus:outline-none resize-y"
                  style={{ 
                    fontSize: `${memoFontSize}px`,
                    backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                  }}
                />
              ) : descText ? (
                <div 
                  className="text-text-bright leading-relaxed whitespace-pre-wrap select-text"
                  style={{ fontSize: `${memoFontSize}px` }}
                >
                  {descText}
                </div>
              ) : (
                <div className="text-text-dim italic" style={{ fontSize: `${memoFontSize}px` }}>
                  詳細情報は未登録です。「+ 詳細を追加」から事業内容や特色を登録できます。
                </div>
              )}
            </div>
          </div>

          {/* Memo & Analysis Area (MEMO 考察・メモ・投資ノート) */}
          <div className="flex flex-col gap-2 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="text-sm font-bold tracking-wider flex items-center gap-1.5 text-text-bright">
                <FileText size={14} />
                <span>{t.memo} (考察・メモ・投資ノート)</span>
                <span className="text-text-dim text-xs font-normal ml-1">
                  ({memoText.length} {t.charCount})
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* View Mode Toggle: Preview (段落再生) vs Edit (テキスト編集) */}
                <div className="h-8 flex items-center border border-border-main bg-base-bg rounded-xs p-0.5 box-border">
                  <button
                    type="button"
                    onClick={() => setMemoViewMode('preview')}
                    className={`h-full px-2.5 text-xs font-bold transition-colors flex items-center gap-1.5 rounded-xs ${
                      memoViewMode === 'preview'
                        ? (theme === 'paper' ? 'bg-[#73634F] text-white shadow-2xs' : 'bg-border-main text-text-bright shadow-2xs')
                        : 'text-text-dim hover:text-text-bright'
                    }`}
                    title="段落ごとにクリックして読み上げる閲覧モード"
                  >
                    <List size={13} className={memoViewMode === 'preview' && theme === 'paper' ? 'text-white' : undefined} />
                    <span>段落再生</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemoViewMode('edit')}
                    className={`h-full px-2.5 text-xs font-bold transition-colors flex items-center gap-1.5 rounded-xs ${
                      memoViewMode === 'edit'
                        ? (theme === 'paper' ? 'bg-[#73634F] text-white shadow-2xs' : 'bg-border-main text-text-bright shadow-2xs')
                        : 'text-text-dim hover:text-text-bright'
                    }`}
                    title="文章を編集するモード"
                  >
                    <Edit3 size={13} className={memoViewMode === 'edit' && theme === 'paper' ? 'text-white' : undefined} />
                    <span>編集</span>
                  </button>
                </div>

                {/* Save Button */}
                <button
                  type="button"
                  onClick={handleSaveMemo}
                  className={`h-8 flex items-center gap-1.5 px-3.5 font-bold text-xs rounded-xs transition-colors shrink-0 box-border ${
                    theme === 'paper'
                      ? 'bg-[#73634F] hover:bg-[#85735c] text-white border border-[#8e7d69] shadow-xs'
                      : 'bg-border-main hover:bg-border-light text-text-bright border border-border-light'
                  }`}
                >
                  {isSaved ? (
                    <>
                      <Check size={14} className={theme === 'paper' ? 'text-white' : 'text-[#2ea043]'} />
                      <span>保存しました</span>
                    </>
                  ) : (
                    <>
                      <Save size={14} className={theme === 'paper' ? 'text-white' : undefined} />
                      <span>{t.save}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Memo Display / Editor Content */}
            {memoViewMode === 'preview' ? (
              <div 
                className="w-full min-h-[176px] border border-border-main p-3 leading-relaxed font-sans overflow-y-auto max-h-[360px]"
                style={{ 
                  fontSize: `${memoFontSize}px`, 
                  lineHeight: 1.6,
                  backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                }}
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-border-main/50 text-xs text-text-dim">
                  <span>💡 任意の段落をクリックすると、その位置から読み上げを開始します</span>
                  <button
                    type="button"
                    onClick={() => setMemoViewMode('edit')}
                    className="text-text-bright hover:underline font-bold"
                  >
                    テキストを編集
                  </button>
                </div>

                {memoParagraphs.length === 0 ? (
                  <div 
                    onClick={() => setMemoViewMode('edit')}
                    className="text-text-dim/60 italic text-center py-8 cursor-pointer hover:text-text-dim"
                  >
                    メモは未登録です。クリックして記入してください。
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {memoParagraphs.map((para, idx) => {
                      const isThisSpeaking = isSpeaking && activeSpeakingParagraph === idx;
                      return (
                        <div
                          key={idx}
                          onClick={() => handlePlayFromParagraph(idx)}
                          className={`group relative p-2.5 rounded-xs transition-all cursor-pointer border ${
                            isThisSpeaking
                              ? 'bg-[#58a6ff]/15 border-[#58a6ff] text-text-bright shadow-xs'
                              : 'bg-panel-bg/60 hover:bg-panel-bg border-border-main/40 hover:border-border-light text-text-normal hover:text-text-bright'
                          }`}
                          title="クリックしてこの段落から再生"
                        >
                          <div className="flex items-start gap-2">
                            <button
                              type="button"
                              className={`mt-0.5 shrink-0 p-1 rounded-full transition-all ${
                                isThisSpeaking
                                  ? 'bg-[#58a6ff] text-white'
                                  : 'bg-border-main text-text-dim group-hover:text-[#58a6ff] group-hover:bg-border-light'
                              }`}
                            >
                              {isThisSpeaking ? (
                                <Square size={10} className="fill-current" />
                              ) : (
                                <Play size={10} className="fill-current ml-0.5" />
                              )}
                            </button>
                            <p className="flex-1 whitespace-pre-wrap leading-relaxed select-text text-text-bright" style={{ fontSize: `${memoFontSize}px` }}>
                              {para}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <textarea
                value={memoText}
                onChange={(e) => setMemoText(e.target.value)}
                placeholder={language === 'EN' ? 'Enter notes, investment thesis, key levels, catalysts...' : 'この銘柄の投資理由、決算メモ、目標・サポートライン、注目ニュースなどを記入...'}
                className="w-full h-44 border border-border-main p-3 text-text-bright leading-relaxed focus:outline-none focus:border-border-light resize-y"
                style={{ 
                  fontSize: `${memoFontSize}px`, 
                  lineHeight: 1.6,
                  backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
                }}
              />
            )}
          </div>

          {/* Price History Preview (if available) */}
          {history.length > 0 && (
            <div className="border-t border-border-main pt-3.5">
              <div className="text-xs text-text-dim font-bold tracking-wider mb-2 flex items-center justify-between">
                <span>{t.history} ({history.length} 点)</span>
                <span className="text-[11px] font-normal">最新 → 過去</span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto py-1 font-mono text-xs text-text-dim">
                {history.slice(-15).reverse().map((h, i) => (
                  <span key={i} className="px-2.5 py-1 bg-base-bg border border-border-main shrink-0 text-text-normal font-bold">
                    {currency}{h.toLocaleString()}
                  </span>
                ))}
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-border-main bg-base-bg/60 text-xs text-text-dim">
          <span className="font-mono">コード: <strong className="text-text-bright font-bold">{stock.code}</strong> ({stock.name})</span>
          <button
            onClick={onClose}
            className="px-5 py-2 border border-border-main hover:border-border-light text-text-bright transition-colors font-bold text-xs rounded-xs"
            style={{
              backgroundColor: (theme === 'light' || theme === 'gray' || theme === 'paper') ? '#FFFFFF' : undefined
            }}
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}
