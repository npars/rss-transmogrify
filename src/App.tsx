import { useState, useEffect } from 'react';
import { 
  Rss, 
  ArrowUpDown, 
  SlidersHorizontal, 
  Filter, 
  Clock, 
  Clipboard, 
  Check, 
  ExternalLink,
  Sparkles, 
  RefreshCw, 
  Info,
  HelpCircle,
  XCircle,
  FileCode,
  Volume2,
  ListOrdered,
  AlertTriangle
} from 'lucide-react';
import { TransmogrifyConfig } from './types';
import { 
  encodeConfig, 
  formatSecondsToString, 
  parseDurationToSeconds,
  parsePubDateToTimestamp,
  formatPubDate
} from './utils';
import { motion, AnimatePresence } from 'motion/react';

// Sample feed description
const MOLLY_OF_DENALI_FEED = 'https://feeds.wgbh.org/193/feed-rss.xml';

interface ParserEpisode {
  title: string;
  description: string;
  pubDate: string;
  duration: string;
  audioUrl: string;
  audioSize: number;
  audioType: string;
}

interface ParsedFeed {
  title: string;
  description: string;
  image: string;
  items: ParserEpisode[];
}

export default function App() {
  // Input feed URL defaults to the children's podcast Molly of Denali
  const [feedUrl, setFeedUrl] = useState(MOLLY_OF_DENALI_FEED);
  
  // Rule Config State
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc'); // Yoto defaults to desc, we want asc (oldest first)
  const [includeText, setIncludeText] = useState('');
  const [excludeText, setExcludeText] = useState('');
  
  // Duration Rule State
  const [enableMinDur, setEnableMinDur] = useState(false);
  const [minDurMins, setMinDurMins] = useState(2); // default 2 minutes
  const [enableMaxDur, setEnableMaxDur] = useState(false);
  const [maxDurMins, setMaxDurMins] = useState(60); // default 60 minutes
  
  // Selection/Pagination State
  const [takeType, setTakeType] = useState<'first' | 'last' | 'all'>('first');
  const [count, setCount] = useState(25);
  const [offset, setOffset] = useState(0);

  // App UI State
  const [isLoading, setIsLoading] = useState(false);
  const [feedData, setFeedData] = useState<ParsedFeed | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedUrlType, setCopiedUrlType] = useState<'query' | 'path' | null>(null);
  
  // Form simulation list for instantaneous preview
  const [simulatedItems, setSimulatedItems] = useState<{
    item: ParserEpisode;
    originalIndex: number;
    finalIndex: number | null; // null if filtered
    status: 'kept' | 'filtered_include' | 'filtered_exclude' | 'filtered_min_duration' | 'filtered_max_duration';
  }[]>([]);

  // Calculate current app domain
  const [appUrl, setAppUrl] = useState('');

  useEffect(() => {
    // Determine the hosting origin for proxy URLs
    setAppUrl(window.location.origin);
    // Auto-load Molly of Denali feed on first boot for incredible visual showcase
    fetchAndPreviewFeed(MOLLY_OF_DENALI_FEED);
  }, []);

  // Compute config payload
  const currentConfig: TransmogrifyConfig = {
    url: feedUrl,
    sort: sortOrder,
    includePattern: includeText.trim() || undefined,
    excludePattern: excludeText.trim() || undefined,
    minDuration: enableMinDur ? minDurMins * 60 : undefined,
    maxDuration: enableMaxDur ? maxDurMins * 60 : undefined,
    takeType: takeType,
    count: count,
    offset: offset
  };

  // Build the live proxy URLs
  const configString = encodeConfig(currentConfig);
  const feedProxyQueryUrl = `${appUrl}/api/feed?c=${configString}`;
  const feedProxyPathUrl = `${appUrl}/api/feed/${configString}/feed.xml`;

  // Fetch feed to show previews
  async function fetchAndPreviewFeed(targetUrl: string) {
    if (!targetUrl) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const resp = await fetch(`/api/preview?url=${encodeURIComponent(targetUrl)}`);
      if (!resp.ok) {
        const errorJson = await resp.json().catch(() => ({}));
        throw new Error(errorJson.error || `Failed to fetch original feed. HTTP Status: ${resp.status}`);
      }
      const data = await resp.json();
      setFeedData(data);
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || String(err));
    } finally {
      setIsLoading(false);
    }
  }

  // Live client-side simulation logic for stunning instant feedback!
  useEffect(() => {
    if (!feedData) return;

    // We simulate step-by-step filtering
    const originalSorted = [...feedData.items].map((item, originalIndex) => ({
      item,
      originalIndex
    }));

    const simulated = originalSorted.map(({ item, originalIndex }) => {
      // 1. Include check
      if (includeText.trim() !== '') {
        const inc = includeText.trim().toLowerCase();
        if (!item.title.toLowerCase().includes(inc)) {
          return { item, originalIndex, finalIndex: null, status: 'filtered_include' as const };
        }
      }

      // 2. Exclude check
      if (excludeText.trim() !== '') {
        const exc = excludeText.trim().toLowerCase();
        if (item.title.toLowerCase().includes(exc)) {
          return { item, originalIndex, finalIndex: null, status: 'filtered_exclude' as const };
        }
      }

      // 3. Duration check
      const seconds = parseDurationToSeconds(item.duration);
      if (enableMinDur && seconds < minDurMins * 60) {
        return { item, originalIndex, finalIndex: null, status: 'filtered_min_duration' as const };
      }
      if (enableMaxDur && seconds > maxDurMins * 60) {
        return { item, originalIndex, finalIndex: null, status: 'filtered_max_duration' as const };
      }

      return { item, originalIndex, finalIndex: 0, status: 'kept' as const };
    });

    // 4. Sort phase
    // Extract kept items to sort them
    const keptIndices = simulated
      .filter(s => s.status === 'kept')
      .map(s => s.originalIndex);

    const keptItemsSorted = [...feedData.items]
      .map((item, idx) => ({ item, originalIdx: idx }))
      .filter(x => keptIndices.includes(x.originalIdx));

    keptItemsSorted.sort((a, b) => {
      const tA = parsePubDateToTimestamp(a.item.pubDate);
      const tB = parsePubDateToTimestamp(b.item.pubDate);
      return sortOrder === 'asc' ? tA - tB : tB - tA;
    });

    // 5. Slice phase
    let finalSelection = [...keptItemsSorted];
    if (takeType === 'first') {
      finalSelection = finalSelection.slice(offset, offset + count);
    } else if (takeType === 'last') {
      const endIndex = Math.max(0, finalSelection.length - offset);
      const startIndex = Math.max(0, endIndex - count);
      finalSelection = finalSelection.slice(startIndex, endIndex);
    }

    const finalSelectionIds = finalSelection.map(x => x.originalIdx);

    // Update statuses
    const updated = simulated.map((sim) => {
      if (sim.status !== 'kept') {
        return sim;
      }
      const position = finalSelectionIds.indexOf(sim.originalIndex);
      if (position !== -1) {
        return { ...sim, finalIndex: position + 1 };
      } else {
        // Kept by filter but sliced out by limits!
        return { ...sim, finalIndex: null, status: 'filtered_exclude' as const }; // we represent sliced out or filtered simply
      }
    });

    // Sort simulated list for viewing
    // We sort the view items: either matches the original order, or sorted by pubdate matching final order
    // Showing them sorted by original feed order helps parents notice which ones are scrubbed out easily,
    // let's keep them in the original feed order but highlight their resulting playing index!
    setSimulatedItems(updated);

  }, [feedData, sortOrder, includeText, excludeText, enableMinDur, minDurMins, enableMaxDur, maxDurMins, takeType, count, offset]);

  // Copy helper
  const handleCopy = (text: string, type: 'query' | 'path') => {
    navigator.clipboard.writeText(text);
    setCopiedUrlType(type);
    setTimeout(() => setCopiedUrlType(null), 2500);
  };

  return (
    <div className="min-h-screen bg-[#0b0e14] dot-grid text-slate-300 selection:bg-amber-500 selection:text-black">
      {/* Elegant Dark Header Section */}
      <header className="border-b border-slate-800 bg-slate-950/40 backdrop-blur-md px-6 py-6 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-end md:justify-between gap-6">
          <div className="space-y-1">
            <h1 className="text-3xl md:text-4xl font-display font-bold tracking-tighter text-white uppercase flex items-center gap-3">
              RSS TRANSMOGRIFY
              <span className="text-amber-500 text-xs font-mono font-mono align-middle">v1.0.4</span>
            </h1>
            <p className="text-slate-500 text-xs md:text-sm uppercase tracking-widest font-medium">
              Feed Mutation Utility for Yoto &amp; Audio Players
            </p>
          </div>
          
          <div className="flex flex-wrap items-center gap-4">
            {/* System Status Tracker */}
            <div className="text-left md:text-right border-r border-slate-800 pr-5">
              <div className="text-[9px] text-slate-500 uppercase tracking-widest mb-1">System Status</div>
              <div className="flex items-center gap-2 justify-start md:justify-end font-mono text-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-emerald-500 font-semibold">Worker Active</span>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  setFeedUrl(MOLLY_OF_DENALI_FEED);
                  fetchAndPreviewFeed(MOLLY_OF_DENALI_FEED);
                }}
                className="px-4 py-2 rounded border border-slate-700 bg-slate-900/80 hover:bg-slate-800 text-xs font-bold text-amber-500 flex items-center gap-2 transition-all cursor-pointer"
              >
                <Rss className="w-3.5 h-3.5" />
                Load Kids Molly Feed
              </button>
              <button
                onClick={() => {
                  const manualUrl = prompt("Enter custom RSS Feed URL to load:");
                  if (manualUrl && manualUrl.trim()) {
                    setFeedUrl(manualUrl.trim());
                    fetchAndPreviewFeed(manualUrl.trim());
                  }
                }}
                className="px-4 py-2 rounded border border-slate-700 bg-slate-900/85 hover:bg-slate-800 hover:border-slate-600 font-bold text-xs text-slate-300 flex items-center gap-2 transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Custom Feed
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 md:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 pb-28">
        
        {/* Left Column: Rules & Configuration Form (Modular Control Panels) */}
        <section className="lg:col-span-5 flex flex-col gap-6">
          
          {/* Card 01: Source Feed & Playback Sequence Option */}
          <div className="bg-slate-900/50 p-6 rounded-xl border border-slate-800 space-y-5">
            <label className="text-[10px] text-slate-500 uppercase tracking-widest block font-bold font-mono">
              01. Source RSS Feed
            </label>
            
            {/* Input URL */}
            <div className="space-y-2">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Rss className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-600" />
                  <input
                    type="url"
                    value={feedUrl}
                    onChange={(e) => setFeedUrl(e.target.value)}
                    placeholder="https://example.com/podcast-feed.xml"
                    className="w-full bg-slate-950 border border-slate-700/80 rounded p-3 pl-10 text-sm text-slate-200 placeholder:text-slate-700 focus:outline-none focus:border-amber-500/50 font-mono"
                  />
                </div>
                <button
                  onClick={() => fetchAndPreviewFeed(feedUrl)}
                  disabled={isLoading}
                  className="px-5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm tracking-wide flex items-center justify-center transition-all disabled:opacity-40 cursor-pointer shadow-lg shadow-amber-950/20"
                >
                  {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Load'}
                </button>
              </div>
              <p className="text-[10px] text-slate-600 tracking-wide leading-relaxed">
                Connect external feed XML endpoints directly. The tool safely processes content and manages proxy rules.
              </p>
            </div>

            {/* Playback sorting button group */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-[10px] text-slate-500 uppercase tracking-widest font-bold font-mono">
                  Playback Sequence (Sort)
                </label>
                <div className="text-[9px] bg-slate-950 px-2.5 py-0.5 rounded border border-slate-800 text-amber-500/80 font-mono scale-90">
                  Default Descending
                </div>
              </div>
              <div className="flex rounded bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setSortOrder('asc')}
                  className={`flex-1 py-2 text-xs font-bold rounded transition-all cursor-pointer ${
                    sortOrder === 'asc'
                      ? 'bg-amber-500 text-slate-950 shadow-lg'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  Oldest First (Serial)
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder('desc')}
                  className={`flex-1 py-2 text-xs font-bold rounded transition-all cursor-pointer ${
                    sortOrder === 'desc'
                      ? 'bg-amber-500 text-slate-950 shadow-lg'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  Newest First (Standard)
                </button>
              </div>
              <p className="text-[10px] text-slate-600 leading-relaxed">
                Chronological ordering sorts episodes older-to-newer, perfect for keeping narrative seasons, bedtime series, and audiobooks playing seamlessly in order.
              </p>
            </div>
          </div>

          {/* Card 02: Title Matching Filters */}
          <div className="bg-slate-900/50 p-6 rounded-xl border border-slate-800 space-y-4">
            <label className="text-[10px] text-slate-500 uppercase tracking-widest block font-bold font-mono">
              02. Title Pattern Matching
            </label>
            
            <div className="space-y-4">
              <div>
                <div className="flex justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-400">Include Only Items Matching</span>
                  <span className="text-[10px] text-slate-600 font-mono">ANY IF BLANK</span>
                </div>
                <div className="relative">
                  <Filter className="absolute left-3 top-3 w-3.5 h-3.5 text-emerald-500" />
                  <input
                    type="text"
                    placeholder="e.g. Bedtime Stories"
                    value={includeText}
                    onChange={(e) => setIncludeText(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded p-2.5 pl-9 text-sm text-slate-200 focus:outline-none focus:border-amber-500/50 font-mono placeholder:text-slate-700"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-400">Exclude Items Matching</span>
                  <span className="text-[10px] text-slate-600 font-mono">NONE IF BLANK</span>
                </div>
                <div className="relative">
                  <XCircle className="absolute left-3 top-3 w-3.5 h-3.5 text-red-500" />
                  <input
                    type="text"
                    placeholder="e.g. Trailer | Update"
                    value={excludeText}
                    onChange={(e) => setExcludeText(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded p-2.5 pl-9 text-sm text-slate-200 focus:outline-none focus:border-amber-500/50 font-mono placeholder:text-slate-700"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Cards 03 & 04 Grid Option */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Card 03: Duration Limits */}
            <div className="bg-slate-900/50 p-6 rounded-xl border border-slate-800 space-y-4">
              <label className="text-[10px] text-slate-500 uppercase tracking-widest block font-bold font-mono">
                03. Duration Limits
              </label>

              <div className="space-y-4">
                {/* Min Selector Limit */}
                <div className="space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableMinDur}
                      onChange={(e) => setEnableMinDur(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500/50"
                    />
                    <span className="text-xs font-semibold text-slate-400">Min Duration</span>
                  </label>
                  {enableMinDur ? (
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        min="1"
                        max="30"
                        value={minDurMins}
                        onChange={(e) => setMinDurMins(parseInt(e.target.value, 10) || 1)}
                        className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-sm text-amber-500 font-mono w-16"
                      />
                      <span className="text-xs text-slate-500 italic">minutes</span>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-600 block pl-6">Disabled (All sizes acceptable)</span>
                  )}
                </div>

                {/* Max Selector Limit */}
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableMaxDur}
                      onChange={(e) => setEnableMaxDur(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500/50"
                    />
                    <span className="text-xs font-semibold text-slate-400">Max Duration</span>
                  </label>
                  {enableMaxDur ? (
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        min="5"
                        max="180"
                        value={maxDurMins}
                        onChange={(e) => setMaxDurMins(parseInt(e.target.value, 10) || 60)}
                        className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-sm text-amber-500 font-mono w-16"
                      />
                      <span className="text-xs text-slate-500 italic">minutes</span>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-600 block pl-6">Disabled (Uncapped values)</span>
                  )}
                </div>
              </div>
            </div>

            {/* Card 04: Selection Slicing */}
            <div className="bg-slate-900/50 p-6 rounded-xl border border-slate-800 space-y-4">
              <label className="text-[10px] text-slate-500 uppercase tracking-widest block font-bold font-mono">
                04. Selection Slicing
              </label>

              <div className="space-y-4">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-xs text-slate-400">Take Mode</span>
                  <div className="flex bg-slate-950 rounded border border-slate-700 p-0.5">
                    <button
                      type="button"
                      onClick={() => setTakeType('first')}
                      className={`px-2.5 py-1 text-[10px] uppercase font-bold rounded transition-all cursor-pointer ${
                        takeType === 'first' ? 'bg-slate-700 text-white' : 'text-slate-600 hover:text-slate-400'
                      }`}
                    >
                      First
                    </button>
                    <button
                      type="button"
                      onClick={() => setTakeType('last')}
                      className={`px-2.5 py-1 text-[10px] uppercase font-bold rounded transition-all cursor-pointer ${
                        takeType === 'last' ? 'bg-slate-700 text-white' : 'text-slate-600 hover:text-slate-400'
                      }`}
                    >
                      Last
                    </button>
                    <button
                      type="button"
                      onClick={() => setTakeType('all')}
                      className={`px-2.5 py-1 text-[10px] uppercase font-bold rounded transition-all cursor-pointer ${
                        takeType === 'all' ? 'bg-slate-700 text-white' : 'text-slate-600 hover:text-slate-400'
                      }`}
                    >
                      All
                    </button>
                  </div>
                </div>

                {takeType !== 'all' && (
                  <>
                    <div className="flex justify-between items-center gap-2 pt-1 border-t border-slate-850">
                      <span className="text-xs text-slate-400">Count</span>
                      <input
                        type="number"
                        min="1"
                        max="200"
                        value={count}
                        onChange={(e) => setCount(parseInt(e.target.value, 10) || 25)}
                        className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-sm text-amber-500 font-mono w-16 text-right"
                      />
                    </div>
                    <div className="flex justify-between items-center gap-2 pt-1 border-t border-slate-850">
                      <span className="text-xs text-slate-400">Offset</span>
                      <input
                        type="number"
                        min="0"
                        max="200"
                        value={offset}
                        onChange={(e) => setOffset(parseInt(e.target.value, 10) || 0)}
                        className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-sm text-amber-500 font-mono w-16 text-right"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Right Column: Live Feed Simulation & Result Preview */}
        <section className="lg:col-span-7 flex flex-col h-full space-y-6">
          <div className="bg-slate-900/50 p-6 rounded-xl border border-slate-800 flex flex-col h-full min-h-[500px]">
            
            {/* Header with quick state indicators */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-850 pb-4 mb-5">
              <div>
                <label className="text-[10px] text-slate-500 uppercase tracking-widest block font-bold font-mono">
                  05. Live Stream Simulator
                </label>
                <h2 className="text-lg font-display font-medium text-white flex items-center gap-2 mt-0.5">
                  <ListOrdered className="w-4 h-4 text-emerald-500" />
                  Active Playback Stream
                </h2>
              </div>

              {feedData && (
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className="text-[10px] text-slate-500 bg-slate-950 border border-slate-850 rounded px-2.5 py-1">
                    SRC: {feedData.items.length}
                  </span>
                  <span className="text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded px-2.5 py-1 font-bold uppercase tracking-wide">
                    READY: {simulatedItems.filter(s => s.status === 'kept').length}
                  </span>
                </div>
              )}
            </div>

            {/* Error feedback card */}
            {errorMessage && (
              <div className="bg-red-950/20 border border-red-900/45 rounded p-4 flex items-start gap-3 mb-4">
                <AlertTriangle className="w-5 h-5 text-red-500 shrink-0" />
                <div className="text-xs text-red-400 leading-relaxed">
                  <span className="font-semibold">Original RSS Unavailable:</span> {errorMessage}
                  <p className="mt-1 text-[10px] text-slate-500 leading-normal">
                    This podcast resource might lack CORS permissions. Feel free to copy your customized URL anyway — your private secure backend will fetch it directly without browser restrictions!
                  </p>
                </div>
              </div>
            )}

            {/* Original Feed Metadata Card */}
            {feedData && !isLoading && (
              <div className="flex items-center gap-4 bg-slate-950 border border-slate-800 p-4 rounded mb-5 align-middle">
                {feedData.image ? (
                  <img 
                    src={feedData.image} 
                    alt={feedData.title}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded object-cover bg-slate-900 border border-slate-800 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                    <Rss className="w-5 h-5 text-slate-600" />
                  </div>
                )}
                <div className="space-y-0.5">
                  <h3 className="text-xs font-bold text-white uppercase tracking-tight line-clamp-1">{feedData.title}</h3>
                  <p className="text-[11px] text-slate-500 line-clamp-2 italic leading-relaxed">
                    {feedData.description || 'Channel configuration load succeeded. No additional details provided.'}
                  </p>
                </div>
              </div>
            )}

            {/* Episode stream simulator list */}
            <div className="flex-1 min-h-[300px] overflow-y-auto max-h-[520px] space-y-2.5 pr-1 custom-scrollbar">
              {isLoading ? (
                <div className="h-full flex flex-col items-center justify-center space-y-4 py-24 text-center">
                  <RefreshCw className="w-7 h-7 text-amber-500 animate-spin" />
                  <div>
                    <span className="text-xs text-slate-500 uppercase tracking-widest font-mono font-bold block mb-1">Processing XML Stream</span>
                    <p className="text-xs text-slate-400">Rearranging playlist indexes &amp; parsing duration parameters...</p>
                  </div>
                </div>
              ) : !feedData ? (
                <div className="h-full flex flex-col items-center justify-center py-24 text-center space-y-3">
                  <Volume2 className="w-8 h-8 text-slate-700 stroke-[1.5]" />
                  <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                    No podcast stream active. Input a URL or choose the demo feed above to test configuration.
                  </p>
                </div>
              ) : (
                <AnimatePresence mode="popLayout">
                  {simulatedItems.map((sim, index) => {
                    const isFiltered = sim.status !== 'kept';
                    let statusBadge = null;

                    if (sim.status === 'filtered_include') {
                      statusBadge = <span className="text-[9px] font-bold font-mono text-amber-500/80 px-2 py-0.5 border border-amber-950 bg-amber-950/30 rounded uppercase tracking-wider">Filtered: Title Pattern Match</span>;
                    } else if (sim.status === 'filtered_exclude') {
                      statusBadge = <span className="text-[9px] font-bold font-mono text-red-400 px-2 py-0.5 border border-red-950 bg-red-950/30 rounded uppercase tracking-wider">Filtered: Exclude Rule</span>;
                    } else if (sim.status === 'filtered_min_duration') {
                      statusBadge = <span className="text-[9px] font-bold font-mono text-indigo-400 px-2 py-0.5 border border-indigo-950 bg-indigo-950/30 rounded uppercase tracking-wider">Filtered: Under Size</span>;
                    } else if (sim.status === 'filtered_max_duration') {
                      statusBadge = <span className="text-[9px] font-bold font-mono text-blue-400 px-2 py-0.5 border border-blue-950 bg-blue-950/30 rounded uppercase tracking-wider">Filtered: Over Size</span>;
                    }

                    return (
                      <motion.div
                        key={`${sim.item.title}-${index}`}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className={`flex gap-3 p-4 rounded border transition-all ${
                          isFiltered 
                            ? 'bg-slate-950/15 border-slate-950 select-none opacity-25 text-slate-600 line-through' 
                            : 'bg-slate-950 border border-slate-800/80 hover:border-slate-750 text-slate-300'
                        }`}
                      >
                        {/* Audio play/order index or removal icon */}
                        <div className="shrink-0">
                          {sim.finalIndex ? (
                            <div className="w-6 h-6 rounded bg-emerald-500 text-slate-950 flex items-center justify-center font-display font-bold text-[11px] shadow-sm shadow-emerald-950/10">
                              {sim.finalIndex}
                            </div>
                          ) : (
                            <div className="w-6 h-6 rounded bg-slate-900 border border-slate-800 text-slate-600 flex items-center justify-center font-display text-xs">
                              ✕
                            </div>
                          )}
                        </div>

                        {/* Title details and timestamps */}
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <h4 className={`text-xs font-bold uppercase tracking-tight truncate max-w-lg ${isFiltered ? 'text-slate-600' : 'text-slate-100'}`}>
                              {sim.item.title}
                            </h4>
                            {statusBadge}
                          </div>
                          
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-500 font-mono">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {sim.item.duration || '0:00'} ({formatSecondsToString(parseDurationToSeconds(sim.item.duration))})
                            </span>
                            <span>•</span>
                            <span>Src Index #{sim.originalIndex + 1}</span>
                            <span>•</span>
                            <span>{formatPubDate(sim.item.pubDate)}</span>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              )}
            </div>

            {/* Nice Info Bar Footer Aligned with Elegant Dark Design template details */}
            <div className="mt-5 pt-4 border-t border-slate-850 flex justify-between items-center text-[9px] text-slate-600 font-mono uppercase tracking-widest">
              <div>Local Caches : Synchronized</div>
              <div className="flex gap-4">
                <span>Build ID: #8C5B</span>
                <span className="text-slate-500/80">Made with ❤️ for Parents</span>
              </div>
            </div>

          </div>
        </section>

      </main>

      {/* Persistent Elegant Dark Action Bar / Floating Copy widgets */}
      <footer className="fixed bottom-0 left-0 right-0 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md px-6 py-4 shadow-2xl z-40">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <span className="text-[9px] font-mono font-bold tracking-widest text-amber-500 flex items-center gap-2 uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              YOUR TRANSMOGRIFIED ENDPOINTS ARE READY
            </span>
            <p className="text-[11px] text-slate-500">
              Copy either encoded link directly into the Yoto podcast player configuration deck.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 flex-1 max-w-4xl">
            {/* Standard parameter URL option */}
            <div className="flex-1 bg-slate-950 border border-slate-800 rounded p-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5 truncate pl-1">
                <span className="text-[9px] font-mono text-slate-500 uppercase block tracking-wider font-bold">Standard Query URI</span>
                <p className="text-xs font-mono text-amber-500/90 truncate w-full max-w-[280px] sm:max-w-[400px]" title={feedProxyQueryUrl}>
                  {feedProxyQueryUrl}
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(feedProxyQueryUrl, 'query')}
                  className="px-3.5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] tracking-wider uppercase transition-all duration-150 cursor-pointer shadow-md"
                >
                  {copiedUrlType === 'query' ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={feedProxyQueryUrl}
                  target="_blank"
                  referrerPolicy="no-referrer"
                  className="p-2 rounded bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-500 hover:text-white transition-all flex items-center justify-center align-middle"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Recommended file path URL option with yoto extension compatibility */}
            <div className="flex-1 bg-slate-950 border border-slate-800 rounded p-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5 truncate pl-1">
                <span className="text-[9px] font-mono text-slate-500 uppercase block tracking-wider font-bold">Extension Resource Path (Best Compatibility)</span>
                <p className="text-xs font-mono text-amber-500/90 truncate w-full max-w-[280px] sm:max-w-[400px]" title={feedProxyPathUrl}>
                  {feedProxyPathUrl}
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(feedProxyPathUrl, 'path')}
                  className="px-3.5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] tracking-wider uppercase transition-all duration-150 cursor-pointer shadow-md"
                >
                  {copiedUrlType === 'path' ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={feedProxyPathUrl}
                  target="_blank"
                  referrerPolicy="no-referrer"
                  className="p-2 rounded bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-500 hover:text-white transition-all flex items-center justify-center align-middle"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
