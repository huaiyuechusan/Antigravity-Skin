import type { BatchFailure, BatchProgress } from './batch-actions';

export function BatchSelection({
  pageIds, selected, count, unit, disabled, onSelectPage, onClear,
}: {
  pageIds: readonly string[];
  selected: { has(id: string): boolean };
  count: number;
  unit: string;
  disabled: boolean;
  onSelectPage: (checked: boolean) => void;
  onClear: () => void;
}) {
  const allChecked = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const partiallyChecked = !allChecked && pageIds.some((id) => selected.has(id));

  return (
    <div className="admin-selection">
      <label>
        <input className="admin-checkbox" type="checkbox" checked={allChecked} disabled={disabled || !pageIds.length}
          ref={(input) => { if (input) input.indeterminate = partiallyChecked; }}
          onChange={(event) => onSelectPage(event.target.checked)} />
        全选本页
      </label>
      <span className="muted small" aria-live="polite">已选 {count} {unit}</span>
      {count > 0 && <button className="text-button" type="button" disabled={disabled} onClick={onClear}>清空选择</button>}
    </div>
  );
}

export function BatchFeedback({ progress, message, failures }: {
  progress: BatchProgress | null;
  message: string;
  failures: readonly BatchFailure[];
}) {
  return (
    <>
      {progress && <p className="muted small admin-feedback" role="status">已处理 {progress.completed} / {progress.total} 项…</p>}
      {!progress && message && <p className="notice admin-feedback" role="status">{message}</p>}
      {failures.length > 0 && (
        <div className="error admin-feedback" role="alert">
          <p>{failures.length} 项处理失败</p>
          <ul>{failures.map((item) => <li key={item.id}>{item.name} · {item.error}</li>)}</ul>
        </div>
      )}
    </>
  );
}
