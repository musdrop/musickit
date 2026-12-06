/**
 * 左侧项目浏览器（规格 §11.1）。
 *
 * 显示全部作品与当前作品的轨道。作品标识是 `<work-id>/<composition-id>`，
 * 所以不同作品目录可以有同名 Composition 而不冲突。
 *
 * 轨道行带 M/S 按钮，只影响试听，不改源码（规格 §11.5）。
 */

import type { StudioComposition } from '../store.ts';
import { useStudioStore, isTrackAudible } from '../store.ts';

interface Props {
  compositions: StudioComposition[];
  activeId: string | null;
  onSelect: (id: string) => void;
}

export function ProjectExplorer({ compositions, activeId, onSelect }: Props) {
  const { muted, soloed, toggleMute, toggleSolo } = useStudioStore();
  const active = compositions.find((c) => c.id === activeId);

  // 按作品目录分组：一个目录可以有多个 Composition（主版本、纯伴奏等）
  const groups = new Map<string, StudioComposition[]>();
  for (const composition of compositions) {
    const key = composition.workId || '(根)';
    const bucket = groups.get(key);
    if (bucket) bucket.push(composition);
    else groups.set(key, [composition]);
  }

  return (
    <aside className="explorer">
      <section className="explorer-section">
        <h2>作品</h2>
        <ul className="composition-list">
          {[...groups].map(([workId, items]) => (
            <li key={workId}>
              <div className="composition-group-title">{workId}</div>
              <ul className="composition-group">
                {items.map((composition) => (
                  <li key={composition.id}>
                    <button
                      type="button"
                      className={`composition-item ${composition.id === activeId ? 'is-active' : ''}`}
                      onClick={() => onSelect(composition.id)}
                    >
                      <span className="composition-name">{composition.title}</span>
                      <span className="composition-sub">
                        {composition.tracks.length} 轨 · {composition.bars} 小节
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      {active && (
        <section className="explorer-section explorer-tracks">
          <h2>轨道</h2>
          <ul className="track-list">
            {active.tracks.map((track) => {
              const audible = isTrackAudible(track.id, muted, soloed);
              return (
                <li
                  key={track.id}
                  className={`track-item ${audible ? '' : 'is-silent'}`}
                >
                  <span
                    className="track-color"
                    style={{ background: track.color ?? '#4B5563' }}
                    aria-hidden="true"
                  />
                  <span className="track-name" title={track.id}>
                    {track.name}
                  </span>
                  <span className="track-count">{track.eventCount}</span>
                  <button
                    type="button"
                    className={`track-toggle ${muted.has(track.id) ? 'is-on' : ''}`}
                    onClick={() => toggleMute(track.id)}
                    title="静音（只影响试听）"
                    aria-label={`静音 ${track.name}`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    className={`track-toggle ${soloed.has(track.id) ? 'is-on' : ''}`}
                    onClick={() => toggleSolo(track.id)}
                    title="独奏（只影响试听）"
                    aria-label={`独奏 ${track.name}`}
                  >
                    S
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="explorer-hint">
            M / S 只改变试听，不修改源码。要永久调整请改代码里的 <code>gainDb</code>。
          </p>
        </section>
      )}
    </aside>
  );
}
