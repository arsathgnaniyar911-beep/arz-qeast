import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';

export type SpatialMode = 'ui' | 'draw' | 'game';
export type SpatialWorld = 'room' | 'space';

export interface SpatialEngineCallbacks {
  onToast?: (msg: string) => void;
  onModeChange?: (mode: SpatialMode) => void;
  onWorldChange?: (world: SpatialWorld) => void;
  onToggleLauncher?: () => void;
  onCloseLauncher?: () => void;
  onOpenPanelsChange?: (openKeys: string[]) => void;
  onScoreChange?: (text: string) => void;
  onSnapshot?: (dataUrl: string) => void;
  onFlatModeChange?: (active: boolean) => void;
}

export interface StartResult {
  ok: boolean;
  error?: string;
  denied?: boolean;
}

interface PanelObj extends CSS3DObject {
  userData: {
    dist: number;
    prev?: { pos: THREE.Vector3; d: number } | null;
  };
}

interface Stroke {
  c: string;
  panel?: PanelObj;
  pts: THREE.Vector3[];
  line?: boolean;
}

const YT_PRESETS: Array<{ title: string; id: string }> = [
  { title: 'Big Buck Bunny', id: 'aqz-KE-bpKQ' },
  { title: 'ISS Earth View', id: 'P9C25Un7xaM' },
  { title: 'Lofi Beats', id: 'jfKfPfyJRdk' },
  { title: '4K Nature', id: 'BHACKCNDMW8' },
];

export class SKVisionEngine {
  private cam: HTMLVideoElement;
  private env: HTMLCanvasElement;
  private glCanvas: HTMLCanvasElement;
  private fxCanvas: HTMLCanvasElement;
  private handsCanvas: HTMLCanvasElement;
  private worldHost: HTMLElement;
  private cb: SpatialEngineCallbacks;

  private hx: CanvasRenderingContext2D;
  private ex: CanvasRenderingContext2D;
  private fx: CanvasRenderingContext2D;

  private W = window.innerWidth;
  private H = window.innerHeight;
  private DPR = Math.min(window.devicePixelRatio || 1, 2);
  private readonly UP = new THREE.Vector3(0, 1, 0);

  private camera: THREE.PerspectiveCamera;
  private scene = new THREE.Scene();
  private glScene = new THREE.Scene();
  private css: CSS3DRenderer;
  private gl: THREE.WebGLRenderer;

  private panels: PanelObj[] = [];
  private named: Record<string, PanelObj> = {};
  private objects: THREE.Group[] = [];

  private vid!: PanelObj;
  private info!: PanelObj;
  private web!: PanelObj;
  private kb!: PanelObj;
  private sp!: PanelObj;
  private ps!: PanelObj;
  private stocks!: PanelObj;
  private clock!: PanelObj;
  private wx!: PanelObj;

  private ori: DeviceOrientationEvent | null = null;
  private motionOK = false;
  private qT = new THREE.Quaternion();
  private qz = new THREE.Quaternion();
  private E = new THREE.Euler();
  private q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
  private Z = new THREE.Vector3(0, 0, 1);
  private tv = new THREE.Vector3();

  private mode: SpatialMode = 'ui';
  private world: SpatialWorld = 'room';
  private showSkel = true;
  private keepDraw = false;
  private swapLR = false;
  private handsPaused = false;

  private ytState = -1;
  private ytTime = 0;
  private muted = true;
  private ytId = 'aqz-KE-bpKQ';
  private webHist: string[] = [];
  private kText = '';

  private spCtl: any = null;
  private spPaused = true;
  private spPos = 0;
  private spQueued: string | null = null;

  private castPeer: any = null;
  private castV: HTMLVideoElement;

  private stars: Array<{ v: THREE.Vector3; s: number; a: number }>;
  private nebulas: Array<{ v: THREE.Vector3; c: string }>;

  private strokes: Stroke[] = [];
  private stroke: Stroke | null = null;
  private penColor = '#6ee7ff';
  private penLine = false;

  private balloons: THREE.Group[] = [];
  private parts: Array<{ x: number; y: number; vx: number; vy: number; l: number; c: string }> = [];
  private game: { t: number; score: number; spawn: number; f: THREE.Vector3 } | null = null;

  private ray = new THREE.Raycaster();
  private drag: {
    kind: 'panel' | 'obj';
    o: any;
    ox?: number;
    oy?: number;
    x0?: number;
    y0?: number;
    ry?: number;
    rx?: number;
    span0: number;
    d0?: number;
  } | null = null;
  private touchDrag = false;
  private touchTip: [number, number] | null = null;

  private hl: any = null;
  private res: any = null;
  private lastT = -1;
  private cur = { x: 0, y: 0, on: false };
  private pinching = false;
  private hoverEl: HTMLElement | null = null;
  private pend: { o: PanelObj; x: number; y: number; t: number; video: boolean } | null = null;
  private palmT = 0;
  private palmPos: [number, number] | null = null;
  private fistT = 0;
  private dwellEl: HTMLElement | null = null;
  private dwellT = 0;
  private dwellDone: HTMLElement | null = null;
  private lastPinch: { o: PanelObj | null; t: number } = { o: null, t: 0 };
  private playTimer = 0;
  private palmCooldown = 0;

  private flatO: PanelObj | null = null;
  private flatSaved: { camT: string; camS: string; elT: string } | null = null;

  private rafId = 0;
  private started = false;
  private destroyed = false;
  private prevNow = performance.now();
  private clockTimer = 0;
  private wxTimer = 0;
  private saveTimer = 0;
  private stream: MediaStream | null = null;

  private readonly LKEY = 'arzv-layout-v1';

  constructor(
    els: {
      cam: HTMLVideoElement;
      env: HTMLCanvasElement;
      gl: HTMLCanvasElement;
      fx: HTMLCanvasElement;
      hands: HTMLCanvasElement;
      world: HTMLElement;
    },
    cb: SpatialEngineCallbacks = {},
  ) {
    this.cam = els.cam;
    this.env = els.env;
    this.glCanvas = els.gl;
    this.fxCanvas = els.fx;
    this.handsCanvas = els.hands;
    this.worldHost = els.world;
    this.cb = cb;

    this.hx = this.handsCanvas.getContext('2d')!;
    this.ex = this.env.getContext('2d')!;
    this.fx = this.fxCanvas.getContext('2d')!;

    this.camera = new THREE.PerspectiveCamera(66, this.W / this.H, 1, 20000);
    this.css = new CSS3DRenderer();
    this.worldHost.innerHTML = '';
    this.worldHost.appendChild(this.css.domElement);

    this.gl = new THREE.WebGLRenderer({ canvas: this.glCanvas, alpha: true, antialias: true });
    this.gl.setPixelRatio(this.DPR);
    this.gl.setClearColor(0x000000, 0);
    this.glScene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(800, 1600, 900);
    this.glScene.add(sun);

    try {
      this.keepDraw = localStorage.getItem('skv-keepdraw') === '1';
    } catch {
      this.keepDraw = false;
    }

    this.stars = Array.from({ length: 1400 }, () => ({
      v: new THREE.Vector3().randomDirection().multiplyScalar(8000),
      s: Math.random() * 1.6 + 0.3,
      a: Math.random() * 0.7 + 0.3,
    }));
    this.nebulas = [
      [0.6, 0.2, -1, '94,224,255'],
      [-1, 0.4, 0.2, '190,110,255'],
      [0.2, -0.3, 1, '255,120,170'],
      [0.3, 1, 0.2, '80,140,255'],
    ].map(([x, y, z, c]) => ({
      v: new THREE.Vector3(x as number, y as number, z as number).normalize().multiplyScalar(8000),
      c: c as string,
    }));

    this.castV = document.createElement('video');
    this.castV.playsInline = true;
    this.castV.muted = true;
    this.castV.autoplay = true;
    this.castV.setAttribute('playsinline', '');
    this.castV.style.cssText =
      'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
    document.body.appendChild(this.castV);

    this.initPanels();
    this.resize();
    this.bindEvents();
  }

  private focal() {
    return this.H / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
  }

  private adaptiveDist(panelWidth: number, defaultDist: number) {
    // Fit comfortably in both mobile portrait and wide desktop viewports
    const targetScreenW = this.W < 640 ? this.W * 0.88 : Math.min(this.W * 0.62, 820);
    const computed = (panelWidth * this.focal()) / Math.max(280, targetScreenW);
    return THREE.MathUtils.clamp(Math.round(computed), 560, Math.max(defaultDist, 2200));
  }

  private makePanel(html: string, w: number, cls: string, dist: number): PanelObj {
    const el = document.createElement('div');
    el.className = 'panel ' + (cls || '');
    el.style.width = w + 'px';
    el.innerHTML = html;
    el.hidden = true; // ARZ VISION Step 4: all panels start hidden
    const o = new CSS3DObject(el) as unknown as PanelObj;
    o.userData = { dist: dist || 1400 };
    (el as any)._obj = o;
    this.scene.add(o);
    this.panels.push(o);
    return o;
  }

  private q<T extends Element = HTMLElement>(o: PanelObj, s: string): T | null {
    return o.element.querySelector(s) as T | null;
  }

  private initPanels() {
    const presetButtons = YT_PRESETS.map(
      (v) => `<button data-act="ytPreset" data-id="${v.id}">${v.title}</button>`,
    ).join('');

    this.vid = this.makePanel(
      `
      <div class="wbar">
        <b style="font-size:18px;font-weight:600;padding-left:6px">YouTube</b>
        <input class="ytInput" placeholder="Paste YouTube link, ID, or search…" inputmode="url" autocomplete="off" />
        <button data-act="ytSubmit" class="kgo">Play</button>
        <button data-act="vidClose">Close</button>
      </div>
      <div class="scr"><iframe class="yt" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>
      <div class="grab"></div>
      <div class="bar">
        <button data-act="back">−10s</button>
        <button data-act="play" class="playB">Play</button>
        <button data-act="fwd">+10s</button>
        <button data-act="flat" data-p="vid">Touch</button>
        <button data-act="mute" class="muteB">Sound on</button>
        <button data-act="closer">Bigger</button>
        <button data-act="farther">Smaller</button>
      </div>
      <div class="wlinks ytPresets">${presetButtons}</div>`,
      760,
      'ytp',
      1500,
    );

    this.info = this.makePanel(
      `
      <div class="wbar">
        <h2 style="margin:0 auto 0 4px">Hand Controls</h2>
        <button data-act="infoClose">Close</button>
      </div>
      <p><b>Point</b> your index finger at a button and hold still to click</p>
      <p><b>Pinch</b> thumb + index also clicks</p>
      <p><b>Pinch + hold</b> on a screen to move it, on a 3D object to spin it</p>
      <p><b>Both hands pinching</b>, pull apart to resize</p>
      <p><b>Open palm, hold still</b> to open the App Launcher</p>`,
      420,
      'info',
      1100,
    );

    const bookmarks = [
      ['Wikipedia', 'https://en.m.wikipedia.org/wiki/Virtual_reality'],
      ['Maps', 'https://maps.google.com/maps?q=Coimbatore&output=embed'],
      [
        'OpenStreetMap',
        'https://www.openstreetmap.org/export/embed.html?bbox=76.90,10.98,77.02,11.06&layer=mapnik',
      ],
      ['Hacker News', 'https://news.ycombinator.com/'],
      ['Example', 'https://example.com/'],
    ]
      .map(([n, u]) => `<button data-act="wGo" data-u="${u}">${n}</button>`)
      .join('');

    this.web = this.makePanel(
      `
      <div class="wbar">
        <button data-act="wBack">Back</button>
        <button data-act="wReload">Reload</button>
        <input class="wUrlInput" placeholder="Enter website or search…" inputmode="url" autocomplete="off" autocapitalize="off" />
        <button data-act="webSubmit" class="kgo">Go</button>
        <a class="btn wOpen" target="_blank" rel="noopener">Open in Tab</a>
        <button data-act="flat" data-p="web">Touch</button>
        <button data-act="wClose">Close</button>
      </div>
      <div class="wbox">
        <iframe class="wf" referrerpolicy="no-referrer"></iframe>
        <div class="wtip">Page blank? Some websites block embedding inside other apps. Tap "Open in Tab".</div>
      </div>
      <div class="wlinks">${bookmarks}</div>`,
      760,
      'webp',
      1300,
    );

    const KROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    this.kb = this.makePanel(
      `<div class="kout"><span class="ktext"></span><i class="kcar"></i></div>
      ${KROWS.map(
        (r) =>
          `<div class="krow">${[...r]
            .map((c) => `<button class="key" data-act="key" data-k="${c}">${c}</button>`)
            .join('')}</div>`,
      ).join('')}
      <div class="krow">
        <button class="key" data-act="key" data-k=".">.</button>
        <button class="key" data-act="key" data-k="/">/</button>
        <button class="key wide" data-act="key" data-k=" ">space</button>
        <button class="key" data-act="key" data-k="-">-</button>
        <button class="key" data-act="bksp">⌫</button>
      </div>
      <div class="krow">
        <button data-act="kClear">Clear</button>
        <button data-act="kGo" class="kgo">Search / Go</button>
        <button data-act="kYT">Play YT link</button>
        <button data-act="kStock">Stock chart</button>
        <button data-act="kClose">Close</button>
      </div>`,
      760,
      'kbp',
      1350,
    );

    const PLAYLISTS = [
      ['Top Hits', '37i9dQZF1DXcBWIGoYBM5M'],
      ['Top 50 India', '37i9dQZEVXbLZ52XmnySJg'],
      ['Top 50 Global', '37i9dQZEVXbMDoHDwVN2tF'],
      ['Lofi beats', '37i9dQZF1DWWQRwui0ExPn'],
    ];
    this.sp = this.makePanel(
      `
      <div class="wbar">
        <b style="font-size:20px;align-self:center;margin-right:auto;padding-left:6px">Spotify</b>
        <button data-act="flat" data-p="sp">Touch</button>
        <button data-act="spClose">Close</button>
      </div>
      <div class="wbox" style="height:380px;background:#121212"><div class="spHost"></div></div>
      <div class="bar" style="margin-top:10px">
        <button data-act="spBack">−15s</button>
        <button data-act="spToggle" class="spPlay">Play</button>
        <button data-act="spFwd">+15s</button>
      </div>
      <div class="wlinks">${PLAYLISTS.map(
        ([n, id]) => `<button data-act="spList" data-id="${id}">${n}</button>`,
      ).join('')}</div>`,
      720,
      'spp',
      1300,
    );

    this.ps = this.makePanel(
      `
      <div class="wbar">
        <b style="font-size:20px;align-self:center;margin-right:auto;padding-left:6px">PS5 Cast</b>
        <input class="psCodeInput" placeholder="4-digit code" inputmode="numeric" maxlength="4" autocomplete="off" style="max-width:160px" />
        <button data-act="castGo" class="kgo">Connect</button>
        <button data-act="gameMode" class="gmB">Game mode</button>
        <button data-act="psUnmute" class="psSnd">Sound</button>
        <button data-act="psClose">Close</button>
      </div>
      <div class="scr"><canvas class="castC" width="1280" height="720"></canvas></div>
      <p class="sub psSt" style="margin:10px 6px 0">Open <b>/cast.html</b> on your Mac (Chrome recommended), start casting, and enter the 4-digit code above.</p>`,
      900,
      'psp',
      1650,
    );

    const SYMS = [
      ['Apple', 'NASDAQ:AAPL'],
      ['Nvidia', 'NASDAQ:NVDA'],
      ['Tesla', 'NASDAQ:TSLA'],
      ['Bitcoin', 'BITSTAMP:BTCUSD'],
      ['Ethereum', 'BITSTAMP:ETHUSD'],
      ['USD/INR', 'FX_IDC:USDINR'],
      ['Gold', 'TVC:GOLD'],
      ['Crude oil', 'TVC:USOIL'],
    ];
    const INDIA = [
      ['NIFTY 50', 'NSE:NIFTY'],
      ['Bank Nifty', 'NSE:BANKNIFTY'],
      ['Reliance', 'NSE:RELIANCE'],
      ['TCS', 'NSE:TCS'],
      ['HDFC Bank', 'NSE:HDFCBANK'],
    ];
    this.stocks = this.makePanel(
      `
      <div class="wbar">
        <b class="stTitle" style="font-size:20px;align-self:center;margin-right:auto;padding-left:6px">Markets</b>
        <button data-act="stOverview">Market overview</button>
        <button data-act="stClose">Close</button>
      </div>
      <div class="wbox" style="background:#131722"><iframe class="stf" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
      <div class="wlinks">${SYMS.map(
        ([n, s]) => `<button data-act="stSym" data-s="${s}" data-n="${n}">${n}</button>`,
      ).join('')}</div>
      <p class="sub" style="margin:10px 6px 6px">Indian stocks (NSE/BSE) open directly in TradingView:</p>
      <div class="wlinks">${INDIA.map(
        ([n, s]) =>
          `<a class="btn" target="_blank" rel="noopener" href="https://www.tradingview.com/chart/?symbol=${encodeURIComponent(
            s,
          )}">${n} ↗</a>`,
      ).join('')}</div>`,
      760,
      'stockp',
      1300,
    );

    this.clock = this.makePanel(
      `<div class="wbar" style="margin-bottom:4px"><span style="font-size:13px;color:#b4bfd8;margin-right:auto">Clock</span><button data-act="clockClose" style="min-height:36px;padding:0 14px;font-size:13px">Close</button></div>
      <div class="clk"><b class="t">--:--</b><span class="d"></span></div>`,
      340,
      'clockp',
      1050,
    );

    this.wx = this.makePanel(
      `<div class="wbar" style="margin-bottom:4px"><span style="font-size:13px;color:#b4bfd8;margin-right:auto">Weather</span><button data-act="wxClose" style="min-height:36px;padding:0 14px;font-size:13px">Close</button></div>
      <div class="wx"><div class="wxTop"><b class="wxT">--°</b><span class="wxI">⛅</span></div>
      <div id="wxC" class="wxC">Getting weather…</div><div class="sub wxL"></div><div class="hrs wxH"></div></div>`,
      390,
      'wxp',
      1100,
    );

    this.named = {
      vid: this.vid,
      info: this.info,
      clock: this.clock,
      wx: this.wx,
      web: this.web,
      kb: this.kb,
      stocks: this.stocks,
      sp: this.sp,
      ps: this.ps,
    };

    for (const o of this.panels) {
      if (o !== this.vid && o !== this.clock && o !== this.wx && o !== this.info) {
        o.element.insertAdjacentHTML(
          'beforeend',
          '<div class="pctl"><button data-act="pSmall" aria-label="Smaller">−</button><button data-act="pBig" aria-label="Bigger">+</button></div>',
        );
      }
    }

    // Enter-key support on spatial panel inputs
    const ytInput = this.q<HTMLInputElement>(this.vid, '.ytInput');
    ytInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.runAction('ytSubmit');
      }
    });
    const wInput = this.q<HTMLInputElement>(this.web, '.wUrlInput');
    wInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.runAction('webSubmit');
      }
    });
    const psInput = this.q<HTMLInputElement>(this.ps, '.psCodeInput');
    psInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.runAction('castGo');
      }
    });

    this.tickClock();
    this.clockTimer = window.setInterval(() => this.tickClock(), 5000);
  }

  private resize = () => {
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.camera.aspect = this.W / this.H;
    this.camera.updateProjectionMatrix();
    this.css.setSize(this.W, this.H);
    this.gl.setSize(this.W, this.H, false);
    for (const c of [this.handsCanvas, this.env, this.fxCanvas]) {
      c.width = this.W * this.DPR;
      c.height = this.H * this.DPR;
    }
    for (const x of [this.hx, this.ex, this.fx]) {
      x.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
    }
  };

  private onOrientation = (e: DeviceOrientationEvent) => {
    if (e.alpha != null) this.ori = e;
  };

  private onMessage = (e: MessageEvent) => {
    if (!/youtube/.test(e.origin)) return;
    let d: any;
    try {
      d = JSON.parse(e.data);
    } catch {
      return;
    }
    const i = d && d.info;
    if (!i || typeof i !== 'object') return;
    if ('playerState' in i) this.ytState = i.playerState;
    if ('currentTime' in i) this.ytTime = i.currentTime;
    if ('muted' in i) this.muted = i.muted;
    this.syncBtns();
  };

  private onDocClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    const b = target?.closest<HTMLElement>('[data-act]');
    if (b) this.runEl(b);
  };

  private onDblClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-act],input,iframe')) return;
    const p = target?.closest('.panel') as (HTMLElement & { _obj?: PanelObj }) | null;
    if (p?._obj) this.focusToggle(p._obj);
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.mode === 'game') {
      this.touchTip = [e.clientX, e.clientY];
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-act],input,iframe,.tbar,[data-ui="launcher"],[data-ui="doc-icon"]')) return;
    const p = target?.closest('.panel') as (HTMLElement & { _obj?: PanelObj }) | null;
    if (p?._obj) {
      this.startDrag('panel', p._obj, e.clientX, e.clientY);
      this.touchDrag = true;
      e.preventDefault();
    } else {
      const o = this.objAt(e.clientX, e.clientY);
      if (o) {
        this.startDrag('obj', o, e.clientX, e.clientY);
        this.touchDrag = true;
        e.preventDefault();
      }
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.touchTip) this.touchTip = [e.clientX, e.clientY];
    if (this.drag && this.touchDrag) this.dragTo(e.clientX, e.clientY);
  };

  private onPointerUp = () => {
    this.touchTip = null;
    if (this.touchDrag) {
      this.endDrag();
      this.touchDrag = false;
    }
  };

  private onPageHide = () => this.saveLayout();
  private onVisChange = () => {
    if (document.hidden) this.saveLayout();
  };

  private bindEvents() {
    window.addEventListener('resize', this.resize);
    window.addEventListener('deviceorientation', this.onOrientation);
    window.addEventListener('message', this.onMessage);
    document.addEventListener('click', this.onDocClick);
    document.addEventListener('dblclick', this.onDblClick);
    document.addEventListener('pointerdown', this.onPointerDown);
    document.addEventListener('pointermove', this.onPointerMove);
    document.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pagehide', this.onPageHide);
    document.addEventListener('visibilitychange', this.onVisChange);
  }

  public destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    clearInterval(this.clockTimer);
    clearInterval(this.wxTimer);
    clearInterval(this.saveTimer);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('deviceorientation', this.onOrientation);
    window.removeEventListener('message', this.onMessage);
    document.removeEventListener('click', this.onDocClick);
    document.removeEventListener('dblclick', this.onDblClick);
    document.removeEventListener('pointerdown', this.onPointerDown);
    document.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pagehide', this.onPageHide);
    document.removeEventListener('visibilitychange', this.onVisChange);
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.castPeer?.destroy();
    this.castV.remove();
    this.gl.dispose();
  }

  public async startSession(onStatus?: (msg: string) => void): Promise<StartResult> {
    if (this.started) return { ok: true };

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return {
        ok: false,
        error: 'Camera access requires HTTPS or a supported browser with camera permissions enabled.',
      };
    }

    try {
      const DOE = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (DOE && typeof DOE.requestPermission === 'function') {
        this.motionOK = (await DOE.requestPermission()) === 'granted';
      } else {
        this.motionOK = 'DeviceOrientationEvent' in window;
      }
    } catch {
      this.motionOK = false;
    }

    try {
      onStatus?.('Requesting camera access…');
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
      } catch (err: any) {
        if (err?.name === 'OverconstrainedError') {
          this.stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: true,
          });
        } else {
          throw err;
        }
      }

      this.cam.srcObject = this.stream;
      await this.cam.play();
    } catch (err: any) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        return {
          ok: false,
          denied: true,
          error:
            'Camera permission was denied. Allow camera access in your browser settings and tap Start to try again.',
        };
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return {
          ok: false,
          error: 'No camera was detected on this device. Connect a camera and try again.',
        };
      }
      if (name === 'NotReadableError' || name === 'TrackStartError') {
        return {
          ok: false,
          error: 'Your camera is currently in use by another app. Close it and tap Start again.',
        };
      }
      return {
        ok: false,
        error: 'Unable to open the camera. Check permissions and try again.',
      };
    }

    this.started = true;
    this.layout();
    this.prevNow = performance.now();
    this.rafId = requestAnimationFrame(this.loop);

    // Load weather & hand tracking asynchronously without blocking room transition
    this.loadWeather();
    this.wxTimer = window.setInterval(() => this.loadWeather(), 15 * 60 * 1000);
    this.saveTimer = window.setInterval(() => this.saveLayout(), 4000);
    this.loadHands().catch(() => {
      // Hand tracking optional; touch/mouse remains fully functional
    });

    return { ok: true };
  }

  private async loadHands() {
    const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    const mod: any = await import(/* @vite-ignore */ `${base}/vision_bundle.mjs`);
    const files = await mod.FilesetResolver.forVisionTasks(`${base}/wasm`);
    const opts = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      this.hl = await mod.HandLandmarker.createFromOptions(files, opts('GPU'));
    } catch {
      this.hl = await mod.HandLandmarker.createFromOptions(files, opts('CPU'));
    }
  }

  private updCam() {
    if (this.ori && this.ori.alpha != null && this.ori.beta != null && this.ori.gamma != null) {
      const d = Math.PI / 180;
      const so = ((screen.orientation && screen.orientation.angle) || 0) * d;
      this.E.set(this.ori.beta * d, this.ori.alpha * d, -this.ori.gamma * d, 'YXZ');
      this.qT.setFromEuler(this.E);
      this.qT.multiply(this.q1);
      this.qT.multiply(this.qz.setFromAxisAngle(this.Z, -so));
      if (this.camera.quaternion.angleTo(this.qT) > 0.004) {
        this.camera.quaternion.slerp(this.qT, 0.4);
      }
    }
    this.camera.updateMatrixWorld();
  }

  private scrOf(v: THREE.Vector3): [number, number, number] {
    this.tv.copy(v).project(this.camera);
    return [((this.tv.x + 1) / 2) * this.W, ((1 - this.tv.y) / 2) * this.H, this.tv.z];
  }

  private rayDir(x: number, y: number) {
    return new THREE.Vector3((x / this.W) * 2 - 1, -(y / this.H) * 2 + 1, 0.5)
      .unproject(this.camera)
      .sub(this.camera.position)
      .normalize();
  }

  private fwd() {
    return new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
  }

  private flatFwd() {
    const f = this.fwd();
    f.y *= 0.5;
    return f.normalize();
  }

  private place(o: PanelObj, dir: THREE.Vector3, dist: number) {
    o.position.copy(dir).normalize().multiplyScalar(dist);
    o.lookAt(0, 0, 0);
  }

  private layout() {
    const f = this.flatFwd();
    this.place(this.vid, this.fwd(), this.adaptiveDist(760, 1500));
    this.place(this.info, f.clone().applyAxisAngle(this.UP, -1.1), this.adaptiveDist(420, 1100));
    this.place(this.web, f.clone().applyAxisAngle(this.UP, -0.5), this.adaptiveDist(760, 1300));
    this.place(
      this.clock,
      f.clone().applyAxisAngle(this.UP, 0.5).add(new THREE.Vector3(0, 0.22, 0)),
      this.adaptiveDist(340, 1050),
    );
    this.place(
      this.wx,
      f.clone().applyAxisAngle(this.UP, 0.5).add(new THREE.Vector3(0, -0.2, 0)),
      this.adaptiveDist(390, 1100),
    );
  }

  private notifyOpenPanels() {
    const openKeys = Object.entries(this.named)
      .filter(([, p]) => !p.element.hidden)
      .map(([k]) => k);
    this.cb.onOpenPanelsChange?.(openKeys);
  }

  private front(o: PanelObj, yOff = 0, yaw = 0) {
    o.element.hidden = false;
    this.cb.onCloseLauncher?.();
    const w = parseInt(o.element.style.width || '720', 10) || 720;
    o.userData.dist = this.adaptiveDist(w, o.userData.dist);
    const d = this.fwd().applyAxisAngle(this.UP, yaw);
    d.y += yOff;
    this.place(o, d.normalize(), o.userData.dist);
    this.notifyOpenPanels();
  }

  private resizeP(o: PanelObj, k: number) {
    o.userData.dist = THREE.MathUtils.clamp(o.userData.dist * k, 420, 3000);
    this.place(o, o.position.clone(), o.userData.dist);
  }

  private tickClock() {
    const d = new Date();
    const t = this.q(this.clock, '.t');
    const dtEl = this.q(this.clock, '.d');
    if (t) t.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (dtEl)
      dtEl.textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
  }

  private WMO(c: number): [string, string] {
    return c === 0
      ? ['☀️', 'Clear']
      : c <= 2
        ? ['⛅', 'Partly cloudy']
        : c === 3
          ? ['☁️', 'Cloudy']
          : c <= 48
            ? ['🌫️', 'Fog']
            : c <= 57
              ? ['🌦️', 'Drizzle']
              : c <= 67
                ? ['🌧️', 'Rain']
                : c <= 77
                  ? ['❄️', 'Snow']
                  : c <= 82
                    ? ['🌦️', 'Showers']
                    : ['⛈️', 'Thunderstorm'];
  }

  private async loadWeather() {
    let lat = 11.0168,
      lon = 76.9558,
      name = 'Coimbatore';
    try {
      const p = await new Promise<GeolocationPosition>((ok, no) =>
        navigator.geolocation.getCurrentPosition(ok, no, { timeout: 6000, maximumAge: 600000 }),
      );
      lat = p.coords.latitude;
      lon = p.coords.longitude;
      name = '';
    } catch {}
    try {
      const r = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m&hourly=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=2&timezone=auto`,
      );
      const d = await r.json();
      const c = d.current;
      const [ic, txt] = this.WMO(c.weather_code);
      const wxT = this.q(this.wx, '.wxT');
      const wxI = this.q(this.wx, '.wxI');
      const wxC = this.q(this.wx, '.wxC');
      const wxH = this.q(this.wx, '.wxH');
      const wxL = this.q(this.wx, '.wxL');
      if (wxT) wxT.textContent = Math.round(c.temperature_2m) + '°';
      if (wxI) wxI.textContent = ic;
      if (wxC)
        wxC.textContent = `${txt} · H ${Math.round(d.daily.temperature_2m_max[0])}° L ${Math.round(
          d.daily.temperature_2m_min[0],
        )}°`;
      const i0 = Math.max(
        0,
        d.hourly.time.findIndex((t: string) => t >= c.time.slice(0, 13)),
      );
      if (wxH) {
        wxH.innerHTML = [1, 2, 3, 4, 5]
          .map((k) => {
            const i = i0 + k;
            const t = d.hourly.time[i];
            if (!t) return '';
            return `<div>${t.slice(11, 13)}h<i>${this.WMO(d.hourly.weather_code[i])[0]}</i>${Math.round(
              d.hourly.temperature_2m[i],
            )}°</div>`;
          })
          .join('');
      }
      if (!name) {
        try {
          const g = await (
            await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
            )
          ).json();
          name = g.city || g.locality || g.principalSubdivision || 'Your location';
        } catch {
          name = 'Your location';
        }
      }
      if (wxL) {
        wxL.textContent = `${name} · Humidity ${c.relative_humidity_2m}% · Wind ${Math.round(
          c.wind_speed_10m,
        )} km/h`;
      }
    } catch {
      const wxC = this.q(this.wx, '.wxC');
      if (wxC) wxC.textContent = 'Weather unavailable right now';
    }
  }

  /* ---------- YouTube ---------- */
  private ytFrame() {
    return this.q<HTMLIFrameElement>(this.vid, '.yt');
  }

  private ytCmd(func: string, args: unknown[] = []) {
    const f = this.ytFrame();
    f?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  }

  private syncBtns() {
    const p = this.q(this.vid, '.playB');
    const m = this.q(this.vid, '.muteB');
    if (p) p.textContent = this.ytState === 1 ? 'Pause' : 'Play';
    if (m) m.textContent = this.muted ? 'Sound on' : 'Mute';
  }

  public parseYTId(s: string): string | null {
    const trimmed = (s || '').trim();
    const m = trimmed.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/);
    return m ? m[1] : /^[\w-]{11}$/.test(trimmed) ? trimmed : null;
  }

  private loadYT(id: string) {
    this.ytId = id;
    const f = this.ytFrame();
    if (!f) return;
    this.muted = true;
    this.ytState = -1;
    this.ytTime = 0;
    const origin =
      location.origin && location.origin !== 'null' ? '&origin=' + encodeURIComponent(location.origin) : '';
    f.onload = () =>
      f.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
        '*',
      );
    f.src = `https://www.youtube.com/embed/${id}?enablejsapi=1&playsinline=1&rel=0&mute=1${origin}`;
    this.syncBtns();
  }

  public openYouTube(input?: string) {
    if (input) {
      const id = this.parseYTId(input);
      if (id) {
        this.loadYT(id);
      } else {
        const match = YT_PRESETS.find((p) => p.title.toLowerCase().includes(input.toLowerCase()));
        if (match) {
          this.loadYT(match.id);
        } else {
          // Open YouTube search in a new browser tab so users can find & copy any link
          const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(input)}`;
          window.open(searchUrl, '_blank', 'noopener,noreferrer');
          this.toast('Opened YouTube search. Paste any video link here to play in 3D.');
        }
      }
    } else {
      const f = this.ytFrame();
      if (f && !f.src) this.loadYT(this.ytId);
    }
    this.front(this.vid);
  }

  /* ---------- Browser ---------- */
  public openBrowser(urlOrSearch?: string, push = true) {
    let u = (urlOrSearch || '').trim();
    if (!u) {
      u = this.webHist[this.webHist.length - 1] || 'https://en.m.wikipedia.org/wiki/Main_Page';
    }
    if (!/^https?:\/\//i.test(u)) {
      u =
        /\.[a-z]{2,}(\/|$)/i.test(u) && !/\s/.test(u)
          ? 'https://' + u
          : 'https://en.m.wikipedia.org/w/index.php?search=' + encodeURIComponent(u);
    }
    if (push && this.webHist[this.webHist.length - 1] !== u) this.webHist.push(u);
    const wf = this.q<HTMLIFrameElement>(this.web, '.wf');
    const wOpen = this.q<HTMLAnchorElement>(this.web, '.wOpen');
    const wInput = this.q<HTMLInputElement>(this.web, '.wUrlInput');
    if (wf) wf.src = u;
    if (wOpen) wOpen.href = u;
    if (wInput) wInput.value = u;
    if (this.web.element.hidden) this.front(this.web);
  }

  /* ---------- Spotify ---------- */
  private spInit() {
    if ((window as any)._spLoading) return;
    (window as any)._spLoading = true;
    (window as any).onSpotifyIframeApiReady = (api: any) => {
      const host = this.q(this.sp, '.spHost');
      if (!host) return;
      api.createController(
        host,
        { uri: 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M', width: '100%', height: '380' },
        (c: any) => {
          this.spCtl = c;
          c.addListener('playback_update', (e: any) => {
            this.spPaused = e.data.isPaused;
            this.spPos = e.data.position / 1000;
            const btn = this.q(this.sp, '.spPlay');
            if (btn) btn.textContent = this.spPaused ? 'Play' : 'Pause';
          });
          if (this.spQueued) {
            c.loadUri(this.spQueued);
            this.spQueued = null;
          }
        },
      );
    };
    const sc = document.createElement('script');
    sc.src = 'https://open.spotify.com/embed/iframe-api/v1';
    sc.async = true;
    sc.onerror = () => this.toast('Spotify could not load right now');
    document.head.appendChild(sc);
  }

  /* ---------- Stocks ---------- */
  private stockChart(sym: string, name?: string) {
    const t = this.q(this.stocks, '.stTitle');
    const f = this.q<HTMLIFrameElement>(this.stocks, '.stf');
    if (t) t.textContent = name || sym;
    if (f)
      f.src =
        'https://s.tradingview.com/widgetembed/?symbol=' +
        encodeURIComponent(sym) +
        '&interval=D&theme=dark&style=1&locale=in&hidesidetoolbar=1&symboledit=1&saveimage=0&withdateranges=1';
  }

  private stockOverview() {
    const t = this.q(this.stocks, '.stTitle');
    const f = this.q<HTMLIFrameElement>(this.stocks, '.stf');
    if (t) t.textContent = 'Markets';
    const cfg = {
      colorTheme: 'dark',
      dateRange: '1D',
      showChart: true,
      locale: 'en',
      isTransparent: false,
      width: '100%',
      height: '100%',
      tabs: [
        {
          title: 'US',
          symbols: [
            { s: 'NASDAQ:AAPL', d: 'Apple' },
            { s: 'NASDAQ:NVDA', d: 'Nvidia' },
            { s: 'NASDAQ:MSFT', d: 'Microsoft' },
            { s: 'NASDAQ:TSLA', d: 'Tesla' },
          ],
        },
        {
          title: 'Crypto',
          symbols: [
            { s: 'BITSTAMP:BTCUSD', d: 'Bitcoin' },
            { s: 'BITSTAMP:ETHUSD', d: 'Ethereum' },
          ],
        },
        {
          title: 'Forex & gold',
          symbols: [
            { s: 'FX_IDC:USDINR', d: 'USD/INR' },
            { s: 'FX:EURUSD', d: 'EUR/USD' },
            { s: 'TVC:GOLD', d: 'Gold' },
            { s: 'TVC:USOIL', d: 'Crude oil' },
          ],
        },
      ],
    };
    if (f)
      f.src =
        'https://s.tradingview.com/embed-widget/market-overview/?locale=en#' +
        encodeURIComponent(JSON.stringify(cfg));
  }

  /* ---------- PS5 Cast ---------- */
  private psSt(t: string) {
    const el = this.q(this.ps, '.psSt');
    if (el) el.textContent = t;
  }

  private paintCast = () => {
    const castC = this.q<HTMLCanvasElement>(this.ps, '.castC');
    const castX = castC?.getContext('2d');
    if (castX && this.castV.readyState >= 2 && !this.ps.element.hidden) {
      const vw = this.castV.videoWidth || 16;
      const vh = this.castV.videoHeight || 9;
      const k = Math.min(1280 / vw, 720 / vh);
      const w = vw * k;
      const h = vh * k;
      castX.fillStyle = '#000';
      castX.fillRect(0, 0, 1280, 720);
      castX.drawImage(this.castV, (1280 - w) / 2, (720 - h) / 2, w, h);
    }
    if (!this.destroyed) {
      if ('requestVideoFrameCallback' in this.castV) {
        (this.castV as any).requestVideoFrameCallback(this.paintCast);
      } else {
        requestAnimationFrame(this.paintCast);
      }
    }
  };

  private loadScript(src: string) {
    return new Promise<void>((ok, no) => {
      if (document.querySelector(`script[src="${src}"]`)) return ok();
      const sc = document.createElement('script');
      sc.src = src;
      sc.onload = () => ok();
      sc.onerror = () => no();
      document.head.appendChild(sc);
    });
  }

  private async castConnect(code: string) {
    if (!/^\d{4}$/.test(code)) return this.toast('Type the 4-digit code shown on your Mac');
    this.front(this.ps);
    this.psSt('Connecting…');
    try {
      await this.loadScript('https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js');
    } catch {
      return this.psSt('Could not load the connection helper. Check your internet');
    }
    const PeerCtor = (window as any).Peer;
    if (this.castPeer) this.castPeer.destroy();
    const h = new URLSearchParams(location.search).get('ph');
    const PH = h
      ? (() => {
          const [host, port] = h.split(':');
          return { host, port: +port, path: '/', secure: false };
        })()
      : {};
    this.castPeer = new PeerCtor({
      ...PH,
      config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] },
    });
    this.castPeer.on('open', (id: string) => {
      const c = this.castPeer.connect('skvision-cast-' + code, { reliable: true });
      c.on('open', () => {
        c.send({ hello: id });
        this.psSt('Connected to Mac. Waiting for video…');
      });
    });
    this.castPeer.on('call', (call: any) => {
      call.answer();
      call.on('stream', (st: MediaStream) => {
        const first = !this.castV.srcObject;
        this.castV.srcObject = st;
        this.castV.play().catch(() => {});
        if (first) this.paintCast();
        this.psSt('Live — tap Sound once for audio');
      });
      call.on('close', () => this.psSt('Stream ended. Start casting again on Mac'));
    });
    this.castPeer.on('error', (e: any) =>
      this.psSt(
        e.type === 'peer-unavailable'
          ? 'No Mac found with that code'
          : 'Connection problem: ' + e.type,
      ),
    );
  }

  private psSound() {
    if (!this.castV.srcObject) return false;
    this.castV.muted = false;
    this.castV.volume = 1;
    this.castV.play().catch(() => {});
    const btn = this.q(this.ps, '.psSnd');
    if (btn) btn.textContent = 'Sound On';
    return true;
  }

  /* ---------- Space World & 3D Objects ---------- */
  private setWorld(m: SpatialWorld) {
    this.world = m;
    this.cam.style.opacity = m === 'room' ? '1' : '0';
    this.env.style.display = m === 'space' ? 'block' : 'none';
    this.cb.onWorldChange?.(m);
  }

  private drawEnv() {
    this.ex.fillStyle = '#03050b';
    this.ex.fillRect(0, 0, this.W, this.H);
    for (const n of this.nebulas) {
      const [x, y, z] = this.scrOf(n.v);
      if (z > 1 || !isFinite(x) || !isFinite(y) || Math.abs(x) > this.W * 4 || Math.abs(y) > this.H * 4)
        continue;
      const g = this.ex.createRadialGradient(x, y, 0, x, y, Math.max(this.W, this.H) * 0.9);
      g.addColorStop(0, `rgba(${n.c},.32)`);
      g.addColorStop(1, `rgba(${n.c},0)`);
      this.ex.fillStyle = g;
      this.ex.fillRect(0, 0, this.W, this.H);
    }
    this.ex.fillStyle = '#fff';
    for (const s of this.stars) {
      const [x, y, z] = this.scrOf(s.v);
      if (z > 1 || x < -5 || x > this.W + 5 || y < -5 || y > this.H + 5) continue;
      this.ex.globalAlpha = s.a;
      this.ex.fillRect(x, y, s.s, s.s);
    }
    this.ex.globalAlpha = 1;
  }

  private std(color: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.2, ...o });
  }

  private nextObj = 0;
  private addObject(kind?: number) {
    const makers: Array<[string, () => THREE.Group]> = [
      [
        'Planet',
        () => {
          const g = new THREE.Group();
          g.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), this.std(0x3d7cff, { roughness: 0.6 })));
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(140, 205, 72),
            this.std(0xffc46b, { side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
          );
          ring.rotation.x = -1.2;
          g.add(ring);
          const moon = new THREE.Mesh(new THREE.SphereGeometry(22, 24, 16), this.std(0xdddddd));
          g.add(moon);
          g.userData.moon = moon;
          return g;
        },
      ],
      [
        'Rocket',
        () => {
          const g = new THREE.Group();
          const red = this.std(0xff3b4e);
          g.add(
            new THREE.Mesh(
              new THREE.CylinderGeometry(42, 42, 190, 32),
              this.std(0xf2f4f8, { metalness: 0.4 }),
            ),
          );
          const nose = new THREE.Mesh(new THREE.ConeGeometry(42, 95, 32), red);
          nose.position.y = 142;
          g.add(nose);
          const win = new THREE.Mesh(
            new THREE.SphereGeometry(17, 20, 14),
            this.std(0x5ee0ff, { metalness: 0.6, roughness: 0.1 }),
          );
          win.position.set(0, 40, 36);
          g.add(win);
          for (let i = 0; i < 3; i++) {
            const fin = new THREE.Mesh(new THREE.BoxGeometry(6, 70, 55), red);
            const a = (i * Math.PI * 2) / 3;
            fin.position.set(Math.sin(a) * 52, -80, Math.cos(a) * 52);
            fin.rotation.y = a;
            g.add(fin);
          }
          const flame = new THREE.Mesh(
            new THREE.ConeGeometry(30, 80, 24),
            new THREE.MeshBasicMaterial({ color: 0xffa531 }),
          );
          flame.position.y = -135;
          flame.rotation.x = Math.PI;
          g.add(flame);
          g.userData.flame = flame;
          return g;
        },
      ],
      [
        'Knot',
        () =>
          new THREE.Group().add(
            new THREE.Mesh(
              new THREE.TorusKnotGeometry(85, 26, 180, 24),
              this.std(0xff4fd8, { metalness: 0.7, roughness: 0.2 }),
            ),
          ),
      ],
      [
        'Crystal',
        () =>
          new THREE.Group().add(
            new THREE.Mesh(
              new THREE.IcosahedronGeometry(115, 0),
              this.std(0x5ee0ff, {
                flatShading: true,
                metalness: 0.3,
                roughness: 0.1,
                transparent: true,
                opacity: 0.9,
              }),
            ),
          ),
      ],
      [
        'Donut',
        () => {
          const g = new THREE.Group();
          g.add(new THREE.Mesh(new THREE.TorusGeometry(90, 45, 32, 64), this.std(0xc98a4b, { roughness: 0.8 })));
          const icing = new THREE.Mesh(
            new THREE.TorusGeometry(90, 47, 32, 64, Math.PI * 2),
            this.std(0xff7eb8, { roughness: 0.4 }),
          );
          icing.scale.z = 0.55;
          icing.position.z = 14;
          g.add(icing);
          return g;
        },
      ],
    ];
    const k = kind === undefined ? this.nextObj++ % makers.length : kind;
    const [name, make] = makers[k];
    const g = make();
    g.userData.isRoot = true;
    g.userData.spin = true;
    g.userData.kind = k;
    if (kind !== undefined) {
      this.glScene.add(g);
      this.objects.push(g);
      return g;
    }
    const n = this.objects.length;
    const dir = this.fwd().applyAxisAngle(this.UP, ((n % 3) - 1) * 0.15);
    g.position.copy(dir.normalize()).multiplyScalar(850);
    g.scale.setScalar(0.7);
    g.rotation.set(0.3, 0, 0);
    this.glScene.add(g);
    this.objects.push(g);
    this.toast(`${name} added. Drag or pinch to spin it`);
    return g;
  }

  private objAt(x: number, y: number): THREE.Group | null {
    if (!this.objects.length) return null;
    this.ray.setFromCamera(new THREE.Vector2((x / this.W) * 2 - 1, -(y / this.H) * 2 + 1), this.camera);
    const h = this.ray.intersectObjects(this.objects, true)[0];
    if (!h) return null;
    let o: THREE.Object3D | null = h.object;
    while (o && !o.userData.isRoot) o = o.parent;
    return o as THREE.Group | null;
  }

  private animObjects(dt: number, t: number) {
    for (const o of this.objects) {
      if (o.userData.spin) o.rotation.y += dt * 0.5;
      const m = o.userData.moon as THREE.Object3D | undefined;
      if (m) m.position.set(Math.cos(t * 0.8) * 260, Math.sin(t * 0.8) * 40, Math.sin(t * 0.8) * 260);
      const f = o.userData.flame as THREE.Object3D | undefined;
      if (f) f.scale.y = 0.8 + Math.sin(t * 30) * 0.2;
    }
  }

  /* ---------- Modes: ui / draw / game ---------- */
  private setMode(m: SpatialMode) {
    if (this.mode === 'game' && m !== 'game') this.endGame();
    this.mode = m;
    this.cb.onModeChange?.(m);
    if (m !== 'ui') this.cb.onCloseLauncher?.();
  }

  private onPanel(o: PanelObj, x: number, y: number) {
    const d = this.rayDir(x, y);
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(o.quaternion);
    const den = n.dot(d);
    if (Math.abs(den) < 1e-4) return null;
    const hit = d.multiplyScalar(n.dot(o.position) / den);
    const loc = o.worldToLocal(hit);
    loc.z = 3;
    return loc;
  }

  private strokeWorld(s: Stroke, v: THREE.Vector3) {
    return s.panel ? s.panel.localToWorld(v.clone()) : v;
  }

  private penPoint(x: number, y: number, size: number) {
    const d = THREE.MathUtils.clamp(110000 / Math.max(size, 40), 450, 1700);
    return this.rayDir(x, y).multiplyScalar(d);
  }

  private startGame() {
    this.setMode('game');
    this.balloons.forEach((b) => this.glScene.remove(b));
    this.balloons.length = 0;
    this.game = { t: 60, score: 0, spawn: 0, f: this.flatFwd() };
    this.toast('Tap or touch balloons to pop them!');
  }

  private spawnBalloon() {
    if (!this.game) return;
    const g = new THREE.Group();
    const col = new THREE.Color().setHSL(Math.random(), 0.85, 0.58);
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(60, 28, 20),
      this.std(col, { roughness: 0.25, metalness: 0.1 }),
    );
    b.scale.y = 1.15;
    g.add(b);
    const knot = new THREE.Mesh(new THREE.ConeGeometry(9, 14, 10), this.std(col));
    knot.position.y = -72;
    knot.rotation.x = Math.PI;
    g.add(knot);
    g.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, -78, 0),
          new THREE.Vector3(8, -150, 0),
          new THREE.Vector3(-4, -220, 0),
        ]),
        new THREE.LineBasicMaterial({ color: 0xffffff }),
      ),
    );
    const dir = this.game.f.clone().applyAxisAngle(this.UP, (Math.random() - 0.5) * 2.2);
    dir.y += Math.random() * 0.3 - 0.3;
    dir.normalize();
    g.position.copy(dir).multiplyScalar(900 + Math.random() * 500);
    g.userData = { vy: 45 + Math.random() * 50, life: 0, col: '#' + col.getHexString(), ph: Math.random() * 6 };
    this.glScene.add(g);
    this.balloons.push(g);
  }

  private updGame(dt: number, tips: Array<[number, number]>) {
    if (!this.game) return;
    this.game.t -= dt;
    this.game.spawn -= dt;
    if (this.game.spawn <= 0) {
      this.spawnBalloon();
      this.game.spawn = Math.max(0.45, 0.95 - (60 - this.game.t) * 0.008);
    }
    const fl = this.focal();
    for (let i = this.balloons.length - 1; i >= 0; i--) {
      const b = this.balloons[i];
      const u = b.userData;
      u.life += dt;
      b.position.y += u.vy * dt;
      b.position.x += Math.sin(u.life * 2 + u.ph) * 12 * dt;
      if (u.life > 10) {
        this.glScene.remove(b);
        this.balloons.splice(i, 1);
        continue;
      }
      const [x, y, z] = this.scrOf(b.position);
      if (z > 1) continue;
      const depth = -this.tv.copy(b.position).applyMatrix4(this.camera.matrixWorldInverse).z;
      const r = (70 * fl) / depth;
      if (tips.some((p) => Math.hypot(p[0] - x, p[1] - y) < r * 1.15)) {
        this.game.score++;
        this.glScene.remove(b);
        this.balloons.splice(i, 1);
        for (let k = 0; k < 16; k++) {
          const a = Math.random() * 7;
          const s = 120 + Math.random() * 260;
          this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 0.6, c: u.col });
        }
      }
    }
    this.cb.onScoreChange?.(`${this.game.score} popped · ${Math.ceil(Math.max(0, this.game.t))}s`);
    if (this.game.t <= 0) this.setMode('ui');
  }

  private endGame() {
    if (!this.game) return;
    let best = 0;
    try {
      best = Math.max(+localStorage.getItem('skv-best')! || 0, this.game.score);
      localStorage.setItem('skv-best', String(best));
    } catch {
      best = this.game.score;
    }
    this.toast(`Game over! ${this.game.score} popped · Best ${best}`);
    this.balloons.forEach((b) => this.glScene.remove(b));
    this.balloons.length = 0;
    this.game = null;
  }

  private drawFx(dt: number) {
    this.fx.clearRect(0, 0, this.W, this.H);
    this.fx.lineCap = this.fx.lineJoin = 'round';
    for (const s of this.strokes) {
      if (s.pts.length < 2) continue;
      if (s.panel && s.panel.element.hidden) continue;
      const w = ((s.panel ? 6 : 9) * 1000) / Math.max(1, this.strokeWorld(s, s.pts[0]).length());
      for (const [lw, alpha, col] of [
        [w * 2.6, 0.25, s.c],
        [w, 1, s.c],
        [w * 0.35, 0.9, '#fff'],
      ] as Array<[number, number, string]>) {
        this.fx.globalAlpha = alpha;
        this.fx.strokeStyle = col;
        this.fx.lineWidth = lw;
        this.fx.beginPath();
        let pen = false;
        for (const v of s.pts) {
          const [x, y, z] = this.scrOf(this.strokeWorld(s, v));
          if (z > 1) {
            pen = false;
            continue;
          }
          pen ? this.fx.lineTo(x, y) : this.fx.moveTo(x, y);
          pen = true;
        }
        this.fx.stroke();
      }
    }
    this.fx.globalAlpha = 1;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.l -= dt;
      if (p.l <= 0) {
        this.parts.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
      this.fx.globalAlpha = p.l / 0.6;
      this.fx.fillStyle = p.c;
      this.fx.beginPath();
      this.fx.arc(p.x, p.y, 6, 0, 7);
      this.fx.fill();
    }
    this.fx.globalAlpha = 1;
  }

  /* ---------- Actions ---------- */
  private toast(msg: string) {
    this.cb.onToast?.(msg);
  }

  public runAction(act: string, dataset: Record<string, string> = {}, el?: HTMLElement) {
    const kShow = () => {
      const kt = this.q(this.kb, '.ktext');
      if (kt) kt.textContent = this.kText;
    };

    const actions: Record<string, () => void> = {
      toggleLauncher: () => this.cb.onToggleLauncher?.(),
      play: () => this.ytCmd(this.ytState === 1 ? 'pauseVideo' : 'playVideo'),
      back: () => this.ytCmd('seekTo', [Math.max(0, this.ytTime - 10), true]),
      fwd: () => this.ytCmd('seekTo', [this.ytTime + 10, true]),
      mute: () => {
        this.ytCmd(this.muted ? 'unMute' : 'mute');
        this.muted = !this.muted;
        this.syncBtns();
        if (!this.muted) this.toast('Silent? Tap the unmute icon inside the video once.');
      },
      closer: () => this.resizeP(this.vid, 0.82),
      farther: () => this.resizeP(this.vid, 1.22),
      ytSubmit: () => {
        const inp = this.q<HTMLInputElement>(this.vid, '.ytInput');
        const val = inp?.value.trim() || '';
        if (!val) return this.toast('Paste a YouTube link or enter a search term');
        this.openYouTube(val);
      },
      ytPreset: () => {
        if (dataset.id) {
          this.loadYT(dataset.id);
          const inp = this.q<HTMLInputElement>(this.vid, '.ytInput');
          if (inp) inp.value = '';
        }
      },
      vidClose: () => {
        this.vid.element.hidden = true;
        this.ytCmd('pauseVideo');
        this.notifyOpenPanels();
      },
      ytHere: () => this.openYouTube(),
      webHere: () => this.openBrowser(),
      webSubmit: () => {
        const inp = this.q<HTMLInputElement>(this.web, '.wUrlInput');
        const val = inp?.value.trim() || '';
        if (!val) return this.toast('Enter a website URL or search query');
        this.openBrowser(val);
      },
      wGo: () => {
        if (dataset.u) this.openBrowser(dataset.u);
      },
      wBack: () => {
        if (this.webHist.length > 1) {
          this.webHist.pop();
          this.openBrowser(this.webHist[this.webHist.length - 1], false);
        } else {
          this.toast('Nothing to go back to');
        }
      },
      wReload: () => {
        const f = this.q<HTMLIFrameElement>(this.web, '.wf');
        if (f && f.src) f.src = f.src;
      },
      wClose: () => {
        this.web.element.hidden = true;
        this.notifyOpenPanels();
      },
      spotify: () => {
        this.spInit();
        this.front(this.sp);
        this.toast('First time: press Touch, then tap Spotify Play.');
      },
      spToggle: () => (this.spCtl ? this.spCtl.togglePlay() : this.toast('Spotify is still loading')),
      spBack: () => this.spCtl && this.spCtl.seek(Math.max(0, this.spPos - 15)),
      spFwd: () => this.spCtl && this.spCtl.seek(this.spPos + 15),
      spList: () => {
        const u = 'spotify:playlist:' + dataset.id;
        this.spCtl ? this.spCtl.loadUri(u) : (this.spQueued = u);
      },
      spClose: () => {
        this.sp.element.hidden = true;
        if (this.spCtl && !this.spPaused) this.spCtl.pause();
        this.notifyOpenPanels();
      },
      maps: () => {
        this.openBrowser('https://maps.google.com/maps?q=Coimbatore&output=embed');
      },
      kb: () => this.front(this.kb, -0.1),
      wxHere: () => this.front(this.wx),
      wxClose: () => {
        this.wx.element.hidden = true;
        this.notifyOpenPanels();
      },
      clockHere: () => this.front(this.clock),
      clockClose: () => {
        this.clock.element.hidden = true;
        this.notifyOpenPanels();
      },
      infoHere: () => this.front(this.info),
      infoClose: () => {
        this.info.element.hidden = true;
        this.notifyOpenPanels();
      },
      worldT: () => this.setWorld(this.world === 'room' ? 'space' : 'room'),
      room: () => this.setWorld('room'),
      space: () => this.setWorld('space'),
      key: () => {
        this.kText += dataset.k || '';
        kShow();
      },
      bksp: () => {
        this.kText = this.kText.slice(0, -1);
        kShow();
      },
      kClear: () => {
        this.kText = '';
        kShow();
      },
      kClose: () => {
        this.kb.element.hidden = true;
        this.notifyOpenPanels();
      },
      kGo: () => {
        if (!this.kText.trim()) return this.toast('Type something first');
        this.openBrowser(this.kText.trim());
      },
      kYT: () => {
        const id = this.parseYTId(this.kText);
        if (!id) return this.toast('Type or paste a YouTube link first');
        this.openYouTube(id);
      },
      kStock: () => {
        const t = this.kText.trim().toUpperCase().replace(/\s+/g, '');
        if (!t) return this.toast('Type a stock symbol like AAPL or BTCUSD');
        this.stockChart(t, t);
        this.front(this.stocks);
      },
      psHere: () => {
        this.front(this.ps);
      },
      castGo: () => {
        const inp = this.q<HTMLInputElement>(this.ps, '.psCodeInput');
        this.castConnect(inp?.value.trim() || '');
      },
      psUnmute: () => {
        if (!this.psSound()) this.toast('Connect to your Mac first');
      },
      gameMode: () => {
        this.handsPaused = !this.handsPaused;
        if (this.handsPaused) this.res = null;
        if (el) el.textContent = this.handsPaused ? 'Game mode: ON' : 'Game mode';
        this.toast(this.handsPaused ? 'Hand tracking paused for low latency' : 'Hand tracking resumed');
      },
      psClose: () => {
        this.ps.element.hidden = true;
        this.notifyOpenPanels();
      },
      stHere: () => {
        const f = this.q<HTMLIFrameElement>(this.stocks, '.stf');
        if (f && !f.getAttribute('src')) this.stockOverview();
        this.front(this.stocks);
      },
      stSym: () => this.stockChart(dataset.s || '', dataset.n),
      stOverview: () => this.stockOverview(),
      stClose: () => {
        this.stocks.element.hidden = true;
        this.notifyOpenPanels();
      },
      snap: () => this.snapshot(),
      flat: () => {
        const o = this.named[dataset.p || ''];
        if (o) this.flatOn(o);
      },
      flatOff: () => this.flatOff(),
      draw: () => {
        this.setMode('draw');
        this.toast('Draw in 3D space with your finger or pinch');
      },
      game: () => this.startGame(),
      obj: () => {
        this.addObject();
        this.cb.onCloseLauncher?.();
      },
      clearObj: () => {
        this.objects.forEach((o) => this.glScene.remove(o));
        this.objects.length = 0;
        this.toast('3D objects removed');
      },
      recenter: () => {
        this.layout();
        this.objects.forEach((o, i) =>
          o.position
            .copy(this.flatFwd().applyAxisAngle(this.UP, (i - (this.objects.length - 1) / 2) * 0.35))
            .multiplyScalar(900),
        );
        this.toast('Recentered spatial windows');
      },
      skel: () => {
        this.showSkel = !this.showSkel;
        this.toast(this.showSkel ? 'Hand skeleton visible' : 'Hand skeleton hidden');
      },
      swapLR: () => {
        this.swapLR = !this.swapLR;
        this.toast('Swapped left/right hand labels');
      },
      col: () => {
        this.penColor = dataset.c || '#6ee7ff';
        document.querySelectorAll('.sw').forEach((b) => b.classList.toggle('sel', b === el));
      },
      pBig: () => {
        const p = el?.closest('.panel') as (HTMLElement & { _obj?: PanelObj }) | null;
        if (p?._obj) this.resizeP(p._obj, 0.85);
      },
      pSmall: () => {
        const p = el?.closest('.panel') as (HTMLElement & { _obj?: PanelObj }) | null;
        if (p?._obj) this.resizeP(p._obj, 1.18);
      },
      penMode: () => {
        this.penLine = !this.penLine;
        if (el) el.textContent = this.penLine ? 'Line' : 'Free';
      },
      undo: () => {
        this.strokes.pop();
      },
      clearDraw: () => {
        this.strokes.length = 0;
        this.toast('Drawings cleared');
      },
      exitMode: () => this.setMode('ui'),
      closeAllPanels: () => {
        for (const p of this.panels) p.element.hidden = true;
        this.notifyOpenPanels();
        this.toast('All windows closed');
      },
    };

    const fn = actions[act];
    if (fn) fn();
  }

  private runEl(b: HTMLElement) {
    b.classList.add('flash');
    window.setTimeout(() => b.classList.remove('flash'), 180);
    const act = b.dataset.act;
    if (act) {
      const ds: Record<string, string> = {};
      for (const [k, v] of Object.entries(b.dataset)) {
        if (v !== undefined) ds[k] = v;
      }
      this.runAction(act, ds, b);
    }
  }

  /* ---------- Grabbing screens and 3D objects ---------- */
  private inQuad(x: number, y: number, qd: Array<[number, number, number]>) {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const a = qd[i];
      const b = qd[(i + 1) % 4];
      const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      if (c) {
        if (!s) s = Math.sign(c);
        else if (Math.sign(c) !== s) return false;
      }
    }
    return true;
  }

  private panelAt(x: number, y: number): PanelObj | null {
    let best: { o: PanelObj; d: number } | null = null;
    for (const o of this.panels) {
      const el = o.element;
      if (el.hidden) continue;
      const w = el.offsetWidth / 2 + 30;
      const h = el.offsetHeight / 2 + 30;
      if (!w || !h) continue;
      const qd = [
        [-w, h],
        [w, h],
        [w, -h],
        [-w, -h],
      ].map(([a, b]) => this.scrOf(o.localToWorld(new THREE.Vector3(a, b, 0))));
      if (qd.some((p) => p[2] > 1 || !isFinite(p[0]))) continue;
      if (this.inQuad(x, y, qd)) {
        const c = this.scrOf(o.position);
        const d = Math.hypot(c[0] - x, c[1] - y);
        if (!best || d < best.d) best = { o, d };
      }
    }
    return best ? best.o : null;
  }

  private startDrag(kind: 'panel' | 'obj', o: any, x: number, y: number) {
    if (kind === 'panel') {
      const c = this.scrOf(o.position);
      this.drag = { kind, o, ox: c[0] - x, oy: c[1] - y, span0: 0 };
      o.element.classList.add('held');
    } else {
      this.drag = { kind, o, x0: x, y0: y, ry: o.rotation.y, rx: o.rotation.x, span0: 0 };
      o.userData.spin = false;
    }
  }

  private endDrag() {
    if (!this.drag) return;
    if (this.drag.kind === 'panel') {
      this.drag.o.element.classList.remove('held');
    } else {
      const obj = this.drag.o;
      window.setTimeout(() => {
        obj.userData.spin = true;
      }, 2500);
    }
    this.drag = null;
  }

  private dragTo(x: number, y: number) {
    if (!this.drag) return;
    if (this.drag.kind === 'panel') {
      this.place(
        this.drag.o,
        this.rayDir(x + (this.drag.ox || 0), y + (this.drag.oy || 0)),
        this.drag.o.userData.dist,
      );
    } else {
      this.drag.o.rotation.y = (this.drag.ry || 0) + (x - (this.drag.x0 || 0)) * 0.012;
      this.drag.o.rotation.x = (this.drag.rx || 0) + (y - (this.drag.y0 || 0)) * 0.012;
    }
  }

  private twoHandScale(span: number) {
    if (!this.drag) return;
    if (!this.drag.span0) {
      this.drag.span0 = span;
      this.drag.d0 = this.drag.kind === 'panel' ? this.drag.o.userData.dist : this.drag.o.scale.x;
    }
    const k = span / this.drag.span0;
    if (this.drag.kind === 'panel') {
      this.drag.o.userData.dist = THREE.MathUtils.clamp((this.drag.d0 || 1200) / k, 420, 3000);
    } else {
      this.drag.o.scale.setScalar(THREE.MathUtils.clamp((this.drag.d0 || 0.7) * k, 0.3, 4));
    }
  }

  /* ---------- Hand Tracking ---------- */
  private track(now: number) {
    if (this.handsPaused || !this.hl || this.cam.readyState < 2 || this.cam.currentTime === this.lastT)
      return;
    this.lastT = this.cam.currentTime;
    try {
      this.res = this.hl.detectForVideo(this.cam, now);
    } catch {}
  }

  private dist2(a: [number, number], b: [number, number]) {
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }

  private toScr = (p: { x: number; y: number }): [number, number] => {
    const vw = this.cam.videoWidth || 1280;
    const vh = this.cam.videoHeight || 720;
    const s = Math.max(this.W / vw, this.H / vh);
    return [p.x * vw * s + (this.W - vw * s) / 2, p.y * vh * s + (this.H - vh * s) / 2];
  };

  private pick(x: number, y: number): HTMLElement | null {
    const el = document.elementFromPoint(x, y);
    const b = el ? el.closest<HTMLElement>('[data-act]') : null;
    if (b && this.mode !== 'ui' && !b.closest('.tbar')) return null;
    return b;
  }

  private setHover(el: HTMLElement | null) {
    if (el === this.hoverEl) return;
    this.hoverEl?.classList.remove('hover');
    this.hoverEl = el;
    el?.classList.add('hover');
  }

  private focusToggle(o: PanelObj) {
    if (o.userData.prev) {
      const p = o.userData.prev;
      o.userData.dist = p.d;
      o.position.copy(p.pos);
      o.lookAt(0, 0, 0);
      o.userData.prev = null;
      this.toast('Restored window position');
    } else {
      o.userData.prev = { pos: o.position.clone(), d: o.userData.dist };
      o.userData.dist = Math.min(o.userData.dist, 1050);
      this.front(o);
      this.toast('Brought forward');
    }
  }

  private pinchStart(size: number) {
    this.pinching = true;
    const t = this.hoverEl || this.pick(this.cur.x, this.cur.y);
    if (t) {
      this.runEl(t);
      return;
    }
    if (this.mode === 'draw') {
      const p = this.panelAt(this.cur.x, this.cur.y);
      const loc = p && this.onPanel(p, this.cur.x, this.cur.y);
      this.stroke = loc
        ? { c: this.penColor, panel: p, pts: [loc] }
        : { c: this.penColor, pts: [this.penPoint(this.cur.x, this.cur.y, size)] };
      this.stroke.line = this.penLine;
      this.strokes.push(this.stroke);
      return;
    }
    if (this.mode !== 'ui') return;
    const o = this.objAt(this.cur.x, this.cur.y);
    if (o) {
      this.startDrag('obj', o, this.cur.x, this.cur.y);
      return;
    }
    const p = this.panelAt(this.cur.x, this.cur.y);
    const now = performance.now();
    if (p && this.lastPinch.o === p && now - this.lastPinch.t < 450) {
      clearTimeout(this.playTimer);
      this.lastPinch = { o: null, t: 0 };
      this.focusToggle(p);
      return;
    }
    if (p) {
      this.pend = { o: p, x: this.cur.x, y: this.cur.y, t: now, video: p === this.vid };
      this.lastPinch = { o: p, t: now };
    }
  }

  private pinchEnd() {
    this.pinching = false;
    if (this.pend && !this.drag && this.pend.video && performance.now() - this.pend.t < 350) {
      this.playTimer = window.setTimeout(() => this.runAction('play'), 380);
    }
    this.pend = null;
    this.stroke = null;
    this.endDrag();
  }

  private drawHand(P: Array<[number, number]> & { side?: string }, size: number) {
    const BONES = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [0, 5],
      [5, 6],
      [6, 7],
      [7, 8],
      [5, 9],
      [9, 10],
      [10, 11],
      [11, 12],
      [9, 13],
      [13, 14],
      [14, 15],
      [15, 16],
      [13, 17],
      [17, 18],
      [18, 19],
      [19, 20],
      [0, 17],
    ];
    const PALM = [0, 1, 5, 9, 13, 17];
    this.hx.beginPath();
    PALM.forEach((i, k) => (k ? this.hx.lineTo(...P[i]) : this.hx.moveTo(...P[i])));
    this.hx.closePath();
    this.hx.fillStyle = 'rgba(210,220,255,.16)';
    this.hx.fill();
    this.hx.lineCap = this.hx.lineJoin = 'round';
    this.hx.strokeStyle = 'rgba(210,220,255,.28)';
    this.hx.lineWidth = size * 0.18;
    this.hx.beginPath();
    for (const [a, b] of BONES) {
      this.hx.moveTo(...P[a]);
      this.hx.lineTo(...P[b]);
    }
    this.hx.stroke();
    this.hx.strokeStyle = 'rgba(255,255,255,.8)';
    this.hx.lineWidth = 1.5;
    this.hx.stroke();
  }

  private handle(dt: number): Array<[number, number]> {
    this.hx.clearRect(0, 0, this.W, this.H);
    this.palmCooldown = Math.max(0, this.palmCooldown - dt);
    const hd = (this.res && (this.res.handednesses || this.res.handedness)) || [];
    const hands = ((this.res && this.res.landmarks) || []).map((lm: any[], i: number) => {
      const P = lm.map(this.toScr) as Array<[number, number]> & { side?: string };
      const n = hd[i] && hd[i][0] && hd[i][0].categoryName;
      P.side = n ? ((n === 'Left') !== this.swapLR ? 'L' : 'R') : '?';
      return P;
    });
    hands.sort((a: any, b: any) => Number(b.side === 'R') - Number(a.side === 'R'));
    if (!hands.length) {
      if (this.pinching) this.pinchEnd();
      this.cur.on = false;
      this.palmT = 0;
      this.dwellT = 0;
      this.setHover(null);
      for (const o of this.panels) o.element.classList.remove('aim');
      return [];
    }
    if (this.showSkel) hands.forEach((P: any) => this.drawHand(P, this.dist2(P[0], P[9])));
    const P = hands[0];
    const size = this.dist2(P[0], P[9]) || 1;
    const pd = this.dist2(P[4], P[8]) / size;
    const ext = (t: number, p: number) => this.dist2(P[0], P[t]) > this.dist2(P[0], P[p]) * 1.12;
    const pointing = ext(8, 6) && !ext(12, 10) && !ext(16, 14) && pd > 0.42;

    const tx = pointing ? P[8][0] : (P[4][0] + P[8][0]) / 2;
    const ty = pointing ? P[8][1] : (P[4][1] + P[8][1]) / 2;
    if (!this.cur.on) {
      this.cur.x = tx;
      this.cur.y = ty;
      this.cur.on = true;
    }
    const k = this.pinching ? 0.4 : 0.55;
    this.cur.x += (tx - this.cur.x) * k;
    this.cur.y += (ty - this.cur.y) * k;

    if (!this.pinching && pd < 0.33) this.pinchStart(size);
    else if (this.pinching && pd > 0.5) this.pinchEnd();

    if (
      this.pend &&
      !this.drag &&
      (this.dist2([this.cur.x, this.cur.y], [this.pend.x, this.pend.y]) > 18 ||
        performance.now() - this.pend.t > 250)
    ) {
      this.startDrag('panel', this.pend.o, this.pend.x, this.pend.y);
    }

    if (this.pinching && this.stroke) {
      const np = this.stroke.panel
        ? this.onPanel(this.stroke.panel, this.cur.x, this.cur.y)
        : this.penPoint(this.cur.x, this.cur.y, size);
      if (np) {
        if (this.stroke.line) this.stroke.pts[1] = np;
        else {
          const [lx, ly] = this.scrOf(
            this.strokeWorld(this.stroke, this.stroke.pts[this.stroke.pts.length - 1]),
          );
          if (Math.hypot(lx - this.cur.x, ly - this.cur.y) > 3) this.stroke.pts.push(np);
        }
      }
    }

    if (this.drag && this.pinching) {
      const H2 = hands[1];
      if (H2 && this.dist2(H2[4], H2[8]) / (this.dist2(H2[0], H2[9]) || 1) < 0.36) {
        this.twoHandScale(
          Math.max(
            30,
            this.dist2(
              [this.cur.x, this.cur.y],
              [(H2[4][0] + H2[8][0]) / 2, (H2[4][1] + H2[8][1]) / 2],
            ),
          ),
        );
      } else {
        this.drag.span0 = 0;
      }
      this.dragTo(this.cur.x, this.cur.y);
    }

    if (!this.pinching) this.setHover(this.pick(this.cur.x, this.cur.y));
    const over = !this.pinching && this.mode === 'ui' && !this.hoverEl && this.panelAt(this.cur.x, this.cur.y);
    for (const o of this.panels) {
      o.element.classList.toggle('aim', o === over || (this.drag !== null && this.drag.o === o));
    }

    const dwellNeed = this.hoverEl?.classList.contains('key') ? 0.38 : 0.52;
    if (pointing && !this.pinching && this.hoverEl && this.hoverEl !== this.dwellDone) {
      if (this.hoverEl === this.dwellEl) this.dwellT += dt;
      else {
        this.dwellEl = this.hoverEl;
        this.dwellT = 0;
      }
      if (this.dwellT > dwellNeed) {
        this.runEl(this.hoverEl);
        this.dwellDone = this.hoverEl;
        this.dwellT = 0;
      }
    } else {
      this.dwellT = 0;
      if (this.hoverEl !== this.dwellDone) this.dwellDone = null;
      if (!this.hoverEl) this.dwellDone = null;
    }

    const isFist = (Q: Array<[number, number]>) =>
      [
        [8, 6],
        [12, 10],
        [16, 14],
        [20, 18],
      ].every(([t, p]) => this.dist2(Q[0], Q[t]) < this.dist2(Q[0], Q[p]) * 1.0);
    if (hands.some(isFist)) {
      this.fistT += dt;
      if (this.fistT > 0.3) {
        this.cb.onCloseLauncher?.();
        this.fistT = -1;
      }
    } else {
      this.fistT = 0;
    }

    const isOpen = (Q: Array<[number, number]>) => {
      const sz = this.dist2(Q[0], Q[9]) || 1;
      const e2 = (t: number, p: number) => this.dist2(Q[0], Q[t]) > this.dist2(Q[0], Q[p]) * 1.12;
      return (
        this.dist2(Q[4], Q[8]) / sz > 0.6 &&
        [
          [8, 6],
          [12, 10],
          [16, 14],
          [20, 18],
        ].every(([t, p]) => e2(t, p))
      );
    };
    const PH = hands.find((h: any) => h !== P && isOpen(h)) || (isOpen(P) && !this.pinching ? P : null);
    if (PH && this.palmCooldown <= 0) {
      const psz = this.dist2(PH[0], PH[9]) || 1;
      if (this.palmPos && this.dist2(this.palmPos, PH[9]) < psz * 0.35) this.palmT += dt;
      else {
        this.palmT = 0;
        this.palmPos = PH[9];
      }
      if (this.palmT > 0.6) {
        this.cb.onToggleLauncher?.();
        this.palmT = 0;
        this.palmCooldown = 1.5;
      }
    } else {
      this.palmT = 0;
      this.palmPos = null;
    }

    // Spatial hand cursor
    const hot = !!this.hoverEl || this.pinching || !!over;
    const g = this.hx.createLinearGradient(P[0][0], P[0][1], this.cur.x, this.cur.y);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, hot ? 'rgba(110,231,255,.95)' : 'rgba(255,255,255,.8)');
    if (!pointing) {
      this.hx.strokeStyle = g;
      this.hx.lineWidth = 3;
      this.hx.beginPath();
      this.hx.moveTo(P[0][0], P[0][1]);
      this.hx.lineTo(this.cur.x, this.cur.y);
      this.hx.stroke();
    }
    this.hx.beginPath();
    this.hx.arc(this.cur.x, this.cur.y, this.pinching ? 9 : pointing ? 11 : 15, 0, 7);
    this.hx.lineWidth = 3;
    this.hx.strokeStyle = this.mode === 'draw' ? this.penColor : hot ? '#6ee7ff' : '#fff';
    this.hx.stroke();
    if (this.pinching) {
      this.hx.fillStyle = this.mode === 'draw' ? this.penColor : '#6ee7ff';
      this.hx.fill();
    }
    if (this.dwellT > 0.03) {
      this.hx.beginPath();
      this.hx.arc(
        this.cur.x,
        this.cur.y,
        22,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.dwellT / dwellNeed),
      );
      this.hx.strokeStyle = '#6ee7ff';
      this.hx.lineWidth = 5;
      this.hx.stroke();
    }

    return hands.map((h: any) => h[8]);
  }

  /* ---------- Flat Touch Mode ---------- */
  private flatOn(o: PanelObj) {
    if (this.flatO) this.flatOff();
    this.flatO = o;
    o.element.hidden = false;
    this.cb.onCloseLauncher?.();
    const camEl = this.css.domElement.firstChild?.firstChild as HTMLElement | undefined;
    if (!camEl) return;
    const el = o.element;
    this.flatSaved = {
      camT: camEl.style.transform,
      camS: camEl.style.transformStyle,
      elT: el.style.transform,
    };
    camEl.style.transform = 'none';
    camEl.style.transformStyle = 'flat';
    for (const p of this.panels) if (p !== o) p.element.style.visibility = 'hidden';
    this.glCanvas.style.visibility = 'hidden';
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const k = Math.min((this.W * 0.94) / w, (this.H - 190) / h);
    el.style.transform = `translate(${this.W / 2 - w / 2}px, ${this.H / 2 - h / 2 - 10}px) scale(${k})`;
    this.cb.onFlatModeChange?.(true);
  }

  private flatOff() {
    if (!this.flatO || !this.flatSaved) return;
    const camEl = this.css.domElement.firstChild?.firstChild as HTMLElement | undefined;
    const el = this.flatO.element;
    if (camEl) {
      camEl.style.transform = this.flatSaved.camT;
      camEl.style.transformStyle = this.flatSaved.camS || 'preserve-3d';
    }
    el.style.transform = this.flatSaved.elT;
    for (const p of this.panels) p.element.style.visibility = '';
    this.glCanvas.style.visibility = '';
    this.flatO.position.x += 0.01;
    this.flatO = null;
    this.flatSaved = null;
    this.cb.onFlatModeChange?.(false);
  }

  /* ---------- Snapshot ---------- */
  private snapshot() {
    const PNAME: Record<string, string> = {
      vid: 'YouTube',
      info: 'Hand Controls',
      clock: '',
      wx: '',
      web: 'Browser',
      kb: 'Keyboard',
      stocks: 'Markets',
      sp: 'Spotify',
      ps: 'PS5 Cast',
    };
    const c = document.createElement('canvas');
    c.width = this.W * this.DPR;
    c.height = this.H * this.DPR;
    const x = c.getContext('2d')!;
    x.scale(this.DPR, this.DPR);
    if (this.world === 'room' && this.cam.videoWidth) {
      const vw = this.cam.videoWidth;
      const vh = this.cam.videoHeight;
      const s = Math.max(this.W / vw, this.H / vh);
      x.drawImage(this.cam, (this.W - vw * s) / 2, (this.H - vh * s) / 2, vw * s, vh * s);
    } else {
      x.drawImage(this.env, 0, 0, this.W, this.H);
    }
    for (const [k, o] of Object.entries(this.named)) {
      const el = o.element;
      if (el.hidden) continue;
      const w = el.offsetWidth / 2;
      const h = el.offsetHeight / 2;
      const qd = [
        [-w, h],
        [w, h],
        [w, -h],
        [-w, -h],
      ].map(([a, b]) => this.scrOf(o.localToWorld(new THREE.Vector3(a, b, 0))));
      if (qd.some((p) => p[2] > 1 || !isFinite(p[0]))) continue;
      x.beginPath();
      qd.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
      x.closePath();
      x.fillStyle = 'rgba(16,20,29,.82)';
      x.fill();
      x.strokeStyle = 'rgba(255,255,255,.3)';
      x.lineWidth = 1.5;
      x.stroke();
      const cx = qd.reduce((a, p) => a + p[0], 0) / 4;
      const cy = qd.reduce((a, p) => a + p[1], 0) / 4;
      const pw = Math.hypot(qd[1][0] - qd[0][0], qd[1][1] - qd[0][1]);
      const label =
        k === 'clock'
          ? this.q(this.clock, '.t')?.textContent || ''
          : k === 'wx'
            ? `${this.q(this.wx, '.wxI')?.textContent || ''} ${this.q(this.wx, '.wxT')?.textContent || ''}`
            : PNAME[k] || '';
      x.fillStyle = '#fff';
      x.font = `600 ${Math.max(12, Math.min(40, pw / 9))}px Poppins,sans-serif`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(label, cx, cy);
    }
    this.gl.render(this.glScene, this.camera);
    x.drawImage(this.glCanvas, 0, 0, this.W, this.H);
    x.drawImage(this.fxCanvas, 0, 0, this.W, this.H);
    x.drawImage(this.handsCanvas, 0, 0, this.W, this.H);
    x.fillStyle = 'rgba(0,0,0,.5)';
    x.fillRect(this.W - 144, this.H - 42, 130, 28);
    x.fillStyle = '#6ee7ff';
    x.font = '600 14px Poppins,sans-serif';
    x.textAlign = 'center';
    x.fillText('ARZ VISION', this.W - 79, this.H - 27);
    this.cb.onSnapshot?.(c.toDataURL('image/jpeg', 0.9));
    this.cb.onCloseLauncher?.();
  }

  private saveLayout() {
    try {
      const L = {
        world: this.world,
        yt: this.ytId,
        web: this.webHist[this.webHist.length - 1] || '',
      };
      localStorage.setItem(this.LKEY, JSON.stringify(L));
    } catch {}
  }

  private loop = (now: number) => {
    if (this.destroyed) return;
    const dt = Math.min(0.1, (now - this.prevNow) / 1000);
    this.prevNow = now;
    this.updCam();
    this.track(now);
    const tips = this.handle(dt);
    if (this.touchTip) tips.push(this.touchTip);
    this.updGame(dt, tips);
    this.animObjects(dt, now / 1000);
    if (this.world === 'space') this.drawEnv();
    this.drawFx(dt);
    this.gl.render(this.glScene, this.camera);
    if (!this.flatO) this.css.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this.loop);
  };
}
