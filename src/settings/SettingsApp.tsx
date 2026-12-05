import { type CSSProperties, useState } from "react";
import { ConfigProvider, Spin } from "antd";
import zhCN from "antd/locale/zh_CN";

import { api } from "../api/commands";
import type { Snapshot } from "../api/types";
import { useColorScheme } from "../hooks/useColorScheme";
import { type Action, useAction, useNow, useSnapshot } from "../hooks/useSnapshot";
import { Banners } from "./Banners";
import { HistoryPanel } from "./HistoryPanel";
import { LoginModal } from "./LoginModal";
import type { PageKey } from "./nav";
import { PageHead } from "./PageHead";
import { CliPage } from "./pages/CliPage";
import { DesktopPage } from "./pages/DesktopPage";
import { OverviewPage } from "./pages/OverviewPage";
import { RulesPanel } from "./RulesPanel";
import { Sidebar } from "./Sidebar";
import { antdTheme, cssVars, PALETTES } from "./tokens";
import "./settings.css";

export function SettingsApp() {
  const scheme = useColorScheme();
  return (
    <ConfigProvider locale={zhCN} theme={antdTheme(scheme)}>
      <div className="app" data-scheme={scheme} style={cssVars(PALETTES[scheme]) as CSSProperties}>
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
      <div className="app__loading">
        <Spin />
      </div>
    );
  }

  return (
    <>
      <Sidebar snap={snap} now={now} page={page} action={action} onNavigate={setPage} />
      <main className="main">
        <div className="main__inner">
          <PageHead page={page} action={action} />
          <Banners snap={snap} action={action} />
          <PageView page={page} snap={snap} now={now} action={action} onNavigate={setPage} />
        </div>
      </main>
      <LoginModal url={snap.loginUrl} proxy={snap.proxy} privacy={snap.settings.privacyMode} />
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
