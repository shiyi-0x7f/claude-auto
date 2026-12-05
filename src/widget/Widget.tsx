import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { CloseOutlined, ReloadOutlined, SettingOutlined } from "@ant-design/icons";

import { api } from "../api/commands";
import type { AccountView, Settings, UsageWindow } from "../api/types";
import { Mascot } from "../components/Mascot";
import { useAction, useNow, useSnapshot } from "../hooks/useSnapshot";
import { LEVEL_COLOR, MOOD_GLOW, MOOD_TEXT } from "../theme";
import {
  effectiveUtil,
  formatCountdownCompact,
  levelOf,
  moodOf,
  daysLeft,
  planLabel,
  RELOGIN_WARN_DAYS,
  shortLabel,
} from "../utils/format";
import { quipsFor } from "./quips";
import { useEdgeDock } from "./useEdgeDock";
import "./widget.css";

const TYPE_MS = 70;
const LINE_HOLD_MS = 6000;

/** 按住非交互区域拖动窗口（按钮与宠物本身可点击，不触发拖动） */
function onDragStart(e: React.MouseEvent) {
  if (e.button !== 0 || (e.target as HTMLElement).closest("button, .pet")) return;
  void getCurrentWindow().startDragging();
}

/** 打字机轮播：用单一节拍计数推导当前句子与已打出的字数（纯推导，文案变化无需重置状态）。 */
function useTypewriter(lines: string[]): string {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((v) => v + 1), TYPE_MS);
    return () => window.clearInterval(t);
  }, []);
  if (lines.length === 0) return "";
  const perLine = Math.round(LINE_HOLD_MS / TYPE_MS);
  const line = lines[Math.floor(tick / perLine) % lines.length];
  return [...line].slice(0, tick % perLine).join("");
}

/** 胶囊挂件：左侧宠物 + 账号名，右侧 5h / 7d 两条剩余额度，气泡浮在上方。 */
export function Widget() {
  const snap = useSnapshot();
  const now = useNow(15_000);
  const { busy, error, clearError, run } = useAction();
  const [pinned, setPinned] = useState(false);

  const active = snap?.accounts.find((a) => a.isActive);
  const settings = snap?.settings;
  const mood = settings ? moodOf(active, settings, now) : "confused";
  const fhUtil = effectiveUtil(active?.usage?.fiveHour, now);
  const sdUtil = effectiveUtil(active?.usage?.sevenDay, now);
  const lines = quipsFor({
    mood,
    fiveHourLeft: fhUtil === null ? null : 100 - fhUtil,
    weekLeft: sdUtil === null ? null : 100 - sdUtil,
    fiveHourReset: formatCountdownCompact(active?.usage?.fiveHour?.resetsAt, now),
    pending: snap?.pending ?? null,
    privacy: settings?.privacyMode ?? true,
    loginExpiringDays: minLoginDays(snap?.accounts ?? [], now),
  });
  const typed = useTypewriter(error ? [`ERR ${error.code}`, error.message] : lines);
  const dock = useEdgeDock(error !== null);

  if (!snap || !settings) return <div className="stage" />;
  const privacy = settings.privacyMode;
  const pending = snap.pending;
  const name = (label: string) => (privacy ? shortLabel(label) : label);
  // 气泡默认隐藏：悬停时显示（CSS），点击宠物固定；出错时自动显示
  const bubbleOn = pinned || error !== null;
  const accountName = active ? name(active.label) : snap.cliLoggedIn ? "未纳管" : "未登录";
  const fiveLevel = levelOf(fhUtil, settings.fiveHourThreshold);
  const classes = [
    "stage",
    `stage--${mood}`,
    bubbleOn && "stage--bubble",
    pending?.toId && "stage--pending",
    dock.edge && `stage--dock-${dock.edge}`,
    dock.collapsed && "stage--collapsed",
  ];

  return (
    <div
      className={classes.filter(Boolean).join(" ")}
      style={{ ["--mood" as string]: MOOD_GLOW[mood][0] }}
      onMouseDown={onDragStart}
      onMouseEnter={dock.onMouseEnter}
      onMouseLeave={dock.onMouseLeave}
      onDoubleClick={() => void api.openMain()}
    >
      {/* 贴边收起时露出的把手：心情色点 + 5h 剩余 */}
      <div
        className="handle"
        style={{
          ["--c" as string]: LEVEL_COLOR[fiveLevel],
          ["--v" as string]: `${fhUtil === null ? 0 : Math.max(100 - fhUtil, 0)}%`,
        }}
      >
        <i className="handle__dot" />
        <span className="handle__track">
          <i />
        </span>
      </div>

      <div
        className={`bubble${error ? " bubble--error" : ""}`}
        onClick={error ? clearError : undefined}
        title={error ? "点击关闭错误" : MOOD_TEXT[mood]}
      >
        {typed}
        <i className="bubble__caret" />
      </div>

      <div className="pill">
        <div className="who">
          <div
            className="pet"
            title={pinned ? "点击收起对话" : "点击固定对话"}
            onClick={() => setPinned((v) => !v)}
          >
            <Mascot mood={mood} size={58} />
          </div>
          <span className="who__name" title={privacy ? undefined : (active?.email ?? undefined)}>
            {accountName}
          </span>
        </div>

        <div className="info">
          <div className="info__head">
            {active && <span className="plan">{planLabel(active.plan).toUpperCase()}</span>}
            {/* 耗尽时额度条已说明一切，不再重复文字 */}
            {mood !== "sleepy" && <span className="status">{MOOD_TEXT[mood]}</span>}
            <span className="spacer" />
            {pending?.toId ? (
              <button
                className="swap"
                disabled={busy !== null}
                title={`切换到 ${name(pending.toLabel ?? "")}`}
                onClick={() => void run("apply", api.applyPending)}
              >
                {busy === "apply" ? "切换中…" : <>⇄ {name(pending.toLabel ?? "")}</>}
              </button>
            ) : (
              <Party accounts={snap.accounts} settings={settings} now={now} />
            )}
          </div>
          <Meter
            label="5h"
            window={active?.usage?.fiveHour}
            threshold={settings.fiveHourThreshold}
            now={now}
          />
          <Meter
            label="7d"
            window={active?.usage?.sevenDay}
            threshold={settings.sevenDayThreshold}
            now={now}
          />
        </div>
      </div>

      <div className="tools">
        <button title="立即刷新" onClick={() => void api.refreshNow()}>
          <ReloadOutlined />
        </button>
        <button title="打开设置" onClick={() => void api.openMain()}>
          <SettingOutlined />
        </button>
        <button title="隐藏挂件（托盘可恢复）" onClick={() => void getCurrentWindow().hide()}>
          <CloseOutlined />
        </button>
      </div>
    </div>
  );
}

/** 一条额度：显示「剩余」，用得越多越短 */
function Meter(props: {
  label: string;
  window: UsageWindow | null | undefined;
  threshold: number;
  now: number;
}) {
  const util = effectiveUtil(props.window, props.now);
  const left = util === null ? null : Math.max(100 - util, 0);
  const level = levelOf(util, props.threshold);
  return (
    <div className={`meter meter--${level}`} style={{ ["--c" as string]: LEVEL_COLOR[level] }}>
      <span className="meter__label">{props.label}</span>
      <span className="meter__track">
        <i style={{ width: `${left ?? 0}%` }} />
      </span>
      <b className="meter__pct">{left === null ? "--" : `${Math.round(left)}%`}</b>
      <span className="meter__reset">
        {formatCountdownCompact(props.window?.resetsAt, props.now)}
      </span>
    </div>
  );
}

/** 账号登录剩余天数：需重新登录视为已过期 */
function loginDays(a: AccountView, now: number): number | null {
  if (a.needsRelogin) return -1;
  return a.refreshExpiresAt === null ? null : daysLeft(a.refreshExpiresAt, now);
}

/** 登录即将过期（< RELOGIN_WARN_DAYS 天）的账号中最少的剩余天数 */
function minLoginDays(accounts: AccountView[], now: number): number | null {
  const days = accounts
    .map((a) => loginDays(a, now))
    .filter((d): d is number => d !== null && d < RELOGIN_WARN_DAYS);
  return days.length ? Math.min(...days) : null;
}

/** 账号小圆点：颜色表示额度状态，在场账号带外圈，登录将过期的带警示角标 */
function Party(props: { accounts: AccountView[]; settings: Settings; now: number }) {
  return (
    <span className="party">
      {props.accounts.map((a) => {
        const mood = moodOf(a, props.settings, props.now);
        const color = a.error !== null ? LEVEL_COLOR.unknown : MOOD_GLOW[mood][0];
        const d = loginDays(a, props.now);
        const alert = d !== null && d < RELOGIN_WARN_DAYS;
        return (
          <i
            key={a.id}
            className={`party__dot${a.isActive ? " party__dot--active" : ""}${alert ? " party__dot--alert" : ""}`}
            style={{ ["--c" as string]: color }}
            title={props.settings.privacyMode ? MOOD_TEXT[mood] : `${a.label} · ${MOOD_TEXT[mood]}`}
          />
        );
      })}
    </span>
  );
}
