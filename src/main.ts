import './style.css';
import { getStage, formatTime } from './plan';

type Brush = 'electric' | 'manual';
type Duration = 2 | 3 | 4;
type Mode = 'ready' | 'running' | 'paused' | 'finished';
type Surface = '外侧' | '内侧' | '咬合面';
type WakeLockHandle = { release: () => Promise<void>; addEventListener: (type: string, listener: () => void) => void };

const STORE = 'chijian-settings-v1';
const areas = ['右上', '左上', '左下', '右下'] as const;
const surfaces: Surface[] = ['外侧', '内侧', '咬合面'];
const app = document.querySelector<HTMLDivElement>('#app')!;

function loadSettings(): { brush: Brush; duration: Duration; muted: boolean } {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(STORE) || '{}');
    const saved = data as Record<string, unknown>;
    return {
      brush: saved.brush === 'manual' ? 'manual' : 'electric',
      duration: saved.duration === 3 || saved.duration === 4 ? saved.duration : 2,
      muted: saved.muted === true,
    };
  } catch { return { brush: 'electric', duration: 2, muted: false }; }
}

const settings = loadSettings();
let mode: Mode = 'ready';
let elapsed = 0;
let resumedAt = 0;
let timer: number | undefined;
let wakeLock: WakeLockHandle | null = null;
let audio: AudioContext | null = null;
let lastStage = -1;

const icon = (name: string, size = 20) => {
  const paths: Record<string, string> = {
    spark: '<path d="M12 2.5 13.8 8l5.7 1.8-5.7 1.8L12 17.3l-1.8-5.7L4.5 9.8 10.2 8 12 2.5Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    play: '<path d="m9 5 11 7-11 7V5Z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    sound: '<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="m17 9 4 6m0-6-4 6"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;
};

function saveSettings() {
  try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* Settings remain usable for this visit. */ }
}
function totalMs() { return settings.duration * 60_000; }
function stageAt(ms: number) { return getStage(ms, settings.duration); }
const displayTime = formatTime;
function currentElapsed() { return mode === 'running' ? Math.min(totalMs(), elapsed + performance.now() - resumedAt) : elapsed; }
function stageInfo() {
  const stage = stageAt(currentElapsed());
  return { stage, areaIndex: Math.floor(stage / 3), surfaceIndex: stage % 3 };
}
function toothbrushIcon(brush: Brush) {
  if (brush === 'electric') return `<svg viewBox="0 0 44 68" fill="none" aria-hidden="true"><path d="M18 24h8l1.5 7v27a5.5 5.5 0 0 1-11 0V31L18 24Z" fill="#e2ece4" stroke="#426b55" stroke-width="1.5"/><path d="M19 23V9a3 3 0 0 1 6 0v14" stroke="#426b55" stroke-width="1.5"/><path d="M18 5h8v7h-8z" fill="#a9cfb7" stroke="#426b55" stroke-width="1.3"/><circle cx="22" cy="36" r="2" stroke="#426b55" stroke-width="1.2"/></svg>`;
  return `<svg viewBox="0 0 44 68" fill="none" aria-hidden="true"><path d="M20 20h5l1 10v29a4 4 0 0 1-8 0V30l2-10Z" fill="#f4e5d9" stroke="#936c57" stroke-width="1.5"/><path d="M20 20V7a3 3 0 0 1 6 0v13" stroke="#936c57" stroke-width="1.5"/><path d="M17 5h9v9h-9z" fill="#e7bfa8" stroke="#936c57" stroke-width="1.3"/><path d="M18 8h7M18 11h7" stroke="#936c57" stroke-width="1"/></svg>`;
}
function teethDiagram(areaIndex: number, surfaceIndex: number) {
  const upper = areaIndex < 2;
  const left = areaIndex === 0 || areaIndex === 3;
  const toothXs = [73, 111, 149, 187, 231, 269, 307, 345];
  const toothMarkup = [0, 1].map(row => toothXs.map((x, col) => {
    const isLeft = col < 4;
    const active = (row === 0) === upper && isLeft === left;
    const y = row === 0 ? 105 : 213;
    const rotation = (col - 3.5) * (row === 0 ? -1.8 : 1.8);
    return `<g transform="translate(${x} ${y}) rotate(${rotation})"><path class="tooth ${active ? 'tooth-active' : ''}" d="M-16-30 Q-20-35-16-40 Q-10-46 0-43 Q10-46 16-40 Q20-35 16-30 L14 15 Q12 34 0 36 Q-12 34-14 15Z"/><path class="tooth-shine" d="M-9-28 Q-11-34-5-36"/></g>`;
  }).join('')).join('');
  const brushX = left ? 130 : 288;
  const surfaceOffsets = upper ? [-47, 50, 17] : [47, -50, -17];
  const brushY = (upper ? 105 : 213) + surfaceOffsets[surfaceIndex];
  const angle = upper ? (surfaceIndex === 0 ? -12 : 12) : (surfaceIndex === 0 ? 12 : -12);
  const flipBristles = (upper && surfaceIndex === 0) || (!upper && surfaceIndex !== 0);
  return `<svg class="mouth-svg" viewBox="0 0 420 320" role="img" aria-label="镜像口腔示意图，当前高亮你的${areas[areaIndex]}牙齿${surfaces[surfaceIndex]}">
    <defs><linearGradient id="gum" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#eec3b4"/><stop offset="1" stop-color="#f6dbd1"/></linearGradient></defs>
    <text class="diagram-side" x="111" y="27" text-anchor="middle">你的右侧</text><text class="diagram-side" x="309" y="27" text-anchor="middle">你的左侧</text>
    <path d="M45 75 Q210 35 375 75 L375 116 Q210 90 45 116Z" fill="url(#gum)"/>
    <path d="M45 243 Q210 283 375 243 L375 202 Q210 228 45 202Z" fill="url(#gum)"/>
    ${toothMarkup}
    <path d="M57 160 H363" class="mouth-divider"/>
    <g transform="translate(${brushX} ${brushY}) rotate(${angle}) scale(1 ${flipBristles ? -1 : 1})"><g class="brush-moving ${settings.brush}">
      <path d="M-33 0h66v11h-66z" fill="#fff" stroke="#6d9479" stroke-width="2" rx="5"/>
      <path d="M-29-10v10m7-10v10m7-10v10m7-10v10m7-10v10m7-10v10m7-10v10m7-10v10m7-10v10" stroke="#83b898" stroke-width="3" stroke-linecap="round"/>
      <path d="M33 2h37q12 0 12 5t-12 5H33Z" fill="${settings.brush === 'electric' ? '#729d80' : '#d6a58b'}" stroke="#6d9479" stroke-width="2"/>
    </g></g>
    <g transform="translate(210 293)"><rect x="-63" y="-16" width="126" height="26" rx="13" fill="#fff" opacity=".85"/><text class="diagram-caption" text-anchor="middle" y="1">${areas[areaIndex]} · ${surfaces[surfaceIndex]}</text></g>
  </svg>`;
}
function guideText(surface: Surface, brush: Brush) {
  if (surface === '咬合面') return brush === 'electric' ? '刷毛轻放在咬合面，缓慢移过每颗牙。' : '刷毛轻放在咬合面，小幅前后刷动。';
  if (surface === '内侧') return brush === 'electric' ? '轻贴牙齿内侧，沿牙龈边缘逐颗缓慢移动。' : '沿牙龈边缘轻柔短刷；前牙内侧可竖起刷头。';
  return brush === 'electric' ? '轻贴牙齿外侧和牙龈边缘，逐颗缓慢移动。' : '刷毛朝向牙龈约 45°，轻柔地小幅前后刷。';
}
function render() {
  const { areaIndex, surfaceIndex } = stageInfo();
  const running = mode === 'running';
  const inSession = mode === 'running' || mode === 'paused';
  const finished = mode === 'finished';
  const shownArea = inSession ? areaIndex : 0;
  const shownSurface = inSession ? surfaceIndex : 0;
  const modeLabel = settings.brush === 'electric' ? '电动牙刷' : '手动牙刷';
  document.body.dataset.mode = mode;
  app.innerHTML = `<div class="page-shell">
    <main class="layout">
      <div class="left-column">
        <section class="controls" aria-label="${inSession ? '刷牙控制' : '刷牙设置'}">
          ${!inSession && !finished ? `<div class="section-heading"><div><span class="section-number">01 / 准备一下</span><h2>选择你的牙刷</h2></div><span class="small-note">可以随时更改</span></div>
            <div class="brush-options" role="group" aria-label="牙刷类型">
              <button class="brush-option ${settings.brush === 'electric' ? 'selected' : ''}" data-action="brush" data-value="electric" aria-pressed="${settings.brush === 'electric'}"><span class="brush-icon">${toothbrushIcon('electric')}</span><span class="brush-option-copy"><strong>电动牙刷</strong><small>Wave · 通用引导</small></span><span class="selection-dot"></span></button>
              <button class="brush-option ${settings.brush === 'manual' ? 'selected' : ''}" data-action="brush" data-value="manual" aria-pressed="${settings.brush === 'manual'}"><span class="brush-icon manual-icon">${toothbrushIcon('manual')}</span><span class="brush-option-copy"><strong>手动牙刷</strong><small>轻柔短幅刷动</small></span><span class="selection-dot"></span></button>
            </div>
            <div class="setting-row"><div><span class="section-number">02 / 按自己的节奏</span><h2>刷牙时长</h2></div><div class="duration-options" role="group" aria-label="刷牙时长">${([2, 3, 4] as const).map(n => `<button data-action="duration" data-value="${n}" class="duration ${settings.duration === n ? 'selected' : ''}" aria-pressed="${settings.duration === n}">${n}<span>分钟</span></button>`).join('')}</div></div>
            <button class="primary-button" data-action="start">开始刷牙 <span>${icon('arrow', 21)}</span></button>
            <p class="under-button">${icon('spark', 17)} 四个区域，跟着提示慢慢来</p><p class="source-note">电动模式使用通用刷牙指导；请以牙刷说明书及牙医建议为准。</p>` : ''}
          ${inSession ? `<div class="session-top"><div><span class="section-number">正在刷牙 · ${modeLabel}</span><h2>你的${areas[areaIndex]} · ${surfaces[surfaceIndex]}</h2></div><button class="sound-button" data-action="mute" aria-label="${settings.muted ? '开启提示音' : '关闭提示音'}" title="${settings.muted ? '开启提示音' : '关闭提示音'}">${icon(settings.muted ? 'mute' : 'sound', 21)}</button></div>
            <div class="timer-panel"><div><span class="timer-label">剩余时间</span><div class="big-timer" id="timer">${displayTime(totalMs() - currentElapsed())}</div></div><div class="timer-right"><span class="timer-label">当前进度</span><strong>${areaIndex + 1}<span> / 4 区域</span></strong></div></div>
            <div class="progress-track" role="progressbar" aria-label="刷牙进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(currentElapsed() / totalMs() * 100)}"><span id="progress-bar" style="width:${currentElapsed() / totalMs() * 100}%"></span></div>
            <div class="area-progress">${areas.map((area, i) => `<div class="area-step ${i < areaIndex ? 'done' : ''} ${i === areaIndex ? 'active' : ''}"><span>${i < areaIndex ? '✓' : String(i + 1).padStart(2, '0')}</span><small>${area}</small></div>`).join('')}</div>
            ${mode === 'paused' ? `<p class="paused-note">已暂停 · 准备好后继续</p>` : ''}
            <div class="session-actions"><button class="primary-button" data-action="${running ? 'pause' : 'resume'}">${icon(running ? 'pause' : 'play', 19)} ${running ? '暂停一下' : '继续刷牙'}</button><button class="secondary-button" data-action="reset">${icon('restart', 18)} 重新开始</button></div>` : ''}
          ${finished ? `<div class="finished-card"><span class="finished-check">${icon('check', 28)}</span><div><span class="section-number">一次完整的照顾</span><h2>刷牙完成</h2><p>已完成 ${settings.duration} 分钟 · 四个区域</p></div></div><button class="primary-button" data-action="reset">再来一次 <span>${icon('arrow', 21)}</span></button>` : ''}
        </section>
      </div>
      <aside class="visual-card" aria-label="刷牙动画引导">
        <div class="visual-top"><div><span class="visual-kicker">BRUSHING GUIDE <span>✳</span></span><h2>${finished ? '完成啦，笑一个' : inSession ? `现在，刷${areas[areaIndex]}${surfaces[surfaceIndex]}` : '每一面，都被看见'}</h2></div><span class="visual-count">${inSession ? `<span id="visual-timer" class="visual-timer" aria-label="剩余时间">${displayTime(totalMs() - currentElapsed())}</span>` : `01 <small>/ 04</small>`}</span></div>
        <div class="mouth-wrap ${running ? 'is-playing' : ''}">${teethDiagram(shownArea, shownSurface)}</div>
        <div class="visual-bottom"><div class="surface-tabs" aria-label="牙面">${surfaces.map((s, i) => `<span class="${i === shownSurface ? 'active' : ''}">${s}</span>`).join('')}</div><div class="guide-row"><span class="guide-icon">${icon('spark', 20)}</span><div><span class="guide-label">${inSession ? '这一面这样刷' : '准备好了吗？'}</span><p>${finished ? '每一面都完成了，记得温柔对待牙齿。' : inSession ? guideText(surfaces[surfaceIndex], settings.brush) : '开始后，高亮区域会指引你的刷牙路线。'}</p></div></div></div>
        <div class="mirror-note"><span>↔</span> 镜像视角 · 左右以你自己为准</div>
      </aside>
    </main>
    <footer><div><span class="footer-mark">✳</span> 一点点用心，每天都算数。</div><a href="https://www.nhs.uk/live-well/healthy-teeth-and-gums/how-to-keep-your-teeth-clean/" target="_blank" rel="noopener noreferrer">了解刷牙建议 ↗</a></footer>
  </div>`;
}
function updateTick() {
  if (mode !== 'running') return;
  const now = currentElapsed();
  if (now >= totalMs()) { finish(); return; }
  const stage = stageAt(now);
  if (stage !== lastStage) {
    if (lastStage >= 0 && Math.floor(stage / 3) !== Math.floor(lastStage / 3)) beep();
    lastStage = stage;
    render();
  }
  const timerEl = document.querySelector<HTMLElement>('#timer');
  const visualTimer = document.querySelector<HTMLElement>('#visual-timer');
  const bar = document.querySelector<HTMLElement>('#progress-bar');
  const progress = document.querySelector<HTMLElement>('.progress-track');
  if (timerEl) timerEl.textContent = displayTime(totalMs() - now);
  if (visualTimer) visualTimer.textContent = displayTime(totalMs() - now);
  if (bar) bar.style.width = `${now / totalMs() * 100}%`;
  progress?.setAttribute('aria-valuenow', String(Math.floor(now / totalMs() * 100)));
}
function initAudio() {
  try { audio ??= new AudioContext(); if (audio.state === 'suspended') void audio.resume(); } catch { /* Sound is optional. */ }
}
function beep() {
  if (settings.muted || !audio || audio.state !== 'running') return;
  try {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine'; oscillator.frequency.value = 740;
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, audio.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.28);
    oscillator.connect(gain); gain.connect(audio.destination);
    oscillator.start(); oscillator.stop(audio.currentTime + 0.3);
  } catch { /* Sound is optional. */ }
}
async function requestWakeLock() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || mode !== 'running') return;
  try {
    const handle = await navigator.wakeLock.request('screen');
    if (mode !== 'running' || document.visibilityState !== 'visible') { await handle.release(); return; }
    wakeLock = handle;
    handle.addEventListener('release', () => { if (wakeLock === handle) wakeLock = null; });
  } catch { /* Screen wake lock is not available in every browser. */ }
}
function releaseWakeLock() {
  const handle = wakeLock; wakeLock = null;
  if (handle) void handle.release().catch(() => {});
}
function start() {
  elapsed = 0; lastStage = 0; mode = 'running'; resumedAt = performance.now();
  initAudio(); render(); void requestWakeLock();
  window.clearInterval(timer); timer = window.setInterval(updateTick, 100);
}
function pause() {
  if (mode !== 'running') return;
  elapsed = currentElapsed();
  if (elapsed >= totalMs()) { finish(); return; }
  mode = 'paused'; window.clearInterval(timer); releaseWakeLock(); render();
}
function resume() {
  if (mode !== 'paused') return;
  mode = 'running'; resumedAt = performance.now(); initAudio(); render(); void requestWakeLock();
  timer = window.setInterval(updateTick, 100);
}
function finish() {
  elapsed = totalMs(); mode = 'finished'; window.clearInterval(timer); releaseWakeLock(); beep(); render();
}
function reset() {
  window.clearInterval(timer); releaseWakeLock(); elapsed = 0; lastStage = -1; mode = 'ready'; render();
}
app.addEventListener('click', (event) => {
  const target = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
  if (!target) return;
  switch (target.dataset.action) {
    case 'brush': settings.brush = target.dataset.value === 'manual' ? 'manual' : 'electric'; saveSettings(); render(); break;
    case 'duration': { const value = Number(target.dataset.value); if (value === 2 || value === 3 || value === 4) settings.duration = value; saveSettings(); render(); break; }
    case 'mute': settings.muted = !settings.muted; saveSettings(); if (!settings.muted) initAudio(); render(); break;
    case 'start': start(); break;
    case 'pause': pause(); break;
    case 'resume': resume(); break;
    case 'reset': reset(); break;
  }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pause(); });
render();
