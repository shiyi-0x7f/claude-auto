import { useState } from "react";
import { ConfigProvider, Menu, Spin, theme } from "antd";
import zhCN from "antd/locale/zh_CN";
import {
  AppstoreOutlined,
  CodeOutlined,
  DesktopOutlined,
  HistoryOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";

import { api } from "../api/commands";
import type { Snapshot } from "../api/types";
import { type Action, useAction, useNow, useSnapshot } from "../hooks/useSnapshot";
import { COLORS } from "../theme";
import { AppHeader } from "./AppHeader";
import { Banners } from "./Banners";
import { HistoryPanel } from "./HistoryPanel";
import { LoginModal } from "./LoginModal";
import type { PageKey } from "./nav";
import { CliPage } from "./pages/CliPage";
import { DesktopPage } from "./pages/DesktopPage";
import { OverviewPage } from "./pages/OverviewPage";
import { RulesPanel } from "./RulesPanel";
import "./settings.css";

export function SettingsApp() {
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: COLORS.brand,
          colorInfo: COLORS.brand,
          colorSuccess: COLORS.ok,
          colorWarning: COLORS.warn,
          colorError: COLORS.danger,
          colorBgBase: "#070a12",
          colorBgContainer: "#0d1220",
          colorBorder: "#1e2638",
          borderRadius: 8,
          fontFamily: `"Inter", "PingFang SC", "Microsoft YaHei UI", system-ui, sans-serif`,
        },
      }}
    >
      <div className="settings">
        <Content />
      </div>
    </ConfigProvider>
  );
}

function Content() {
  const snap = useSnapshot();
  const now = useNow();
  const action = useAction();
  const [page, setPage] = useState<PageKey>("overview");

  if (!snap) {
    return (
      <div className="settings__loading">
        <Spin />
      </div>
    );
  }

  const navItems = [
    { key: "overview", icon: <AppstoreOutlined />, label: "总览" },
    { key: "cli", icon: <CodeOutlined />, label: "CLI 凭据" },
    { key: "desktop", icon: <DesktopOutlined />, label: "桌面端" },
    { key: "rules", icon: <ThunderboltOutlined />, label: "自动切换" },
    {
      key: "history",
      icon: <HistoryOutlined />,
      label: `切换记录${snap.history.length ? ` (${snap.history.length})` : ""}`,
    },
  ];

  return (
    <>
      <AppHeader snap={snap} now={now} action={action} />
      <LoginModal url={snap.loginUrl} proxy={snap.proxy} privacy={snap.settings.privacyMode} />
      <div className="settings__body">
        <Menu
          className="settings__nav"
          mode="inline"
          selectedKeys={[page]}
          items={navItems}
          onClick={(e) => setPage(e.key as PageKey)}
        />
        <main className="settings__main">
          <Banners snap={snap} action={action} />
          <PageView page={page} snap={snap} now={now} action={action} onNavigate={setPage} />
        </main>
      </div>
    </>
  );
}

function PageView(props: {
  page: PageKey;
  snap: Snapshot;
  now: number;
  action: Action;
  onNavigate: (p: PageKey) => void;
}) {
  const { page, snap, now, action } = props;
  switch (page) {
    case "overview":
      return <OverviewPage snap={snap} now={now} onNavigate={props.onNavigate} />;
    case "cli":
      return <CliPage snap={snap} now={now} action={action} />;
    case "desktop":
      return <DesktopPage snap={snap} action={action} />;
    case "rules":
      return (
        <RulesPanel
          key={JSON.stringify(snap.settings)}
          settings={snap.settings}
          cliConfigDir={snap.cliConfigDir}
          proxy={snap.proxy}
          saving={action.busy === "settings"}
          onSave={(s) => void action.run("settings", () => api.updateSettings(s))}
        />
      );
    case "history":
      return <HistoryPanel history={snap.history} privacy={snap.settings.privacyMode} />;
  }
}
