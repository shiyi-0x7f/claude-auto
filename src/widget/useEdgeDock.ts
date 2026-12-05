import { useCallback, useEffect, useRef, useState } from "react";
import {
  availableMonitors,
  currentMonitor,
  getCurrentWindow,
  PhysicalPosition,
  type Monitor,
} from "@tauri-apps/api/window";

export type Edge = "left" | "right" | "top";

/** 离屏幕边缘多近（逻辑像素）松手即贴边 */
const SNAP = 24;
/** 收起后露在屏幕内的宽度（逻辑像素），与 widget.css 中把手尺寸一致 */
const STRIP = 16;
/** 拖动停止多久后判定贴边 */
const SETTLE_MS = 250;
/** 鼠标离开多久后收起 */
const HIDE_MS = 600;
/** 滑入滑出的帧数 */
const SLIDE_STEPS = 6;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Dock {
  edge: Edge;
  /** 所在显示器的工作区（物理像素，不含任务栏） */
  area: Rect;
  w: number;
  h: number;
  strip: number;
  /** 贴边方向之外的另一坐标（左右贴边时为 y，贴顶时为 x） */
  along: number;
}

const rectOf = (m: Monitor): Rect => ({
  x: m.position.x,
  y: m.position.y,
  w: m.size.width,
  h: m.size.height,
});

const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** 贴边时窗口左上角坐标：展开时整窗贴齐边缘，收起时只露出 strip */
function target(d: Dock, open: boolean): { x: number; y: number } {
  const { area: a, w, h, strip } = d;
  switch (d.edge) {
    case "left":
      return { x: open ? a.x : a.x - w + strip, y: d.along };
    case "right":
      return { x: open ? a.x + a.w - w : a.x + a.w - strip, y: d.along };
    case "top":
      return { x: d.along, y: open ? a.y : a.y - h + strip };
  }
}

/**
 * 挂件贴边收起：拖到屏幕边缘松手即贴边，鼠标离开后滑出屏幕只留一条把手，悬停把手滑回。
 * 边缘外侧还有别的显示器时不贴边（否则「藏起来」会跑到另一块屏幕上）。
 * `hold` 为 true 时（如有错误待看）保持展开。
 */
export function useEdgeDock(hold: boolean) {
  const [dock, setDock] = useState<Dock | null>(null);
  const [open, setOpen] = useState(true);
  const dockRef = useRef<Dock | null>(null);
  const openRef = useRef(true);
  const hovering = useRef(false);
  /** 自己移动窗口期间忽略 onMoved，避免误判为用户拖动 */
  const selfMoving = useRef(0);
  const hideTimer = useRef<number | undefined>(undefined);

  const slide = useCallback(async (d: Dock, to: boolean) => {
    const win = getCurrentWindow();
    const from = target(d, !to);
    const end = target(d, to);
    selfMoving.current += 1;
    try {
      for (let i = 1; i <= SLIDE_STEPS; i++) {
        const t = 1 - (1 - i / SLIDE_STEPS) ** 3; // easeOutCubic
        await win.setPosition(
          new PhysicalPosition(
            Math.round(from.x + (end.x - from.x) * t),
            Math.round(from.y + (end.y - from.y) * t),
          ),
        );
      }
    } finally {
      // onMoved 事件异步到达，稍后再解除忽略
      window.setTimeout(() => (selfMoving.current -= 1), 150);
    }
  }, []);

  const setOpenBoth = useCallback((v: boolean) => {
    openRef.current = v;
    setOpen(v);
  }, []);

  const collapse = useCallback(() => {
    const d = dockRef.current;
    if (!d || !openRef.current || hovering.current) return;
    setOpenBoth(false);
    void slide(d, false).catch((e: unknown) => console.error("widget collapse failed", e));
  }, [setOpenBoth, slide]);

  const expand = useCallback(() => {
    const d = dockRef.current;
    if (!d || openRef.current) return;
    setOpenBoth(true);
    void slide(d, true).catch((e: unknown) => console.error("widget expand failed", e));
  }, [setOpenBoth, slide]);

  /** 拖动停下后判断是否贴边 */
  const evaluate = useCallback(async () => {
    const win = getCurrentWindow();
    const [pos, size, mon, all] = await Promise.all([
      win.outerPosition(),
      win.outerSize(),
      currentMonitor(),
      availableMonitors(),
    ]);
    if (!mon) return;
    const area: Rect = {
      x: mon.workArea.position.x,
      y: mon.workArea.position.y,
      w: mon.workArea.size.width,
      h: mon.workArea.size.height,
    };
    const snap = SNAP * mon.scaleFactor;
    const others = all.filter((m) => m.name !== mon.name).map(rectOf);
    const make = (edge: Edge): Dock => ({
      edge,
      area,
      w: size.width,
      h: size.height,
      strip: Math.round(STRIP * mon.scaleFactor),
      along:
        edge === "top"
          ? clamp(pos.x, area.x, area.x + area.w - size.width)
          : clamp(pos.y, area.y, area.y + area.h - size.height),
    });
    // 收起后的窗口区域若落在别的显示器上，该边不能贴
    const free = (d: Dock) => {
      const p = target(d, false);
      return !others.some((r) => intersects(r, { x: p.x, y: p.y, w: d.w, h: d.h }));
    };
    const candidates: [Edge, boolean][] = [
      ["left", pos.x <= area.x + snap],
      ["right", pos.x + size.width >= area.x + area.w - snap],
      ["top", pos.y <= area.y + snap],
    ];
    const next =
      candidates.map(([e, near]) => (near ? make(e) : null)).find((d) => d && free(d)) ?? null;

    dockRef.current = next;
    setDock(next);
    setOpenBoth(true);
    if (next) {
      // 吸附到边缘（展开位），离开后再收起
      const p = target(next, true);
      selfMoving.current += 1;
      await win.setPosition(new PhysicalPosition(p.x, p.y));
      window.setTimeout(() => (selfMoving.current -= 1), 150);
      if (!hovering.current) {
        window.clearTimeout(hideTimer.current);
        hideTimer.current = window.setTimeout(collapse, HIDE_MS);
      }
    }
  }, [collapse, setOpenBoth]);

  useEffect(() => {
    let settle: number | undefined;
    const unlisten = getCurrentWindow().onMoved(() => {
      if (selfMoving.current > 0) return;
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        evaluate().catch((e: unknown) => console.error("widget dock evaluate failed", e));
      }, SETTLE_MS);
    });
    return () => {
      window.clearTimeout(settle);
      window.clearTimeout(hideTimer.current);
      void unlisten.then((f) => f());
    };
  }, [evaluate]);

  // 需要保持展开（如出错）时立即滑出；解除后按正常节奏收起
  useEffect(() => {
    if (hold) {
      window.clearTimeout(hideTimer.current);
      expand();
    } else if (!hovering.current && dockRef.current && openRef.current) {
      hideTimer.current = window.setTimeout(collapse, HIDE_MS);
    }
  }, [hold, expand, collapse]);

  const onMouseEnter = useCallback(() => {
    hovering.current = true;
    window.clearTimeout(hideTimer.current);
    expand();
  }, [expand]);

  const onMouseLeave = useCallback(() => {
    hovering.current = false;
    if (hold) return;
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(collapse, HIDE_MS);
  }, [collapse, hold]);

  return {
    edge: dock?.edge ?? null,
    collapsed: dock !== null && !open,
    onMouseEnter,
    onMouseLeave,
  };
}
