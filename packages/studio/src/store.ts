/**
 * Studio 状态管理。
 *
 * 关键约束（规格 §12）：界面上显示的事件、波形、音频必须属于**同一个 revision**。
 * 所以状态里只有一个 `activeRevision`，所有数据都从它来，不做局部更新。
 */

import { create } from 'zustand';

export interface StudioSection {
  id: string;
  name: string;
  startBar: number;
  bars: number;
  color?: string;
}

export interface StudioTrack {
  id: string;
  name: string;
  type: string;
  color?: string;
  gainDb?: number;
  pan?: number;
  eventCount: number;
}

export interface StudioEvent {
  trackId: string;
  startCycle: number;
  durationCycles: number;
  type: string;
  pitch?: number;
  gain?: number;
  sampleId?: string;
}

export interface StudioComposition {
  /** 完整标识 `<work-id>/<composition-id>`。 */
  id: string;
  /** 所属作品目录名。 */
  workId: string;
  title: string;
  bpm: number;
  bars: number;
  durationSeconds: number;
  revision: string;
  sections: StudioSection[];
  tracks: StudioTrack[];
  events: StudioEvent[];
}

export interface StudioDiagnostic {
  severity: string;
  message: string;
  trackId?: string;
}

interface StudioState {
  /** 全部作品（最后一次有效编译）。 */
  compositions: StudioComposition[];
  /** 当前选中的作品 id。 */
  activeId: string | null;
  /** 当前显示的 revision，音频与事件必须与它一致。 */
  activeRevision: number;
  /** 编译错误；有值时界面仍在显示上一次有效数据。 */
  error: string | null;
  /** 编译警告。 */
  diagnostics: StudioDiagnostic[];
  /** 正在重新编译。 */
  reloading: boolean;

  /** 试听状态：只影响监听，不改源码（规格 §11.5）。 */
  muted: Set<string>;
  soloed: Set<string>;

  selectComposition: (id: string) => void;
  applyPayload: (payload: { revision: number; data: StudioComposition[] | null; error: string | null }) => void;
  toggleMute: (trackId: string) => void;
  toggleSolo: (trackId: string) => void;
  clearError: () => void;
}

export const useStudioStore = create<StudioState>((set) => ({
  compositions: [],
  activeId: null,
  activeRevision: 0,
  error: null,
  diagnostics: [],
  reloading: false,
  muted: new Set(),
  soloed: new Set(),

  selectComposition: (id) => set({ activeId: id }),

  applyPayload: ({ revision, data, error }) =>
    set((state) => {
      // 数据为 null 表示首次编译就没成功；此时保留现有内容（如果有）
      const compositions = data ?? state.compositions;
      const stillExists = compositions.some((c) => c.id === state.activeId);

      return {
        compositions,
        activeRevision: revision,
        error,
        // 作品被删掉时切到第一个，避免界面空转
        activeId: stillExists ? state.activeId : (compositions[0]?.id ?? null),
        muted: new Set(),
        soloed: new Set(),
      };
    }),

  toggleMute: (trackId) =>
    set((state) => {
      const next = new Set(state.muted);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return { muted: next };
    }),

  toggleSolo: (trackId) =>
    set((state) => {
      const next = new Set(state.soloed);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return { soloed: next };
    }),

  clearError: () => set({ error: null }),
}));

/** 当前作品。 */
export function useActiveComposition(): StudioComposition | undefined {
  const { compositions, activeId } = useStudioStore();
  return compositions.find((c) => c.id === activeId);
}

/**
 * 某条轨道当前是否可听。
 *
 * solo 优先于 mute：有任何 solo 时，只有 solo 的轨可听。
 * 这和常见 DAW 行为一致。
 */
export function isTrackAudible(
  trackId: string,
  muted: Set<string>,
  soloed: Set<string>,
): boolean {
  if (soloed.size > 0) return soloed.has(trackId);
  return !muted.has(trackId);
}
