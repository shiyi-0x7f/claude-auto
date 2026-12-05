import { Button, Card, Empty, Popconfirm, Space, Tooltip, Typography } from "antd";
import {
  DesktopOutlined,
  ImportOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  SaveOutlined,
} from "@ant-design/icons";

import { api, toApiError } from "../../api/commands";
import type { Snapshot } from "../../api/types";
import { Masked } from "../../components/Masked";
import type { Action } from "../../hooks/useSnapshot";
import { AccountCard } from "../AccountCard";
import { RESTART_WARNING } from "../CredentialRows";

/** 先切 CLI，再切桌面端；桌面端失败时明确告知 CLI 已切换 */
async function switchBoth(id: string) {
  await api.switchAccount(id);
  try {
    await api.desktopSwitch(id);
  } catch (e) {
    const err = toApiError(e);
    throw Object.assign(new Error(`CLI 已切换，但桌面端切换失败：${err.message}`), {
      code: err.code,
    });
  }
}

interface Props {
  snap: Snapshot;
  now: number;
  action: Action;
}

/** 统一账号管理：每个账号同时管理 CLI 凭据与桌面端登录快照。 */
export function AccountsPage({ snap, now, action }: Props) {
  const d = snap.desktop;
  if (snap.accounts.length === 0) {
    return (
      <Card>
        <Empty description="还没有账号" style={{ padding: "32px 0" }}>
          <Space>
            {snap.cliLoggedIn && (
              <Button
                icon={<ImportOutlined />}
                onClick={() => void action.run("import", api.importCurrent)}
              >
                导入 CLI 当前账号
              </Button>
            )}
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => void action.run("login", api.startLogin)}
            >
              登录新账号
            </Button>
          </Space>
        </Empty>
      </Card>
    );
  }

  const byAccount = new Map(d.snapshots.map((s) => [s.accountId, s]));
  return (
    <div className="page">
      {d.supported && <DesktopStrip snap={snap} action={action} />}
      <div className="settings__grid">
        {snap.accounts.map((a) => {
          const snapshot = byAccount.get(a.id);
          const isCurrent = d.currentId === a.id;
          const desktopSwitchable = d.supported && !!snapshot?.usable && !isCurrent;
          return (
            <AccountCard
              key={a.id}
              account={a}
              settings={snap.settings}
              now={now}
              busy={action.busy}
              desktop={{ supported: d.supported, snapshot, isCurrent }}
              onSwitchCli={() => void action.run(`switch:${a.id}`, () => api.switchAccount(a.id))}
              onSwitchDesktop={() =>
                void action.run(`desktop:switch:${a.id}`, () => api.desktopSwitch(a.id))
              }
              onSwitchBoth={
                !a.isActive && !a.needsRelogin && desktopSwitchable
                  ? () => void action.run(`switchBoth:${a.id}`, () => switchBoth(a.id))
                  : undefined
              }
              onCaptureDesktop={() => void action.run("desktop:capture", api.desktopCapture)}
              onRemoveSnapshot={() =>
                void action.run(`desktop:remove:${a.id}`, () => api.desktopRemove(a.id))
              }
              onRemove={() => void action.run(`remove:${a.id}`, () => api.removeAccount(a.id))}
              onRename={(label) =>
                void action.run(`rename:${a.id}`, () => api.renameAccount(a.id, label))
              }
              onRelogin={() => void action.run("login", api.startLogin)}
              onSetRenewal={(at) =>
                void action.run(`renewal:${a.id}`, () => api.setSubscriptionExpiry(a.id, at))
              }
            />
          );
        })}
      </div>
    </div>
  );
}

/** 桌面端状态条：运行状态、当前账号、保存当前登录 / 启动桌面端。 */
function DesktopStrip({ snap, action }: { snap: Snapshot; action: Action }) {
  const d = snap.desktop;
  const current = snap.accounts.find((a) => a.id === d.currentId);
  return (
    <div className="strip">
      <span className="strip__icon">
        <DesktopOutlined />
      </span>
      <span className="strip__title">桌面端</span>
      {d.running ? (
        <span className="badge-live">运行中</span>
      ) : (
        <span className="badge-idle">未运行</span>
      )}
      <span className="strip__text">
        当前{" "}
        {current ? (
          <Masked text={current.label} masked={snap.settings.privacyMode} revealable />
        ) : d.loggedIn ? (
          <Typography.Text type="warning">未纳管账号（先添加该账号）</Typography.Text>
        ) : (
          "未登录"
        )}
      </span>
      <Tooltip
        title={
          <>
            添加其他账号的桌面端登录：在桌面端退出并改用该账号登录，再点「保存当前登录」。
            <br />
            数据目录：{d.dataDir}
          </>
        }
      >
        <QuestionCircleOutlined className="strip__help" />
      </Tooltip>
      <span className="strip__actions">
        {!d.running && (
          <Button
            size="small"
            icon={<PlayCircleOutlined />}
            loading={action.busy === "desktop:launch"}
            onClick={() => void action.run("desktop:launch", api.desktopLaunch)}
          >
            启动
          </Button>
        )}
        <Popconfirm
          title="保存当前桌面端登录？"
          description={RESTART_WARNING + "保存后会自动重新启动。"}
          okText="保存"
          cancelText="取消"
          disabled={!current}
          onConfirm={() => void action.run("desktop:capture", api.desktopCapture)}
        >
          <Button
            size="small"
            icon={<SaveOutlined />}
            disabled={!current || action.busy !== null}
            loading={action.busy === "desktop:capture"}
          >
            保存当前登录
          </Button>
        </Popconfirm>
      </span>
    </div>
  );
}
