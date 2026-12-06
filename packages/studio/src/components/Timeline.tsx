/**
 * 中央多轨时间轴（规格 §11.2）。
 *
 * 绘制用 Canvas 2D（规格 §4 技术选型）。
 *
 * 重要设计（规格 §11.2 最后一段）：
 * 没有显式定义 Clip 的作品，不应人为推断出工程 Clip 边界。
 * 所以这里画的是**实际事件**，不是虚构的片段块。
 *
 * 播放指针从 Transport 的 currentTime 来，不做时间累加。
 */

import { useEffect, useRef, useState } from 'react';
import type { StudioComposition, StudioEvent, StudioTrack } from '../store.ts';
import type { Transport, TransportState } from '../transport.ts';

interface Props {
  composition: StudioComposition;
  selectedTrackId: string | null;
  onSelectTrack: (id: string) => void;
  transport: Transport;
}

const LANE_HEIGHT = 44;
const RULER_HEIGHT = 28;
const LABEL_WIDTH = 132;
const MIN_ZOOM = 12; // 每小节的像素宽度
const MAX_ZOOM = 160;

export function Timeline({ composition, selectedTrackId, onSelectTrack, transport }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(40);
  const [state, setState] = useState<TransportState>(() => transport.getState());
  const scrollRef = useRef(0);

  useEffect(() => transport.subscribe(setState), [transport]);

  const secondsPerBar = composition.durationSeconds / Math.max(composition.bars, 1);
  const width = LABEL_WIDTH + composition.bars * zoom;
  const height = RULER_HEIGHT + composition.tracks.length * LANE_HEIGHT;

  // ---------------------------------------------------------------- 波形
  // 渲染完成后再取：波形接口读的是磁盘上已渲染的 WAV，先取只会拿到 404。
  const [waveform, setWaveform] = useState<
    ReadonlyArray<{ min: number; max: number }> | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    setWaveform(null);

    void (async () => {
      try {
        const response = await fetch(`/api/waveform/${encodeURIComponent(composition.id)}`);
        // 404 = 尚未渲染，不是错误，只是暂时没有波形可画
        if (!response.ok) return;
        const body = (await response.json()) as {
          data?: ReadonlyArray<{ min: number; max: number }>;
        };
        if (!cancelled && body.data && body.data.length > 0) setWaveform(body.data);
      } catch {
        // 波形是可选增强，取不到不影响试听与事件显示
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [composition.id, composition.revision]);

  // ------------------------------------------------------------------ 绘制
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    drawBackground(ctx, width, height);
    drawSections(ctx, composition, zoom);
    drawGrid(ctx, composition, zoom, height);
    drawRuler(ctx, composition, zoom);
    drawTracks(ctx, composition, zoom, selectedTrackId, waveform);
    drawPlayhead(ctx, state.currentTime, secondsPerBar, zoom, height);
  }, [composition, zoom, selectedTrackId, state.currentTime, secondsPerBar, width, height, waveform]);

  function handleClick(event: React.MouseEvent<HTMLDivElement>): void {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const rect = canvas.getBoundingClientRect();
    const y = event.clientY - rect.top;

    // 点在轨道区：选中该轨
    if (y > RULER_HEIGHT) {
      const lane = Math.floor((y - RULER_HEIGHT) / LANE_HEIGHT);
      const track = composition.tracks[lane];
      if (track) onSelectTrack(track.id);
      return;
    }

    // 点在标尺：跳转
    const x = event.clientX - rect.left - LABEL_WIDTH;
    if (x >= 0) {
      const bar = x / zoom;
      transport.seek(bar * secondsPerBar);
    }
  }

  return (
    <div className="timeline">
      <div className="timeline-toolbar">
        <span className="timeline-label">时间轴</span>
        <label className="zoom-control">
          缩放
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>
        <span className="timeline-hint">点击标尺跳转 · 点击轨道切换检查对象</span>
      </div>

      <div className="timeline-scroll" ref={containerRef} onScroll={(e) => {
        scrollRef.current = (e.target as HTMLDivElement).scrollLeft;
      }}>
        <div onClick={handleClick} className="timeline-canvas-wrap">
          <canvas ref={canvasRef} className="timeline-canvas" />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 绘制函数

function drawBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = '#0F1117';
  ctx.fillRect(0, 0, width, height);
}

function drawSections(
  ctx: CanvasRenderingContext2D,
  composition: StudioComposition,
  zoom: number,
): void {
  for (const section of composition.sections) {
    const x = LABEL_WIDTH + section.startBar * zoom;
    const w = section.bars * zoom;
    // 段落底色，只在标尺下方淡淡铺一层
    ctx.fillStyle = `${section.color ?? '#2563EB'}18`;
    ctx.fillRect(x, RULER_HEIGHT, w, ctx.canvas.height);

    ctx.fillStyle = section.color ?? '#6B7280';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(section.name, x + 6, RULER_HEIGHT / 2);
  }
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  composition: StudioComposition,
  zoom: number,
  height: number,
): void {
  ctx.strokeStyle = '#1F2430';
  ctx.lineWidth = 1;

  // 每小节一条线；缩得太小时每 4 小节一条
  const step = zoom < 20 ? 4 : 1;
  for (let bar = 0; bar <= composition.bars; bar += step) {
    const x = LABEL_WIDTH + bar * zoom + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, RULER_HEIGHT);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  // 轨道分隔线
  ctx.strokeStyle = '#1A1F2A';
  for (let i = 0; i <= composition.tracks.length; i++) {
    const y = RULER_HEIGHT + i * LANE_HEIGHT + 0.5;
    ctx.beginPath();
    ctx.moveTo(LABEL_WIDTH, y);
    ctx.lineTo(LABEL_WIDTH + composition.bars * zoom, y);
    ctx.stroke();
  }
}

function drawRuler(
  ctx: CanvasRenderingContext2D,
  composition: StudioComposition,
  zoom: number,
): void {
  ctx.fillStyle = '#12151D';
  ctx.fillRect(0, 0, ctx.canvas.width, RULER_HEIGHT);

  ctx.fillStyle = '#8B95A7';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textBaseline = 'middle';

  const step = zoom < 24 ? 4 : zoom < 40 ? 2 : 1;
  for (let bar = 0; bar <= composition.bars; bar += step) {
    const x = LABEL_WIDTH + bar * zoom;
    // UI 显示 1-based 小节号（规格 §7.5）
    ctx.fillText(String(bar + 1), x + 3, RULER_HEIGHT / 2);
  }
}

function drawTracks(
  ctx: CanvasRenderingContext2D,
  composition: StudioComposition,
  zoom: number,
  selectedTrackId: string | null,
  waveform: ReadonlyArray<{ min: number; max: number }> | null,
): void {
  composition.tracks.forEach((track, index) => {
    const laneY = RULER_HEIGHT + index * LANE_HEIGHT;
    const isSelected = track.id === selectedTrackId;

    // 选中轨道高亮
    if (isSelected) {
      ctx.fillStyle = '#161C28';
      ctx.fillRect(LABEL_WIDTH, laneY, composition.bars * zoom, LANE_HEIGHT);
    }

    // 左侧轨道名
    ctx.fillStyle = '#0B0D12';
    ctx.fillRect(0, laneY, LABEL_WIDTH, LANE_HEIGHT);

    ctx.fillStyle = track.color ?? '#4B5563';
    ctx.fillRect(0, laneY + 8, 3, LANE_HEIGHT - 16);

    ctx.fillStyle = isSelected ? '#E6EAF2' : '#B6BECC';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncate(track.name, 14), 12, laneY + LANE_HEIGHT / 2);

    // 事件
    const events = composition.events.filter((e) => e.trackId === track.id);
    drawEvents(ctx, events, laneY, zoom, track);
  });

  // 整轨波形铺在事件下方，作为「实际声音」的参考。
  // 它是整首混音而不是单轨——单轨波形需要单独渲染每条分轨，代价太大。
  if (waveform && waveform.length > 0) {
    drawWaveform(ctx, waveform, composition, zoom);
  }
}

/**
 * 在轨道区底部画一条整轨波形。
 *
 * 波形来自实际渲染的 WAV，不是装饰：没有渲染过就没有波形（接口返回 404），
 * 界面不画假数据。
 */
function drawWaveform(
  ctx: CanvasRenderingContext2D,
  points: ReadonlyArray<{ min: number; max: number }>,
  composition: StudioComposition,
  zoom: number,
): void {
  const width = composition.bars * zoom;
  const baseline = RULER_HEIGHT + composition.tracks.length * LANE_HEIGHT - 6;
  const amplitude = 5;

  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();

  // 时间轴按小节铺满，而波形覆盖整段音频（含尾音），所以按桶索引直接映射到
  // 可视宽度，不按小节换算。
  const step = width / points.length;
  for (let i = 0; i < points.length; i++) {
    const x = LABEL_WIDTH + i * step;
    const point = points[i]!;
    ctx.moveTo(x, baseline - point.max * amplitude);
    ctx.lineTo(x, baseline - point.min * amplitude);
  }

  ctx.stroke();
  ctx.restore();
}

function drawEvents(
  ctx: CanvasRenderingContext2D,
  events: StudioEvent[],
  laneY: number,
  zoom: number,
  track: StudioTrack,
): void {
  const color = track.color ?? '#6B7280';
  const pitched = events.filter((e) => e.pitch !== undefined);

  // 有音高的轨道：用相对音高决定纵向位置，避免全部叠在一条线上
  let minPitch = 0;
  let maxPitch = 0;
  if (pitched.length > 0) {
    const pitches = pitched.map((e) => e.pitch!);
    minPitch = Math.min(...pitches);
    maxPitch = Math.max(...pitches);
  }
  const pitchSpan = Math.max(1, maxPitch - minPitch);

  for (const event of events) {
    const x = LABEL_WIDTH + event.startCycle * zoom;
    const w = Math.max(2, event.durationCycles * zoom - 1);

    let y = laneY + 10;
    let h = LANE_HEIGHT - 20;

    if (event.pitch !== undefined) {
      // 音高越高，位置越靠上
      const ratio = (event.pitch - minPitch) / pitchSpan;
      h = Math.max(4, (LANE_HEIGHT - 20) / Math.max(2, pitchSpan + 1));
      y = laneY + 10 + (1 - ratio) * (LANE_HEIGHT - 20 - h);
    }

    // 力度影响透明度（规格 §11.3：颜色或透明度表示力度）
    const gain = event.gain ?? 1;
    ctx.globalAlpha = Math.min(1, Math.max(0.25, gain));

    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  ctx.globalAlpha = 1;
}

function drawPlayhead(
  ctx: CanvasRenderingContext2D,
  currentTime: number,
  secondsPerBar: number,
  zoom: number,
  height: number,
): void {
  if (!Number.isFinite(currentTime) || secondsPerBar <= 0) return;

  const bar = currentTime / secondsPerBar;
  const x = LABEL_WIDTH + bar * zoom;

  ctx.strokeStyle = '#F43F5E';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, height);
  ctx.stroke();

  // 顶部小三角
  ctx.fillStyle = '#F43F5E';
  ctx.beginPath();
  ctx.moveTo(x - 5, 0);
  ctx.lineTo(x + 5, 0);
  ctx.lineTo(x, 7);
  ctx.closePath();
  ctx.fill();
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
