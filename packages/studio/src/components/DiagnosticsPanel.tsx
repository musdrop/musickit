/**
 * 错误与诊断面板（规格 §11.6）。
 *
 * 核心要求：编译失败时，界面**继续显示上一次有效作品**，只在这里提示错误。
 * 整个 Studio 不能因为一个错误文件而崩溃。
 *
 * 两种失败要分开呈现，因为用户该做的事不同：
 *   - 全局失败（整次编译抛错）：所有数据都是旧的，顶部给出原始错误
 *   - 作品级失败（某个作品没加载出来）：其他作品仍然新鲜，只报那一个
 */

import type { StudioDiagnostic } from '../store.ts';

interface Props {
  /** 整次编译的错误；作品级失败时为空。 */
  error: string | null;
  diagnostics: StudioDiagnostic[];
}

export function DiagnosticsPanel({ error, diagnostics }: Props) {
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity === 'warning');

  return (
    <div className="diagnostics">
      <div className="diagnostics-head">
        <span className="diagnostics-icon">⚠</span>
        <strong>{error ? '编译失败' : '部分作品未能加载'}</strong>
        <span className="diagnostics-note">
          界面仍显示上一次有效的版本。修好代码后会自动更新。
        </span>
      </div>

      {error && <pre className="diagnostics-error">{error}</pre>}

      {errors.length > 0 && (
        <ul className="diagnostics-list">
          {errors.slice(0, 8).map((d, index) => (
            <li key={`e${index}`} className="is-error">
              {d.trackId && <code>{d.trackId}</code>} {d.message}
            </li>
          ))}
        </ul>
      )}

      {warnings.length > 0 && (
        <ul className="diagnostics-list diagnostics-warnings">
          {warnings.slice(0, 8).map((d, index) => (
            <li key={`w${index}`} className="is-warning">
              {d.trackId && <code>{d.trackId}</code>} {d.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
