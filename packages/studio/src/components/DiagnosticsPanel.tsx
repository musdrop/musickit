/**
 * 错误与诊断面板（规格 §11.6）。
 *
 * 核心要求：编译失败时，界面**继续显示上一次有效作品**，只在这里提示错误。
 * 整个 Studio 不能因为一个错误文件而崩溃。
 */

import type { StudioDiagnostic } from '../store.ts';

interface Props {
  error: string;
  diagnostics: StudioDiagnostic[];
}

export function DiagnosticsPanel({ error, diagnostics }: Props) {
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity === 'warning');

  return (
    <div className="diagnostics">
      <div className="diagnostics-head">
        <span className="diagnostics-icon">⚠</span>
        <strong>编译失败</strong>
        <span className="diagnostics-note">
          界面仍显示上一次有效的版本。修好代码后会自动更新。
        </span>
      </div>

      <pre className="diagnostics-error">{error}</pre>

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
