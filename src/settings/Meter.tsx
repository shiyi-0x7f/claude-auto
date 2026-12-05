import type { UsageWindow } from "../api/types";
import { effectiveUtil, formatCountdown, formatPct, levelOf } from "../utils/format";

interface Props {
  window: UsageWindow | null | undefined;
  threshold: number;
  now: number;
  /** 完整模式显示标签与重置倒计时；紧凑模式（表格内）只有百分比与细条 */
  label?: string;
}

/** 额度用量条：颜色按紧张程度取 CSS 变量（--ok / --warn / --danger）。 */
export function Meter({ window: w, threshold, now, label }: Props) {
  const util = effectiveUtil(w, now);
  const level = levelOf(util, threshold);
  const bar = (
    <div className="meter__track">
      <span style={{ width: `${Math.min(util ?? 0, 100)}%` }} />
    </div>
  );
  if (label === undefined) {
    return (
      <div className="meter meter--compact" data-level={level}>
        <span className="meter__pct">{formatPct(util)}</span>
        {bar}
      </div>
    );
  }
  return (
    <div className="meter" data-level={level}>
      <div className="meter__top">
        <span className="meter__label">{label}</span>
        <span className="meter__pct">{formatPct(util)}</span>
      </div>
      {bar}
      <div className="meter__hint">{formatCountdown(w?.resetsAt, now)}后重置</div>
    </div>
  );
}
