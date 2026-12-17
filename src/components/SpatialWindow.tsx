import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Minus, X } from 'lucide-react';

export interface WindowGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SpatialWindowProps {
  title: string;
  icon: React.ReactNode;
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
  children: (isInteracting: boolean) => React.ReactNode;
}

export function SpatialWindow({
  title,
  icon,
  isOpen,
  isMinimized,
  isMaximized,
  zIndex,
  geometry,
  parallax = { x: 0, y: 0 },
  onFocus,
  onGeometryChange,
  onMinimize,
  onToggleMaximize,
  onClose,
  children,
}: SpatialWindowProps) {
  const [visible, setVisible] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const dragStateRef = useRef<{
    type: 'move' | 'resize';
    startX: number;
    startY: number;
    startGeom: WindowGeometry;
  } | null>(null);

  // Trigger smooth opening animation on mount/open
  useEffect(() => {
    if (isOpen && !isMinimized) {
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    }
    setVisible(false);
  }, [isOpen, isMinimized]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;

      if (st.type === 'move') {
        const nextX = Math.max(8, Math.min(vw - st.startGeom.width - 8, st.startGeom.x + dx));
        const nextY = Math.max(8, Math.min(vh - 72, st.startGeom.y + dy));
        onGeometryChange({ ...st.startGeom, x: nextX, y: nextY });
      } else {
        const minW = vw < 520 ? 290 : 360;
        const minH = 260;
        const maxW = vw - st.startGeom.x - 12;
        const maxH = vh - st.startGeom.y - 12;
        const nextW = Math.max(minW, Math.min(maxW, st.startGeom.width + dx));
        const nextH = Math.max(minH, Math.min(maxH, st.startGeom.height + dy));
        onGeometryChange({ ...st.startGeom, width: nextW, height: nextH });
      }
    };

    const handlePointerUp = () => {
      if (!dragStateRef.current) return;
      dragStateRef.current = null;
      setInteracting(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [onGeometryChange]);

  // Hidden or minimized windows render zero visible content
  if (!isOpen || isMinimized) {
    return null;
  }

  const startMove = (e: React.PointerEvent) => {
    if (isMaximized) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    onFocus();
    dragStateRef.current = {
      type: 'move',
      startX: e.clientX,
      startY: e.clientY,
      startGeom: geometry,
    };
    setInteracting(true);
  };

  const startResize = (e: React.PointerEvent) => {
    if (isMaximized) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus();
    dragStateRef.current = {
      type: 'resize',
      startX: e.clientX,
      startY: e.clientY,
      startGeom: geometry,
    };
    setInteracting(true);
  };

  const frameStyle: React.CSSProperties = isMaximized
    ? {
        left: 16,
        top: 16,
        width: 'calc(100vw - 32px)',
        height: 'calc(100dvh - 104px)',
        zIndex,
      }
    : {
        left: geometry.x,
        top: geometry.y,
        width: geometry.width,
        height: geometry.height,
        zIndex,
        transform: visible
          ? `translate3d(${parallax.x}px, ${parallax.y}px, 0) scale(1)`
          : 'translate3d(0, 14px, 0) scale(0.95)',
      };

  return (
    <section
      aria-label={`${title} window`}
      onPointerDown={() => onFocus()}
      style={frameStyle}
      className={`pointer-events-auto fixed flex flex-col overflow-hidden rounded-[26px] bg-[#0e131e]/82 backdrop-blur-3xl border border-white/18 shadow-[0_28px_80px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.2)] ${
        interacting
          ? 'transition-none ring-1 ring-[#6ee7ff]/50'
          : 'transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]'
      } ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      {/* Small, elegant title bar */}
      <header
        onPointerDown={startMove}
        onDoubleClick={onToggleMaximize}
        className={`flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10 bg-white/[0.04] select-none touch-none ${
          isMaximized ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex items-center justify-center w-6 h-6 rounded-lg bg-white/10 text-white/90 shrink-0">
            {icon}
          </span>
          <span className="text-sm font-medium text-white/90 truncate">{title}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-act="win-min"
            onClick={onMinimize}
            aria-label={`Minimize ${title}`}
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center bg-white/[0.07] hover:bg-white/20 text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-act="win-max"
            onClick={onToggleMaximize}
            aria-label={isMaximized ? `Restore ${title}` : `Maximize ${title}`}
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center bg-white/[0.07] hover:bg-white/20 text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            {isMaximized ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            data-act="win-close"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center bg-white/[0.07] hover:bg-rose-500/80 text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Window Content */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        {children(interacting)}
      </div>

      {/* Visible Corner Resize Handle */}
      {!isMaximized && (
        <button
          type="button"
          onPointerDown={startResize}
          aria-label={`Resize ${title}`}
          className="absolute right-1.5 bottom-1.5 z-20 w-7 h-7 flex items-end justify-end p-1 rounded-br-2xl text-white/45 hover:text-[#6ee7ff] cursor-nwse-resize touch-none transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path
              d="M12.5 5.5L5.5 12.5M12.5 9.5L9.5 12.5"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
    </section>
  );
}
