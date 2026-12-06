/**
 * 底部检查器（规格 §11.3 / §11.5）。
 *
 * 乐器轨道显示钢琴卷帘；采样轨道显示事件列表。
 * 钢琴卷帘根据 Render Plan 里的**真实音符事件**绘制，不是示意图。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { StudioComposition, StudioTrack } from '../store.ts';
import type { Transport, TransportState } from '../transport.ts';

interface Props {
  composition: StudioComposition;
  selectedTrack: StudioTrack | null;
  transport: Transport;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function midiToLabel(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export function Inspector({ composition, selectedTrack, transport }: Props) {
  const [state, setState] = useState<TransportState>(() => transport.getState());
  useEffect(() => transport.subscribe(setState), [transport]);

  const events = useMemo(
    () =>
      selectedTrack ? composition.events.filter((e) => e.trackId === selectedTrack.id) : [],
    [composition, selectedTrack],
  );

  const pitched = events.filter((e) => e.pitch !== undefined);

  return (
    <section className="inspector">
      <div className="inspector-header">
        <span className="inspector-title">
          {selectedTrack ? selectedTrack.name : '未选择轨道'}
        </span>
        {selectedTrack && (
          <span className="inspector-meta">
            {selectedTrack.type === 'instrument' ? '乐器' : '采样'} · {events.length} 事件
            {selectedTrack.gainDb !== undefined && ` · ${selectedTrack.gainDb} dB`}
          </span>
        )}
      </div>

      <div className="inspector-body">
        {!selectedTrack ? (
          <p className="inspector-empty">在左侧或时间轴上选择一条轨道。</p>
        ) : pitched.length > 0 ? (
          <PianoRoll
            events={pitched}
            composition={composition}
            currentTime={state.currentTime}
          />
        ) : events.length > 0 ? (
          <EventList events={events} composition={composition} />
        ) : (
          <p className="inspector-empty">
            这条轨道没有任何事件。检查 pattern 是否写错，或 <code>arrange</code> 的小节数是否够。
          </p>
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------- 钢琴卷帘

interface PianoRollProps {
  events: Array<{ startCycle: number; durationCycles: number; pitch?: number; gain?: number }>;
  composition: StudioComposition;
  currentTime: number;
}

function PianoRoll({ events, composition, currentTime }: PianoRollProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [width, setWidth] = useState(900);
  const ROLL_HEIGHT = 150;
  const KEY_WIDTH = 46;

  const pitches = events.map((e) => e.pitch!);
  const minPitch = Math.min(...pitches) - 1;
  const maxPitch = Math.max(...pitches) + 1;
  const pitchSpan = Math.max(1, maxPitch - minPitch);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = ROLL_HEIGHT * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${ROLL_HEIGHT}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0F1117';
    ctx.fillRect(0, 0, width, ROLL_HEIGHT);

    const barsVisible = composition.bars;
    const barWidth = (width - KEY_WIDTH) / Math.max(1, barsVisible);
    const rowHeight = ROLL_HEIGHT / pitchSpan;

    // 横线（每条代表一个半音）
    for (let p = 0; p < pitchSpan; p++) {
      const midi = maxPitch - p;
      const y = p * rowHeight;
      const isBlack = [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);

      ctx.fillStyle = isBlack ? '#12161F' : '#161B26';
      ctx.fillRect(KEY_WIDTH, y, width - KEY_WIDTH, rowHeight);

      // 音名，只标 C
      if (((midi % 12) + 12) % 12 === 0) {
        ctx.fillStyle = '#5B657A';
        ctx.font = '9px system-ui, sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText(midiToLabel(midi), 4, y + rowHeight / 2);
      }
    }

    // 小节竖线
    ctx.strokeStyle = '#232A38';
    for (let bar = 0; bar <= barsVisible; bar++) {
      const x = KEY_WIDTH + bar * barWidth + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ROLL_HEIGHT);
      ctx.stroke();
    }

    // 音符
    const color = '#38BDF8';
    for (const event of events) {
      const x = KEY_WIDTH + (event.startCycle / Math.max(1, barsVisible)) * (width - KEY_WIDTH);
      const w = Math.max(2, (event.durationCycles / Math.max(1, barsVisible)) * (width - KEY_WIDTH) - 1);
      const row = maxPitch - event.pitch!;
      const y = row * rowHeight;

      ctx.globalAlpha = Math.min(1, Math.max(0.4, event.gain ?? 0.8));
      ctx.fillStyle = color;
      ctx.fillRect(x, y + 1, w, Math.max(2, rowHeight - 2));
    }
    ctx.globalAlpha = 1;

    // 播放指针
    const secondsPerBar = composition.durationSeconds / Math.max(1, composition.bars);
    const bar = currentTime / secondsPerBar;
    const px = KEY_WIDTH + (bar / Math.max(1, barsVisible)) * (width - KEY_WIDTH);
    if (px >= KEY_WIDTH) {
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, ROLL_HEIGHT);
      ctx.stroke();
    }
  }, [events, composition, currentTime, width, minPitch, maxPitch, pitchSpan]);

  useEffect(() => {
    function onResize(): void {
      if (canvasRef.current?.parentElement) {
        setWidth(canvasRef.current.parentElement.clientWidth);
      }
    }
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <div className="piano-roll">
      <canvas ref={canvasRef} />
    </div>
  );
}

// ------------------------------------------------------------- 事件列表

function EventList({
  events,
  composition,
}: {
  events: Array<{ startCycle: number; durationCycles: number; sampleId?: string; type: string }>;
  composition: StudioComposition;
}) {
  const secondsPerBar = composition.durationSeconds / Math.max(1, composition.bars);
  const preview = events.slice(0, 60);

  return (
    <div className="event-list">
      <table>
        <thead>
          <tr>
            <th>小节</th>
            <th>时间</th>
            <th>类型</th>
            <th>音色 / 采样</th>
          </tr>
        </thead>
        <tbody>
          {preview.map((event, index) => (
            <tr key={index}>
              {/* 界面显示 1-based 小节号 */}
              <td>{(event.startCycle + 1).toFixed(2)}</td>
              <td>{(event.startCycle * secondsPerBar).toFixed(2)}s</td>
              <td>{event.type === 'note' ? '音符' : event.type === 'sample' ? '采样' : '控制'}</td>
              <td>{event.sampleId ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {events.length > preview.length && (
        <p className="event-list-more">
          显示前 {preview.length} 个，共 {events.length} 个
        </p>
      )}
    </div>
  );
}
