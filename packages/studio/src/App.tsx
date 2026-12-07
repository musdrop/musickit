/**
 * Studio 主界面。
 *
 * 四个区域对应规格 §11：
 *   顶部 Transport      播放控制
 *   左侧 Project Explorer  作品与轨道列表
 *   中央 Arrangement Timeline  多轨时间轴
 *   底部 Inspector      钢琴卷帘 / 波形 / 事件详情
 *
 * 界面语言：中文（后续通过 locales 支持多语言）。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useStudioStore, useActiveComposition, isTrackAudible } from './store.ts';
import { Transport } from './transport.ts';
import { TransportBar } from './components/TransportBar.tsx';
import { ProjectExplorer } from './components/ProjectExplorer.tsx';
import { Timeline } from './components/Timeline.tsx';
import { Inspector } from './components/Inspector.tsx';
import { DiagnosticsPanel } from './components/DiagnosticsPanel.tsx';

export function App() {
  const {
    compositions,
    activeId,
    error,
    diagnostics,
    activeRevision,
    applyPayload,
    selectComposition,
  } = useStudioStore();

  const composition = useActiveComposition();
  const transportRef = useRef(new Transport());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);

  // ---------------------------------------------------------------- 初次加载
  useEffect(() => {
    void fetchProject();
    const source = new EventSource('/api/events');

    source.addEventListener('update', (event) => {
      const data = JSON.parse((event as MessageEvent).data) as { revision: number };
      void fetchProject(data.revision);
    });

    source.addEventListener('error', (event) => {
      // SSE 的 error 事件也可能是连接中断，只在有 data 时处理
      const raw = (event as MessageEvent).data;
      if (!raw) return;
      const data = JSON.parse(raw) as { revision: number; message: string };
      useStudioStore.setState({ error: data.message, reloading: false });
    });

    return () => source.close();
  }, []);

  async function fetchProject(revision?: number): Promise<void> {
    useStudioStore.setState({ reloading: true });
    try {
      const response = await fetch('/api/project');
      const body = (await response.json()) as {
        revision: number;
        data: any[] | null;
        diagnostics: Array<{ severity: string; message: string; trackId?: string }>;
        error: string | null;
      };
      applyPayload({
        revision: revision ?? body.revision,
        data: body.data,
        error: body.error,
      });
      useStudioStore.setState({ diagnostics: body.diagnostics ?? [] });
    } catch (fetchError) {
      useStudioStore.setState({ error: `无法连接 Studio 服务：${(fetchError as Error).message}` });
    } finally {
      useStudioStore.setState({ reloading: false });
    }
  }

  // ---------------------------------------------------------- 作品切换 → 拉音频
  //
  // M/S 也走这里：试听必须真的改变声音，而不是只把按钮点亮。做法是把当前
  // 「哪些轨可听」作为参数交给渲染器，用同一份 Render Plan 重渲染一个子集。
  // 不在浏览器里另做一套音频引擎——那会让试听和导出不一致。
  const { muted, soloed } = useStudioStore();
  const audibleKey = useMemo(() => {
    if (!composition) return '';
    const audible = composition.tracks
      .filter((track) => isTrackAudible(track.id, muted, soloed))
      .map((track) => track.id);
    // 全部可听时用空串，命中整首混音的缓存
    return audible.length === composition.tracks.length ? '' : audible.join(',');
  }, [composition, muted, soloed]);

  useEffect(() => {
    if (!composition) return;
    let cancelled = false;
    setRendering(true);

    void (async () => {
      try {
        const query = audibleKey ? `?tracks=${encodeURIComponent(audibleKey)}` : '';
        const response = await fetch(
          `/api/render/${encodeURIComponent(composition.id)}${query}`,
        );
        if (!response.ok) throw new Error(`渲染失败（HTTP ${response.status}）`);
        const blob = await response.blob();
        if (cancelled) return;

        const url = URL.createObjectURL(blob);
        setAudioUrl((previous) => {
          if (previous) URL.revokeObjectURL(previous);
          return url;
        });
      } catch (renderError) {
        if (!cancelled) {
          useStudioStore.setState({ error: (renderError as Error).message });
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [composition?.id, composition?.revision, audibleKey]);

  // 音频元素就绪后绑定 Transport
  useEffect(() => {
    if (audioRef.current && audioUrl) {
      transportRef.current.attach(audioRef.current);
    }
  }, [audioUrl]);

  useEffect(() => {
    const transport = transportRef.current;
    return () => transport.dispose();
  }, []);

  // 换作品时重置选中轨道
  useEffect(() => {
    setSelectedTrackId(composition?.tracks[0]?.id ?? null);
  }, [composition?.id]);

  const selectedTrack = useMemo(
    () => composition?.tracks.find((t) => t.id === selectedTrackId),
    [composition, selectedTrackId],
  );

  return (
    <div className="app">
      <TransportBar
        transport={transportRef.current}
        composition={composition}
        rendering={rendering}
        reloading={useStudioStore.getState().reloading}
        revision={activeRevision}
      />

      <div className="app-body">
        <ProjectExplorer
          compositions={compositions}
          activeId={activeId ?? null}
          onSelect={selectComposition}
        />

        <main className="app-main">
          {/* 只要有错误或诊断就显示：作品级加载失败时 error 为空，
              只在 diagnostics 里，按 error 判断会让它完全不显示。 */}
          {(error || diagnostics.some((d) => d.severity === 'error')) && (
            <DiagnosticsPanel error={error} diagnostics={diagnostics} />
          )}
          {!composition ? (
            <div className="empty-state">
              <h2>还没有可显示的作品</h2>
              <p>
                在 <code>works/</code> 下新建一个目录并放 <code>index.ts</code>，Studio 会自动加载。
              </p>
            </div>
          ) : (
            <Timeline
              composition={composition}
              selectedTrackId={selectedTrackId}
              onSelectTrack={setSelectedTrackId}
              transport={transportRef.current}
            />
          )}
        </main>
      </div>

      {composition && (
        <Inspector
          composition={composition}
          selectedTrack={selectedTrack ?? null}
          transport={transportRef.current}
        />
      )}

      {/* 隐藏的音频元素：唯一的音频来源 */}
      <audio ref={audioRef} src={audioUrl ?? undefined} preload="auto" />
    </div>
  );
}
