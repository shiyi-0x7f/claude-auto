import { Button, Card, Empty, Table, Tag, Typography } from "antd";

import type { AccountView, Snapshot, UsageWindow } from "../../api/types";
import { Masked } from "../../components/Masked";
import { LEVEL_COLOR } from "../../theme";
import { effectiveUtil, formatPct, levelOf, planLabel } from "../../utils/format";
import type { PageKey } from "../nav";

interface Props {
  snap: Snapshot;
  now: number;
  onNavigate: (page: PageKey) => void;
}

export function OverviewPage({ snap, now, onNavigate }: Props) {
  const privacy = snap.settings.privacyMode;
  const d = snap.desktop;
  const cliActive = snap.accounts.find((a) => a.isActive);
  const desktopActive = snap.accounts.find((a) => a.id === d.currentId);
  const saved = new Set(d.snapshots.filter((s) => s.usable).map((s) => s.accountId));
  const name = (a: AccountView | undefined, fallback: string) =>
    a ? <Masked text={a.label} masked={privacy} revealable /> : fallback;

  if (snap.accounts.length === 0) {
    return (
      <Empty description="还没有账号" style={{ padding: "48px 0" }}>
        <Button type="primary" onClick={() => onNavigate("cli")}>
          去添加
        </Button>
      </Empty>
    );
  }

  return (
    <div className="page">
      <div className="overview__cards">
        <Card size="small" title="CLI" extra={<a onClick={() => onNavigate("cli")}>管理</a>}>
          <div className="overview__now">
            {name(cliActive, snap.cliLoggedIn ? "未纳管账号" : "未登录")}
          </div>
          <Typography.Text type="secondary">
            {snap.settings.mode === "auto" ? "全自动切换" : "半自动切换"}
          </Typography.Text>
        </Card>
        <Card size="small" title="桌面端" extra={<a onClick={() => onNavigate("desktop")}>管理</a>}>
          <div className="overview__now">
            {d.supported ? name(desktopActive, d.loggedIn ? "未纳管账号" : "未登录") : "未检测到"}
          </div>
          <Typography.Text type="secondary">
            {d.supported
              ? `${d.running ? "运行中" : "未运行"} · ${saved.size} 个快照`
              : "仅支持 Windows"}
          </Typography.Text>
        </Card>
      </div>

      <Card size="small" title="全部账号">
        <Table<AccountView>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={snap.accounts}
          columns={[
            {
              title: "账号",
              render: (_, a) => (
                <>
                  <Masked text={a.label} masked={privacy} revealable />{" "}
                  <Tag variant="filled">{planLabel(a.plan)}</Tag>
                </>
              ),
            },
            {
              title: "5 小时",
              width: 80,
              render: (_, a) => (
                <Pct w={a.usage?.fiveHour} threshold={snap.settings.fiveHourThreshold} now={now} />
              ),
            },
            {
              title: "每周",
              width: 80,
              render: (_, a) => (
                <Pct w={a.usage?.sevenDay} threshold={snap.settings.sevenDayThreshold} now={now} />
              ),
            },
            {
              title: "CLI",
              width: 90,
              render: (_, a) =>
                a.needsRelogin ? (
                  <Tag variant="filled" color="error">
                    需重新登录
                  </Tag>
                ) : a.isActive ? (
                  <Tag variant="filled" color="cyan">
                    当前
                  </Tag>
                ) : null,
            },
            {
              title: "桌面端",
              width: 90,
              render: (_, a) =>
                a.id === d.currentId ? (
                  <Tag variant="filled" color="cyan">
                    当前
                  </Tag>
                ) : saved.has(a.id) ? (
                  <Tag variant="filled">已保存</Tag>
                ) : (
                  <Typography.Text type="secondary">—</Typography.Text>
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

function Pct({
  w,
  threshold,
  now,
}: {
  w: UsageWindow | null | undefined;
  threshold: number;
  now: number;
}) {
  const util = effectiveUtil(w, now);
  return (
    <span
      className="mono"
      style={{ color: LEVEL_COLOR[levelOf(util, threshold)], fontWeight: 700 }}
    >
      {formatPct(util)}
    </span>
  );
}
