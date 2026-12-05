import type { ReactNode } from "react";
import { Button, Card, Empty, Table, Tag, Typography } from "antd";
import { RightOutlined } from "@ant-design/icons";

import type { AccountView, Snapshot } from "../../api/types";
import { Masked } from "../../components/Masked";
import { planLabel } from "../../utils/format";
import { Meter } from "../Meter";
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
  const relogin = snap.accounts.filter((a) => a.needsRelogin).length;
  const name = (a: AccountView | undefined, fallback: string) =>
    a ? <Masked text={a.label} masked={privacy} revealable /> : fallback;

  if (snap.accounts.length === 0) {
    return (
      <Card>
        <Empty description="还没有账号，先添加一个吧" style={{ padding: "32px 0" }}>
          <Button type="primary" onClick={() => onNavigate("accounts")}>
            去添加
          </Button>
        </Empty>
      </Card>
    );
  }

  return (
    <div className="page">
      <div className="stats">
        <Stat
          label="CLI 当前账号"
          value={name(cliActive, snap.cliLoggedIn ? "未纳管账号" : "未登录")}
          sub={snap.settings.mode === "auto" ? "全自动切换" : "半自动切换"}
          onClick={() => onNavigate("accounts")}
        />
        <Stat
          label="桌面端当前账号"
          value={
            d.supported ? name(desktopActive, d.loggedIn ? "未纳管账号" : "未登录") : "未检测到"
          }
          sub={
            d.supported
              ? `${d.running ? "运行中" : "未运行"} · ${saved.size} 个快照`
              : "仅支持 Windows"
          }
          onClick={() => onNavigate("accounts")}
        />
        <Stat
          label="账号"
          value={<span className="stat__num">{snap.accounts.length}</span>}
          sub={relogin > 0 ? `${relogin} 个需重新登录` : "全部凭据正常"}
          tone={relogin > 0 ? "danger" : undefined}
          onClick={() => onNavigate("accounts")}
        />
      </div>

      <Card title="全部账号" styles={{ body: { paddingTop: 4 } }}>
        <Table<AccountView>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={snap.accounts}
          columns={[
            {
              title: "账号",
              render: (_, a) => (
                <span className="cell-account">
                  <Masked text={a.label} masked={privacy} revealable />
                  <Tag variant="filled">{planLabel(a.plan)}</Tag>
                </span>
              ),
            },
            {
              title: "5 小时",
              width: 130,
              render: (_, a) => (
                <Meter
                  window={a.usage?.fiveHour}
                  threshold={snap.settings.fiveHourThreshold}
                  now={now}
                />
              ),
            },
            {
              title: "每周",
              width: 130,
              render: (_, a) => (
                <Meter
                  window={a.usage?.sevenDay}
                  threshold={snap.settings.sevenDayThreshold}
                  now={now}
                />
              ),
            },
            {
              title: "CLI",
              width: 100,
              render: (_, a) =>
                a.needsRelogin ? (
                  <Tag variant="filled" color="error">
                    需重新登录
                  </Tag>
                ) : a.isActive ? (
                  <span className="badge-live">当前</span>
                ) : (
                  <Typography.Text type="secondary">—</Typography.Text>
                ),
            },
            {
              title: "桌面端",
              width: 100,
              render: (_, a) =>
                a.id === d.currentId ? (
                  <span className="badge-live">当前</span>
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

function Stat(props: {
  label: string;
  value: ReactNode;
  sub: string;
  tone?: "danger";
  onClick: () => void;
}) {
  return (
    <button type="button" className="stat" onClick={props.onClick}>
      <span className="stat__label">
        {props.label}
        <RightOutlined className="stat__go" />
      </span>
      <span className="stat__value">{props.value}</span>
      <span className={`stat__sub${props.tone ? ` stat__sub--${props.tone}` : ""}`}>
        {props.sub}
      </span>
    </button>
  );
}
