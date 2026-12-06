/**
 * 顶部播放控制条（规格 §11 表格：播放、暂停、停止、时间、BPM）。
 */

import { useEffect, useState } from 'react';
import type { Transport, TransportState } from '../transport.ts';
import type { StudioComposition } from '../store.ts';

interface Props {
  transport: Transport;
  composition: StudioComposition | undefined;
  rendering: boolean;
  reloading: boolean;
  revision: number;
}

/** 秒 → mm:ss.mmm */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.000';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(3).padStart(6, '0')}`;
}

export function TransportBar({ transport, composition, rendering, reloading, revision }: Props) {
  const [state, setState] = useState<TransportState>(() => transport.getState());

  useEffect(() => transport.subscribe(setState), [transport]);

  const duration = composition?.durationSeconds ?? state.duration;

  return (
    <header className="transport-bar">
      <div className="transport-left">
        <span className="brand">MusicKit Studio</span>
        {composition && (
          <span className="composition-title">
            {composition.title}
            <span className="composition-meta">
              {composition.bpm} BPM · {composition.bars} 小节
            </span>
          </span>
        )}
      </div>

      <div className="transport-center">
        <button
          type="button"
          className="transport-btn"
          onClick={() => (state.playing ? transport.pause() : void transport.play())}
          disabled={!composition || rendering}
          title={state.playing ? '暂停' : '播放'}
          aria-label={state.playing ? '暂停' : '播放'}
        >
          {state.playing ? '⏸' : '▶'}
        </button>
        <button
          type="button"
          className="transport-btn"
          onClick={() => transport.stop()}
          disabled={!composition}
          title="停止"
          aria-label="停止"
        >
          ⏹
        </button>

        <div className="transport-time">
          <span className="time-current">{formatTime(state.currentTime)}</span>
          <span className="time-sep">/</span>
          <span className="time-total">{formatTime(duration)}</span>
        </div>

        <input
          type="range"
          className="transport-seek"
          min={0}
          max={Math.max(duration, 0.001)}
          step={0.01}
          value={Math.min(state.currentTime, duration)}
          onChange={(event) => transport.seek(Number(event.target.value))}
          disabled={!composition}
          aria-label="播放位置"
        />
      </div>

      <div className="transport-right">
        {rendering && <span className="badge badge-busy">渲染中…</span>}
        {reloading && <span className="badge badge-busy">重新编译…</span>}
        <span className="badge" title="当前显示的版本号">
          r{revision}
        </span>
      </div>
    </header>
  );
}
