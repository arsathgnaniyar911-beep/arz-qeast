import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Globe, Play } from 'lucide-react';
import { BrowserWindow } from './components/BrowserWindow';
import { YouTubeWindow } from './components/YouTubeWindow';
import { type WindowGeometry } from './components/SpatialWindow';
import { SKVisionEngine } from './spatial/skVisionEngine';

type Stage = 'welcome' | 'transitioning' | 'room';
type AppId = 'browser' | 'youtube';

interface AppWindowState {
  isOpen: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
  geometry: WindowGeometry;
}

function getDefaultGeometry(app: AppId, otherOpen: boolean): WindowGeometry {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  if (vw < 640) {
    const width = Math.max(296, vw - 24);
    const height = Math.max(320, Math.min(480, Math.round(vh * 0.62)));
    const offset = otherOpen ? 14 : 0;
    return {
      x: 12,
      y: Math.max(16, Math.round((vh - height) / 2) - 28 + offset),
      width,
      height,
    };
  }

  const width = app === 'browser' ? Math.min(640, vw - 64) : Math.min(620, vw - 64);
  const height = app === 'browser' ? Math.min(500, vh - 140) : Math.min(460, vh - 140);
  const baseX = Math.round((vw - width) / 2);
  const baseY = Math.max(28, Math.round((vh - height) / 2) - 30);
  const offset = otherOpen ? (app === 'browser' ? -36 : 36) : 0;

  return {
    x: Math.max(16, Math.min(vw - width - 16, baseX + offset)),
    y: Math.max(16, Math.min(vh - height - 96, baseY + (otherOpen ? 24 : 0))),
    width,
    height,
  };
}

export default function App() {
  const camRef = useRef<HTMLVideoElement | null>(null);
  const handsRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SKVisionEngine | null>(null);
  const topZRef = useRef(20);

  const [stage, setStage] = useState<Stage>('welcome');
  const [starting, setStarting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [launcherOpen, setLauncherOpen] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  const [windows, setWindows] = useState<Record<AppId, AppWindowState>>(() => ({
    browser: {
      isOpen: false,
      isMinimized: false,
      isMaximized: false,
      zIndex: 20,
      geometry: getDefaultGeometry('browser', false),
    },
    youtube: {
      isOpen: false,
      isMinimized: false,
      isMaximized: false,
      zIndex: 21,
      geometry: getDefaultGeometry('youtube', false),
    },
  }));

  useEffect(() => {
    if (!camRef.current || !handsRef.current) return;

    const engine = new SKVisionEngine(
      {
        cam: camRef.current,
        hands: handsRef.current,
      },
      {
        onParallax: (x, y) => setParallax({ x, y }),
        onToggleLauncher: () => setLauncherOpen((prev) => !prev),
        onCloseLauncher: () => setLauncherOpen(false),
      },
    );

    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleStart = async () => {
    if (starting || !engineRef.current) return;
    setStarting(true);
    setErrorMsg('');
    setStatusMsg('Requesting camera permission…');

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

  const focusWindow = useCallback((app: AppId) => {
    topZRef.current += 1;
    const nextZ = topZRef.current;
    setWindows((prev) => ({
      ...prev,
      [app]: { ...prev[app], zIndex: nextZ },
    }));
  }, []);

  const openApp = useCallback((app: AppId) => {
    setLauncherOpen(false);
    topZRef.current += 1;
    const nextZ = topZRef.current;
    setWindows((prev) => {
      const other: AppId = app === 'browser' ? 'youtube' : 'browser';
      const otherVisible = prev[other].isOpen && !prev[other].isMinimized;
      const current = prev[app];
      return {
        ...prev,
        [app]: {
          ...current,
          isOpen: true,
          isMinimized: false,
          zIndex: nextZ,
          geometry: current.isOpen ? current.geometry : getDefaultGeometry(app, otherVisible),
        },
      };
    });
  }, []);

  const updateGeometry = useCallback((app: AppId, geometry: WindowGeometry) => {
    setWindows((prev) => ({
      ...prev,
      [app]: { ...prev[app], geometry },
    }));
  }, []);

  const minimizeWindow = useCallback((app: AppId) => {
    setWindows((prev) => ({
      ...prev,
      [app]: { ...prev[app], isMinimized: true },
    }));
  }, []);

  const toggleMaximize = useCallback((app: AppId) => {
    topZRef.current += 1;
    const nextZ = topZRef.current;
    setWindows((prev) => ({
      ...prev,
      [app]: { ...prev[app], isMaximized: !prev[app].isMaximized, zIndex: nextZ },
    }));
  }, []);

  const closeWindow = useCallback((app: AppId) => {
    setWindows((prev) => ({
      ...prev,
      [app]: {
        ...prev[app],
        isOpen: false,
        isMinimized: false,
        isMaximized: false,
      },
    }));
  }, []);

  const anyWindowVisible =
    (windows.browser.isOpen && !windows.browser.isMinimized) ||
    (windows.youtube.isOpen && !windows.youtube.isMinimized);

  const minimizedApps = (['browser', 'youtube'] as AppId[]).filter(
    (app) => windows[app].isOpen && windows[app].isMinimized,
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-black select-none font-sans">
      {/* Live Camera Feed Background */}
      <video ref={camRef} id="cam" playsInline muted autoPlay />
      <canvas ref={handsRef} id="hands" />

      {/* Subtle Ambient Vignette over Camera Feed */}
      {stage !== 'welcome' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[1] bg-[radial-gradient(circle_at_50%_50%,transparent_55%,rgba(3,6,14,0.42)_100%)]"
        />
      )}

      {/* Step 4: Individual Floating App Windows (Rendered only when open & not minimized) */}
      {stage === 'room' && (
        <>
          <BrowserWindow
            isOpen={windows.browser.isOpen}
            isMinimized={windows.browser.isMinimized}
            isMaximized={windows.browser.isMaximized}
            zIndex={windows.browser.zIndex}
            geometry={windows.browser.geometry}
            parallax={parallax}
            onFocus={() => focusWindow('browser')}
            onGeometryChange={(g) => updateGeometry('browser', g)}
            onMinimize={() => minimizeWindow('browser')}
            onToggleMaximize={() => toggleMaximize('browser')}
            onClose={() => closeWindow('browser')}
          />

          <YouTubeWindow
            isOpen={windows.youtube.isOpen}
            isMinimized={windows.youtube.isMinimized}
            isMaximized={windows.youtube.isMaximized}
            zIndex={windows.youtube.zIndex}
            geometry={windows.youtube.geometry}
            parallax={parallax}
            onFocus={() => focusWindow('youtube')}
            onGeometryChange={(g) => updateGeometry('youtube', g)}
            onMinimize={() => minimizeWindow('youtube')}
            onToggleMaximize={() => toggleMaximize('youtube')}
            onClose={() => closeWindow('youtube')}
          />
        </>
      )}

      {/* Step 3: Floating App Launcher (Browser & YouTube only) */}
      {stage === 'room' && launcherOpen && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-20"
            onClick={() => setLauncherOpen(false)}
          />
          <div
            role="dialog"
            aria-label="App Launcher"
            style={{
              transform: `translate3d(calc(-50% + ${parallax.x * 0.4}px), ${parallax.y * 0.4}px, 0)`,
            }}
            className={`fixed left-1/2 z-30 rounded-[30px] bg-[#101521]/78 backdrop-blur-3xl border border-white/20 p-4 shadow-[0_28px_80px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.22)] animate-[launcherIn_0.22s_cubic-bezier(0.16,1,0.3,1)] ${
              anyWindowVisible
                ? 'bottom-[calc(max(20px,env(safe-area-inset-bottom))+78px)]'
                : 'top-[calc(58%-186px)]'
            }`}
          >
            <div className="flex items-center gap-4">
              <button
                type="button"
                data-act="launch-browser"
                onClick={() => openApp('browser')}
                className="group flex flex-col items-center gap-2.5 w-28 py-4 px-3 rounded-[22px] bg-white/[0.06] hover:bg-white/[0.15] border border-white/12 hover:border-[#6ee7ff]/65 transition-all duration-200 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center shadow-lg shadow-blue-500/25 group-hover:scale-105 transition-transform">
                  <Globe className="w-6 h-6 text-white" />
                </span>
                <span className="text-sm font-medium text-white">Browser</span>
              </button>

              <button
                type="button"
                data-act="launch-youtube"
                onClick={() => openApp('youtube')}
                className="group flex flex-col items-center gap-2.5 w-28 py-4 px-3 rounded-[22px] bg-white/[0.06] hover:bg-white/[0.15] border border-white/12 hover:border-[#6ee7ff]/65 transition-all duration-200 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 flex items-center justify-center shadow-lg shadow-red-500/25 group-hover:scale-105 transition-transform">
                  <Play className="w-6 h-6 text-white fill-white" />
                </span>
                <span className="text-sm font-medium text-white">YouTube</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Step 2: Single Floating Document Icon (centered slightly below eye level when room is empty) */}
      {stage === 'room' && (
        <div
          style={{
            transform: `translate3d(calc(-50% + ${parallax.x * 0.35}px), ${
              anyWindowVisible ? '0px' : '-50%'
            }, 0)`,
          }}
          className={`fixed left-1/2 z-30 flex items-center gap-2.5 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            anyWindowVisible
              ? 'bottom-[max(20px,env(safe-area-inset-bottom))]'
              : 'top-[58%]'
          }`}
        >
          <button
            type="button"
            data-act="toggle-launcher"
            aria-label="Open App Launcher"
            aria-expanded={launcherOpen}
            onClick={() => setLauncherOpen((prev) => !prev)}
            className={`group w-16 h-16 rounded-[22px] flex items-center justify-center backdrop-blur-2xl border transition-all duration-250 cursor-pointer ${
              launcherOpen
                ? 'bg-[#6ee7ff]/24 border-[#6ee7ff]/75 scale-95 shadow-[0_0_32px_rgba(110,231,255,0.32)]'
                : 'bg-white/[0.14] hover:bg-white/[0.22] border-white/25 hover:scale-105 shadow-[0_18px_46px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.34)]'
            }`}
          >
            <FileText
              className={`w-7 h-7 transition-transform duration-200 ${
                launcherOpen ? 'text-[#6ee7ff]' : 'text-white group-hover:scale-105'
              }`}
              strokeWidth={1.75}
            />
          </button>

          {/* Minimized window restore chips appear ONLY after user minimizes an open window */}
          {minimizedApps.map((app) => (
            <button
              key={app}
              type="button"
              onClick={() => openApp(app)}
              aria-label={`Restore ${app === 'browser' ? 'Browser' : 'YouTube'}`}
              className="h-11 px-4 rounded-full bg-[#101521]/78 hover:bg-[#1a2234]/90 backdrop-blur-2xl border border-white/20 text-xs font-medium text-white inline-flex items-center gap-2 shadow-[0_12px_32px_rgba(0,0,0,0.45)] transition-all cursor-pointer"
            >
              {app === 'browser' ? (
                <Globe className="w-3.5 h-3.5 text-sky-300" />
              ) : (
                <Play className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
              )}
              <span>{app === 'browser' ? 'Browser' : 'YouTube'}</span>
            </button>
          ))}
        </div>
      )}

      {/* Step 1: Clean ARZ VISION Welcome Screen with One Start Button */}
      {stage !== 'room' && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-6 bg-[radial-gradient(120%_80%_at_50%_0%,#11273d_0%,#04070d_62%)] transition-all duration-500 ease-out ${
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
              Spatial camera workspace. Enter your room to launch floating Browser and YouTube windows.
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
