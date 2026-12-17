import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Clock,
  CloudSun,
  Cuboid,
  FileText,
  Gamepad2,
  Globe,
  Grid2x2,
  Hand,
  Keyboard,
  Layers,
  MapPin,
  Music,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Tv,
  X,
} from 'lucide-react';
import {
  SKVisionEngine,
  type SpatialMode,
  type SpatialWorld,
} from './spatial/skVisionEngine';

type Stage = 'welcome' | 'transitioning' | 'room';

const DRAW_COLORS = ['#6ee7ff', '#ff4f9a', '#ffd23f', '#7dff6a'];

export default function App() {
  const camRef = useRef<HTMLVideoElement | null>(null);
  const envRef = useRef<HTMLCanvasElement | null>(null);
  const glRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef<HTMLCanvasElement | null>(null);
  const handsRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SKVisionEngine | null>(null);

  const [stage, setStage] = useState<Stage>('welcome');
  const [starting, setStarting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [launcherOpen, setLauncherOpen] = useState(false);
  const [showMoreApps, setShowMoreApps] = useState(false);
  const [mode, setMode] = useState<SpatialMode>('ui');
  const [world, setWorld] = useState<SpatialWorld>('room');
  const [flatActive, setFlatActive] = useState(false);
  const [openPanels, setOpenPanels] = useState<string[]>([]);
  const [scoreText, setScoreText] = useState('0 popped · 60s');
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);

  const toastTimerRef = useRef<number>(0);

  useEffect(() => {
    if (
      !camRef.current ||
      !envRef.current ||
      !glRef.current ||
      !fxRef.current ||
      !handsRef.current ||
      !worldRef.current
    ) {
      return;
    }

    const engine = new SKVisionEngine(
      {
        cam: camRef.current,
        env: envRef.current,
        gl: glRef.current,
        fx: fxRef.current,
        hands: handsRef.current,
        world: worldRef.current,
      },
      {
        onToast: (msg) => {
          setToastMsg(msg);
          setToastVisible(true);
          window.clearTimeout(toastTimerRef.current);
          toastTimerRef.current = window.setTimeout(() => setToastVisible(false), 2400);
        },
        onModeChange: (m) => setMode(m),
        onWorldChange: (w) => setWorld(w),
        onToggleLauncher: () => setLauncherOpen((prev) => !prev),
        onCloseLauncher: () => {
          setLauncherOpen(false);
          setShowMoreApps(false);
        },
        onOpenPanelsChange: (keys) => setOpenPanels(keys),
        onScoreChange: (txt) => setScoreText(txt),
        onSnapshot: (url) => setSnapshotUrl(url),
        onFlatModeChange: (active) => setFlatActive(active),
      },
    );

    engineRef.current = engine;

    return () => {
      window.clearTimeout(toastTimerRef.current);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleStart = async () => {
    if (starting || !engineRef.current) return;
    setStarting(true);
    setErrorMsg('');
    setStatusMsg('Preparing spatial room…');

    const result = await engineRef.current.startSession((msg) => setStatusMsg(msg));
    if (!result.ok) {
      setStarting(false);
      setStatusMsg('');
      setErrorMsg(result.error || 'Camera access could not be started.');
      return;
    }

    setStatusMsg('');
    setStage('transitioning');
    window.setTimeout(() => {
      setStage('room');
    }, 450);
  };

  const launchSpatialAction = (act: string) => {
    engineRef.current?.runAction(act);
    setLauncherOpen(false);
    setShowMoreApps(false);
  };

  const handleShareSnapshot = async () => {
    if (!snapshotUrl) return;
    try {
      const blob = await (await fetch(snapshotUrl)).blob();
      const file = new File([blob], 'arz-vision.jpg', { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'ARZ VISION' });
      } else {
        const a = document.createElement('a');
        a.href = snapshotUrl;
        a.download = 'arz-vision.jpg';
        a.click();
      }
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-black select-none font-sans">
      {/* Live Camera Passthrough & Spatial Rendering Layers */}
      <video ref={camRef} id="cam" playsInline muted autoPlay />
      <canvas ref={envRef} id="env" />
      <canvas ref={glRef} id="gl" />
      <div ref={worldRef} id="world" />
      <canvas ref={fxRef} id="fx" />
      <canvas ref={handsRef} id="hands" />

      {/* Subtle Spatial Vignette over Camera Feed */}
      {stage !== 'welcome' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[1] bg-[radial-gradient(circle_at_50%_50%,transparent_55%,rgba(3,6,14,0.45)_100%)]"
        />
      )}

      {/* Toast Notification */}
      <div id="toast" style={{ opacity: toastVisible ? 1 : 0 }}>
        {toastMsg}
      </div>

      {/* Mode Toolbars (Air Draw, Pop Game, Flat Touch Mode) */}
      {stage === 'room' && mode === 'draw' && (
        <div className="tbar" id="drawBar">
          {DRAW_COLORS.map((c, idx) => (
            <button
              key={c}
              className={`sw ${idx === 0 ? 'sel' : ''}`}
              data-act="col"
              data-c={c}
              style={{ background: c }}
              aria-label={`Color ${c}`}
            />
          ))}
          <button data-act="penMode">Free</button>
          <button data-act="undo">Undo</button>
          <button data-act="clearDraw">Clear</button>
          <button data-act="exitMode" className="kgo">
            Done
          </button>
        </div>
      )}

      {stage === 'room' && mode === 'game' && (
        <div className="tbar" id="gameBar">
          <span id="score">{scoreText}</span>
          <button data-act="exitMode" className="kgo">
            Quit
          </button>
        </div>
      )}

      {stage === 'room' && flatActive && (
        <div className="tbar" id="flatBar">
          <span className="px-2 text-sm font-medium text-white/90">
            Touch mode active
          </span>
          <button data-act="flatOff" className="kgo">
            Done
          </button>
        </div>
      )}

      {/* Step 5: Floating App Launcher */}
      {stage === 'room' && launcherOpen && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => {
              setLauncherOpen(false);
              setShowMoreApps(false);
            }}
          />
          <div
            data-ui="launcher"
            role="dialog"
            aria-label="ARZ VISION App Launcher"
            className="fixed left-1/2 bottom-[calc(max(24px,env(safe-area-inset-bottom))+84px)] -translate-x-1/2 z-30 w-[min(92vw,440px)] max-h-[70vh] overflow-y-auto rounded-[32px] bg-[#101520]/75 backdrop-blur-3xl border border-white/20 p-5 shadow-[0_32px_90px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.22)] animate-[pop_0.28s_cubic-bezier(0.16,1,0.3,1)]"
          >
            <div className="flex items-center justify-between mb-4 px-1">
              <span className="text-sm font-medium tracking-wide text-white/80">
                ARZ VISION
              </span>
              <button
                type="button"
                aria-label="Close launcher"
                onClick={() => {
                  setLauncherOpen(false);
                  setShowMoreApps(false);
                }}
                className="w-9 h-9 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 border border-white/15 text-white/80 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Primary Integrated Apps: Browser & YouTube */}
            <div className="grid grid-cols-2 gap-3 mb-4">
              <button
                type="button"
                data-act="webHere"
                className="group flex flex-col items-start gap-3 p-4 rounded-[22px] bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 hover:border-[#6ee7ff]/60 text-left transition-all duration-200 cursor-pointer"
              >
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center shadow-lg shadow-blue-500/25">
                  <Globe className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-white">Browser</div>
                  <div className="text-xs text-white/60">Web & search</div>
                </div>
              </button>

              <button
                type="button"
                data-act="ytHere"
                className="group flex flex-col items-start gap-3 p-4 rounded-[22px] bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 hover:border-[#6ee7ff]/60 text-left transition-all duration-200 cursor-pointer"
              >
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 flex items-center justify-center shadow-lg shadow-red-500/25">
                  <Play className="w-5 h-5 text-white fill-white" />
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-white">YouTube</div>
                  <div className="text-xs text-white/60">Search & watch</div>
                </div>
              </button>
            </div>

            {/* Secondary Clean Spatial Row */}
            <div className="grid grid-cols-4 gap-2">
              <LauncherTile
                icon={<CloudSun className="w-5 h-5" />}
                label="Weather"
                act="wxHere"
              />
              <LauncherTile
                icon={<Clock className="w-5 h-5" />}
                label="Clock"
                act="clockHere"
              />
              <LauncherTile
                icon={<Cuboid className="w-5 h-5" />}
                label="3D Object"
                act="obj"
              />
              <button
                type="button"
                onClick={() => setShowMoreApps((v) => !v)}
                className={`flex flex-col items-center justify-center gap-1.5 py-3 px-1 rounded-2xl border transition-all cursor-pointer ${
                  showMoreApps
                    ? 'bg-[#6ee7ff]/20 border-[#6ee7ff]/60 text-white'
                    : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/10 text-white/80'
                }`}
              >
                <Grid2x2 className="w-5 h-5" />
                <span className="text-[11px] font-medium">
                  {showMoreApps ? 'Less' : 'More'}
                </span>
              </button>
            </div>

            {/* Preserved SK-Vision Spatial Suite (Expanded on demand) */}
            {showMoreApps && (
              <div className="mt-3 pt-3 border-t border-white/12 grid grid-cols-4 gap-2">
                <LauncherTile
                  icon={<Music className="w-5 h-5 text-emerald-400" />}
                  label="Spotify"
                  act="spotify"
                />
                <LauncherTile
                  icon={<MapPin className="w-5 h-5 text-green-400" />}
                  label="Maps"
                  act="maps"
                />
                <LauncherTile
                  icon={<TrendingUp className="w-5 h-5 text-teal-300" />}
                  label="Markets"
                  act="stHere"
                />
                <LauncherTile
                  icon={<Keyboard className="w-5 h-5 text-slate-200" />}
                  label="Keyboard"
                  act="kb"
                />
                <LauncherTile
                  icon={<Pencil className="w-5 h-5 text-pink-400" />}
                  label="Air Draw"
                  act="draw"
                />
                <LauncherTile
                  icon={<Gamepad2 className="w-5 h-5 text-amber-300" />}
                  label="Pop Game"
                  act="game"
                />
                <LauncherTile
                  icon={<Sparkles className="w-5 h-5 text-violet-300" />}
                  label={world === 'room' ? 'Space' : 'Room'}
                  act="worldT"
                />
                <LauncherTile
                  icon={<Tv className="w-5 h-5 text-indigo-300" />}
                  label="PS5 Cast"
                  act="psHere"
                />
                <LauncherTile
                  icon={<Camera className="w-5 h-5 text-orange-300" />}
                  label="Snapshot"
                  act="snap"
                />
                <LauncherTile
                  icon={<Hand className="w-5 h-5 text-cyan-300" />}
                  label="Gestures"
                  act="infoHere"
                />
                <LauncherTile
                  icon={<RotateCcw className="w-5 h-5 text-white/80" />}
                  label="Recenter"
                  act="recenter"
                />
                {openPanels.length > 0 && (
                  <LauncherTile
                    icon={<Layers className="w-5 h-5 text-rose-300" />}
                    label="Clear All"
                    act="closeAllPanels"
                  />
                )}
              </div>
            )}

            {openPanels.length > 0 && (
              <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between px-1">
                <span className="text-xs text-white/55">
                  {openPanels.length} active spatial {openPanels.length === 1 ? 'window' : 'windows'}
                </span>
                <button
                  type="button"
                  onClick={() => launchSpatialAction('closeAllPanels')}
                  className="text-xs font-medium text-[#6ee7ff] hover:underline cursor-pointer"
                >
                  Close all
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Step 4: Single Floating Document Icon over the Camera Background */}
      {stage === 'room' && mode === 'ui' && !flatActive && (
        <div
          data-ui="doc-icon"
          className="fixed left-1/2 bottom-[max(24px,env(safe-area-inset-bottom))] -translate-x-1/2 z-30"
        >
          <button
            type="button"
            data-act="toggleLauncher"
            aria-label="Open App Launcher"
            aria-expanded={launcherOpen}
            className={`group relative w-16 h-16 rounded-[22px] flex items-center justify-center backdrop-blur-2xl border transition-all duration-300 cursor-pointer ${
              launcherOpen
                ? 'bg-[#6ee7ff]/25 border-[#6ee7ff]/70 scale-95 shadow-[0_0_32px_rgba(110,231,255,0.35)]'
                : 'bg-white/[0.14] hover:bg-white/[0.22] border-white/25 hover:scale-105 shadow-[0_16px_44px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.35)]'
            }`}
          >
            <FileText
              className={`w-7 h-7 transition-transform duration-300 ${
                launcherOpen ? 'text-[#6ee7ff] scale-95' : 'text-white group-hover:scale-105'
              }`}
              strokeWidth={1.75}
            />
          </button>
        </div>
      )}

      {/* Snapshot Modal */}
      {snapshotUrl && (
        <div id="shot">
          <img src={snapshotUrl} alt="ARZ VISION snapshot" />
          <p className="text-sm text-white/75">Snapshot captured from your spatial room</p>
          <div className="flex gap-3 justify-center">
            <button
              type="button"
              onClick={handleShareSnapshot}
              className="px-6 py-3 rounded-full bg-[#6ee7ff] text-[#031018] font-semibold text-sm cursor-pointer"
            >
              Save / Share
            </button>
            <button
              type="button"
              onClick={() => setSnapshotUrl(null)}
              className="px-6 py-3 rounded-full bg-white/12 border border-white/20 text-white font-medium text-sm cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Step 1: Clean, Premium ARZ VISION Welcome Screen with One Start Button */}
      {stage !== 'room' && (
        <div
          className={`fixed inset-0 z-40 flex items-center justify-center p-6 bg-[radial-gradient(120%_80%_at_50%_0%,#11273d_0%,#04070d_62%)] transition-all duration-500 ease-out ${
            stage === 'transitioning'
              ? 'opacity-0 scale-[1.03] pointer-events-none'
              : 'opacity-100 scale-100'
          }`}
        >
          <div className="w-full max-w-md rounded-[32px] bg-white/[0.06] backdrop-blur-3xl border border-white/15 p-8 sm:p-10 text-center shadow-[0_32px_90px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.2)]">
            <h1 className="text-4xl sm:text-[44px] font-semibold tracking-tight text-white leading-tight">
              ARZ <span className="text-[#6ee7ff]">VISION</span>
            </h1>
            <p className="mt-3 text-sm sm:text-base text-white/70 leading-relaxed max-w-xs mx-auto">
              Spatial mixed reality in your room. Enter passthrough to launch floating browser and media windows.
            </p>

            <button
              type="button"
              onClick={handleStart}
              disabled={starting}
              className="mt-8 w-full min-h-[54px] rounded-full bg-[#6ee7ff] hover:bg-[#8beeff] active:scale-[0.98] disabled:opacity-60 disabled:cursor-wait text-[#031018] font-semibold text-base tracking-wide shadow-[0_12px_32px_rgba(110,231,255,0.28)] transition-all duration-200 cursor-pointer"
            >
              {starting ? 'Starting…' : 'Start'}
            </button>

            {statusMsg && !errorMsg && (
              <p className="mt-4 text-xs sm:text-sm text-[#9fe9ff] font-medium">
                {statusMsg}
              </p>
            )}

            {errorMsg && (
              <p
                role="alert"
                className="mt-4 rounded-2xl bg-rose-500/12 border border-rose-400/25 px-4 py-3 text-xs sm:text-sm text-rose-200 leading-relaxed"
              >
                {errorMsg}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function LauncherTile({
  icon,
  label,
  act,
}: {
  icon: React.ReactNode;
  label: string;
  act: string;
}) {
  return (
    <button
      type="button"
      data-act={act}
      className="flex flex-col items-center justify-center gap-1.5 py-3 px-1 rounded-2xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 hover:border-[#6ee7ff]/50 text-white/90 transition-all cursor-pointer"
    >
      {icon}
      <span className="text-[11px] font-medium whitespace-nowrap truncate max-w-full">
        {label}
      </span>
    </button>
  );
}
