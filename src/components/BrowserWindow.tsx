import React, { useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, Globe, RotateCw } from 'lucide-react';
import { SpatialWindow, type WindowGeometry } from './SpatialWindow';

const BOOKMARKS: Array<{ name: string; url: string }> = [
  { name: 'Wikipedia', url: 'https://en.m.wikipedia.org/wiki/Virtual_reality' },
  { name: 'Maps', url: 'https://maps.google.com/maps?q=Coimbatore&output=embed' },
  {
    name: 'OpenStreetMap',
    url: 'https://www.openstreetmap.org/export/embed.html?bbox=76.90,10.98,77.02,11.06&layer=mapnik',
  },
  { name: 'Hacker News', url: 'https://news.ycombinator.com/' },
  { name: 'Example', url: 'https://example.com/' },
];

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'https://en.m.wikipedia.org/wiki/Main_Page';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/\.[a-z]{2,}(\/|$)/i.test(trimmed) && !/\s/.test(trimmed)) {
    return 'https://' + trimmed;
  }
  return 'https://en.m.wikipedia.org/w/index.php?search=' + encodeURIComponent(trimmed);
}

interface BrowserWindowProps {
  isOpen: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
  geometry: WindowGeometry;
  parallax?: { x: number; y: number };
  onFocus: () => void;
  onGeometryChange: (next: WindowGeometry) => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export function BrowserWindow({
  isOpen,
  isMinimized,
  isMaximized,
  zIndex,
  geometry,
  parallax,
  onFocus,
  onGeometryChange,
  onMinimize,
  onToggleMaximize,
  onClose,
}: BrowserWindowProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [history, setHistory] = useState<string[]>([
    'https://en.m.wikipedia.org/wiki/Main_Page',
  ]);
  const [currentUrl, setCurrentUrl] = useState('https://en.m.wikipedia.org/wiki/Main_Page');
  const [inputVal, setInputVal] = useState('https://en.m.wikipedia.org/wiki/Main_Page');
  const [reloadNonce, setReloadNonce] = useState(0);

  const navigate = (raw: string, pushHistory = true) => {
    const nextUrl = normalizeUrl(raw);
    setCurrentUrl(nextUrl);
    setInputVal(nextUrl);
    if (pushHistory) {
      setHistory((prev) =>
        prev[prev.length - 1] === nextUrl ? prev : [...prev, nextUrl],
      );
    }
  };

  const handleBack = () => {
    if (history.length <= 1) return;
    const nextHist = history.slice(0, -1);
    const prevUrl = nextHist[nextHist.length - 1];
    setHistory(nextHist);
    setCurrentUrl(prevUrl);
    setInputVal(prevUrl);
  };

  const handleReload = () => {
    setReloadNonce((n) => n + 1);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(inputVal, true);
  };

  return (
    <SpatialWindow
      title="Browser"
      icon={<Globe className="w-3.5 h-3.5 text-sky-300" />}
      isOpen={isOpen}
      isMinimized={isMinimized}
      isMaximized={isMaximized}
      zIndex={zIndex}
      geometry={geometry}
      parallax={parallax}
      onFocus={onFocus}
      onGeometryChange={onGeometryChange}
      onMinimize={onMinimize}
      onToggleMaximize={onToggleMaximize}
      onClose={onClose}
    >
      {(isInteracting) => (
        <div className="flex flex-col flex-1 min-h-0 p-3 gap-2.5">
          {/* Address / Search Bar */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleBack}
              disabled={history.length <= 1}
              aria-label="Back"
              className="w-9 h-9 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white transition-colors shrink-0 cursor-pointer disabled:cursor-default"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleReload}
              aria-label="Reload"
              className="w-9 h-9 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
            </button>

            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="Enter URL or search…"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="off"
              className="flex-1 min-w-0 h-9 px-4 rounded-full bg-white/10 border border-white/15 focus:border-[#6ee7ff]/70 text-xs sm:text-sm text-white placeholder:text-white/45 outline-none transition-colors"
            />

            <button
              type="submit"
              className="h-9 px-4 rounded-full bg-[#6ee7ff] hover:bg-[#8deeff] text-[#031018] text-xs font-semibold shrink-0 transition-colors cursor-pointer"
            >
              Go
            </button>

            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open in new browser tab"
              aria-label="Open in new browser tab"
              className="w-9 h-9 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </form>

          {/* Embedded Page Frame */}
          <div className="relative flex-1 min-h-0 rounded-2xl overflow-hidden bg-white border border-white/10">
            <iframe
              key={`${currentUrl}-${reloadNonce}`}
              ref={iframeRef}
              src={currentUrl}
              title="Spatial Browser"
              referrerPolicy="no-referrer"
              className={`relative z-10 w-full h-full border-0 bg-transparent ${
                isInteracting ? 'pointer-events-none' : 'pointer-events-auto'
              }`}
            />
            <div className="absolute inset-x-4 bottom-4 z-0 text-center text-xs text-slate-600 pointer-events-none">
              Blank page? That site blocks embedded frames — tap the external link icon above to open it in a tab.
            </div>
          </div>

          {/* Quick Bookmarks (Preserved from SK-Vision) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-6">
            {BOOKMARKS.map((bm) => (
              <button
                key={bm.name}
                type="button"
                onClick={() => navigate(bm.url, true)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                  currentUrl === bm.url
                    ? 'bg-[#6ee7ff]/20 border-[#6ee7ff]/60 text-[#6ee7ff]'
                    : 'bg-white/[0.07] hover:bg-white/[0.14] border-white/10 text-white/80'
                }`}
              >
                {bm.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </SpatialWindow>
  );
}
