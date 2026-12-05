import { Button, Menu, Switch, Tooltip } from "antd";
import {
  AppstoreOutlined,
  CodeOutlined,
  DesktopOutlined,
  HistoryOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";

import { api } from "../api/commands";
import type { Snapshot } from "../api/types";
import { Mascot } from "../components/Mascot";
import type { Action } from "../hooks/useSnapshot";
import { formatTime, moodOf } from "../utils/format";
import type { PageKey } from "./nav";

interface Props {
  snap: Snapshot;
  now: number;
  page: PageKey;
  action: Action;
  onNavigate: (p: PageKey) => void;
}

export function Sidebar({ snap, now, page, action, onNavigate }: Props) {
  const active = snap.accounts.find((a) => a.isActive);
  const count = (n: number) => (n > 0 ? <span className="nav-count">{n}</span> : null);
  const items = [
    { key: "overview", icon: <AppstoreOutlined />, label: "总览" },
    {
      key: "cli",
      icon: <CodeOutlined />,
      label: <span className="nav-label">CLI 凭据{count(snap.accounts.length)}</span>,
    },
    { key: "desktop", icon: <DesktopOutlined />, label: "桌面端" },
    { key: "rules", icon: <ThunderboltOutlined />, label: "自动切换" },
    {
      key: "history",
      icon: <HistoryOutlined />,
      label: <span className="nav-label">切换记录{count(snap.history.length)}</span>,
    },
  ];

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <div className="sidebar__logo">
          <Mascot mood={moodOf(active, snap.settings, now)} size={30} />
        </div>
        <div>
          <div className="sidebar__name">Claude Auto</div>
          <div className="sidebar__sub">多账号凭据管理</div>
        </div>
      </div>

      <Menu
        className="sidebar__nav"
        mode="inline"
        selectedKeys={[page]}
        items={items}
        onClick={(e) => onNavigate(e.key as PageKey)}
      />

      <div className="sidebar__foot">
        <label className="sidebar__row">
          <span>隐私模式</span>
          <Switch
            size="small"
            checked={snap.settings.privacyMode}
            loading={action.busy === "privacy"}
            onChange={(v) =>
              void action.run("privacy", () =>
                api.updateSettings({ ...snap.settings, privacyMode: v }),
              )
            }
          />
        </label>
        <div className="sidebar__row sidebar__row--muted">
          <span>上次刷新 {formatTime(snap.lastPollAt)}</span>
          <Tooltip title="立即刷新">
            <Button
              type="text"
              size="small"
              icon={<ReloadOutlined />}
              onClick={() => void api.refreshNow()}
            />
          </Tooltip>
        </div>
      </div>
    </aside>
  );
}
