import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Play, Pause, RotateCcw, RotateCw, Search, Volume2, VolumeX } from 'lucide-react';
import { SpatialWindow, type WindowGeometry } from './SpatialWindow';

interface VideoPreset {
  title: string;
  tags: string;
  id: string;
}

const YT_PRESETS: VideoPreset[] = [
  { title: 'Big Buck Bunny', tags: 'animation short film demo', id: 'aqz-KE-bpKQ' },
  { title: 'ISS Earth Live', tags: 'space earth nasa live', id: 'P9C25Un7xaM' },
  { title: 'Lofi Beats', tags: 'music chill study lofi beats', id: 'jfKfPfyJRdk' },
  { title: '4K Nature', tags: 'nature forest relaxing 4k landscape', id: 'BHACKCNDMW8' },
  { title: 'Ocean Reef 4K', tags: 'ocean coral underwater sea fish', id: 'Nep1qytq9JM' },
];

export function parseYouTubeId(input: string): string | null {
  const s = (input || '').trim();
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : /^[\w-]{11}$/.test(s) ? s : null;
}

interface YouTubeWindowProps {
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

export function YouTubeWindow({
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
}: YouTubeWindowProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [videoId, setVideoId] = useState('aqz-KE-bpKQ');
  const [query, setQuery] = useState('');
  const [searchPrompt, setSearchPrompt] = useState<string | null>(null);
  const [ytState, setYtState] = useState(-1);
  const [ytTime, setYtTime] = useState(0);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!/youtube/.test(e.origin)) return;
      let d: any;
      try {
        d = JSON.parse(e.data);
      } catch {
        return;
      }
      const info = d && d.info;
      if (!info || typeof info !== 'object') return;
      if ('playerState' in info) setYtState(info.playerState);
      if ('currentTime' in info) setYtTime(info.currentTime);
      if ('muted' in info) setMuted(info.muted);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  const ytCmd = (func: string, args: unknown[] = []) => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      '*',
    );
  };

  const loadVideo = (id: string) => {
    setVideoId(id);
    setMuted(true);
    setYtState(-1);
    setYtTime(0);
    setSearchPrompt(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = query.trim();
    if (!val) return;
    const directId = parseYouTubeId(val);
    if (directId) {
      loadVideo(directId);
      return;
    }

    const lower = val.toLowerCase();
    const presetMatch = YT_PRESETS.find(
      (p) => p.title.toLowerCase().includes(lower) || p.tags.includes(lower),
    );
    if (presetMatch) {
      loadVideo(presetMatch.id);
      return;
    }

    setSearchPrompt(val);
  };

  const originParam =
    typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null'
      ? '&origin=' + encodeURIComponent(window.location.origin)
      : '';

  const embedSrc = `https://www.youtube.com/embed/${videoId}?enablejsapi=1&playsinline=1&rel=0&mute=1${originParam}`;

  return (
    <SpatialWindow
      title="YouTube"
      icon={<Play className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />}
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
      onClose={() => {
        ytCmd('pauseVideo');
        onClose();
      }}
    >
      {(isInteracting) => (
        <div className="flex flex-col flex-1 min-h-0 p-3 gap-2.5">
          {/* Search / Paste Link Bar */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search or paste YouTube link / ID…"
                autoComplete="off"
                className="w-full h-9 pl-9 pr-4 rounded-full bg-white/10 border border-white/15 focus:border-[#6ee7ff]/70 text-xs sm:text-sm text-white placeholder:text-white/45 outline-none transition-colors"
              />
            </div>
            <button
              type="submit"
              className="h-9 px-4 rounded-full bg-[#6ee7ff] hover:bg-[#8deeff] text-[#031018] text-xs font-semibold shrink-0 transition-colors cursor-pointer"
            >
              Play
            </button>
          </form>

          {searchPrompt && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.08] border border-white/12 text-xs text-white/85">
              <span className="truncate">
                Search YouTube for “{searchPrompt}”, then paste any video link above.
              </span>
              <a
                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
                  searchPrompt,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#6ee7ff] font-medium whitespace-nowrap hover:underline"
              >
                Open search <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          {/* Embedded YouTube Player */}
          <div className="relative flex-1 min-h-0 rounded-2xl overflow-hidden bg-black border border-white/10">
            <iframe
              key={videoId}
              ref={iframeRef}
              src={embedSrc}
              onLoad={() =>
                iframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
                  '*',
                )
              }
              title="YouTube Player"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              className={`w-full h-full border-0 block ${
                isInteracting ? 'pointer-events-none' : 'pointer-events-auto'
              }`}
            />
          </div>

          {/* Playback Controls + Quick Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => ytCmd('seekTo', [Math.max(0, ytTime - 10), true])}
                className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> 10s
              </button>
              <button
                type="button"
                onClick={() => ytCmd(ytState === 1 ? 'pauseVideo' : 'playVideo')}
                className="h-8 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {ytState === 1 ? (
                  <>
                    <Pause className="w-3.5 h-3.5" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-white" /> Play
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => ytCmd('seekTo', [ytTime + 10, true])}
                className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                10s <RotateCw className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  ytCmd(muted ? 'unMute' : 'mute');
                  setMuted((m) => !m);
                }}
                aria-label={muted ? 'Unmute video' : 'Mute video'}
                className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                {muted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5" /> Sound
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#6ee7ff]" /> Mute
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              {YT_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => loadVideo(p.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                    videoId === p.id
                      ? 'bg-[#6ee7ff]/20 border-[#6ee7ff]/60 text-[#6ee7ff]'
                      : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/10 text-white/75'
                  }`}
                >
                  {p.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </SpatialWindow>
  );
}
