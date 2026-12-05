import type { ReactNode } from "react";
import { Button, Popconfirm, Tag, Tooltip, Typography } from "antd";
import {
  CodeOutlined,
  DeleteOutlined,
  DesktopOutlined,
  LoginOutlined,
  SaveOutlined,
  SwapOutlined,
} from "@ant-design/icons";

import type { AccountView, DesktopSnapshotView } from "../api/types";
import { daysLeft, formatTime, RELOGIN_WARN_DAYS } from "../utils/format";

export const RESTART_WARNING =
  "需要退出并重启 Claude 桌面端，其中正在运行的 Claude Code 会话会被中断。";

export interface DesktopCred {
  /** 检测到桌面端（目前仅 Windows） */
  supported: boolean;
  snapshot: DesktopSnapshotView | undefined;
  /** 桌面端当前登录的就是该账号 */
  isCurrent: boolean;
}

interface Props {
  account: AccountView;
  now: number;
  busy: string | null;
  desktop: DesktopCred;
  onSwitchCli: () => void;
  onRelogin: () => void;
  onSwitchDesktop: () => void;
  onCaptureDesktop: () => void;
  onRemoveSnapshot: () => void;
}

/** 账号卡片的凭据区：CLI 凭据与桌面端登录快照各一行，状态 + 操作。 */
export function CredentialRows(props: Props) {
  return (
    <div className="creds">
      <CliRow {...props} />
      <DesktopRow {...props} />
    </div>
  );
}

function Row(props: {
  icon: ReactNode;
  name: string;
  status: ReactNode;
  meta: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="cred">
      <span className="cred__icon">{props.icon}</span>
      <span className="cred__name">{props.name}</span>
      <span className="cred__status">{props.status}</span>
      <span className="cred__meta">{props.meta}</span>
      <span className="cred__actions">{props.actions}</span>
    </div>
  );
}

function CliRow({ account: a, now, busy, onSwitchCli, onRelogin }: Props) {
  const days = a.refreshExpiresAt === null ? null : daysLeft(a.refreshExpiresAt, now);
  const loginWarn = a.needsRelogin || (days !== null && days < RELOGIN_WARN_DAYS);
  const status = a.needsRelogin ? (
    <Tag variant="filled" color="error">
      需重新登录
    </Tag>
  ) : a.isActive ? (
    <span className="badge-live">当前使用</span>
  ) : (
    <span className="badge-idle">已就绪</span>
  );
  const meta =
    days === null ? (
      <Tooltip title="通过界面登录添加的账号，在下次刷新令牌后才会显示">登录有效期未知</Tooltip>
    ) : (
      <Typography.Text type={loginWarn ? "danger" : "secondary"}>
        {days < 0 ? "登录已过期" : `登录剩 ${days} 天`}
      </Typography.Text>
    );
  // 已失效 / 已过期只能重新登录；临近到期仍可切换，同时给出重新登录入口
  const unusable = a.needsRelogin || (days !== null && days < 0);
  const actions = (
    <>
      {loginWarn && (
        <Tooltip title="重新登录">
          <Button
            size="small"
            type={unusable ? "primary" : "text"}
            danger={unusable}
            icon={<LoginOutlined />}
            aria-label="重新登录"
            onClick={onRelogin}
          >
            {unusable ? "重新登录" : null}
          </Button>
        </Tooltip>
      )}
      {!a.isActive && !unusable && (
        <Button
          size="small"
          icon={<SwapOutlined />}
          loading={busy === `switch:${a.id}`}
          disabled={busy !== null}
          onClick={onSwitchCli}
        >
          切换
        </Button>
      )}
    </>
  );
  return <Row icon={<CodeOutlined />} name="CLI" status={status} meta={meta} actions={actions} />;
}

function DesktopRow({
  account: a,
  busy,
  desktop: d,
  onSwitchDesktop,
  onCaptureDesktop,
  onRemoveSnapshot,
}: Props) {
  const icon = <DesktopOutlined />;
  if (!d.supported) {
    return (
      <Row
        icon={icon}
        name="桌面端"
        status={<Typography.Text type="secondary">—</Typography.Text>}
        meta={<Typography.Text type="secondary">未检测到桌面端</Typography.Text>}
      />
    );
  }
  const snap = d.snapshot;
  const status = d.isCurrent ? (
    <span className="badge-live">当前使用</span>
  ) : !snap ? (
    <span className="badge-idle">未保存</span>
  ) : snap.usable ? (
    <span className="badge-idle">已保存</span>
  ) : (
    <Tag variant="filled" color="error">
      已失效
    </Tag>
  );
  const meta = !snap ? (
    <Typography.Text type={d.isCurrent ? "warning" : "secondary"}>
      {d.isCurrent ? "未保存，保存后才能切回" : "需先在桌面端登录后保存"}
    </Typography.Text>
  ) : snap.usable ? (
    <Tooltip title="快照保存时间">
      <Typography.Text type="secondary">{formatTime(snap.capturedAt)}</Typography.Text>
    </Tooltip>
  ) : (
    <Typography.Text type="secondary">桌面端数据已重置，需重新保存</Typography.Text>
  );

  const confirm = (key: string, title: string, ok: string, onOk: () => void, btn: ReactNode) => (
    <Popconfirm
      key={key}
      title={title}
      description={RESTART_WARNING}
      okText={ok}
      cancelText="取消"
      onConfirm={onOk}
    >
      {btn}
    </Popconfirm>
  );
  const actions = (
    <>
      {d.isCurrent &&
        confirm(
          "capture",
          "保存当前桌面端登录？",
          "保存",
          onCaptureDesktop,
          <Button
            size="small"
            icon={<SaveOutlined />}
            loading={busy === "desktop:capture"}
            disabled={busy !== null}
          >
            保存
          </Button>,
        )}
      {!d.isCurrent &&
        snap?.usable &&
        confirm(
          "switch",
          "切换桌面端到该账号？",
          "切换",
          onSwitchDesktop,
          <Button
            size="small"
            icon={<SwapOutlined />}
            loading={busy === `desktop:switch:${a.id}`}
            disabled={busy !== null}
          >
            切换
          </Button>,
        )}
      {snap && (
        <Popconfirm
          title="删除该账号的桌面端快照？"
          description="不影响桌面端当前登录。"
          okText="删除"
          cancelText="取消"
          onConfirm={onRemoveSnapshot}
        >
          <Tooltip title="删除快照">
            <Button type="text" size="small" icon={<DeleteOutlined />} aria-label="删除快照" />
          </Tooltip>
        </Popconfirm>
      )}
    </>
  );
  return <Row icon={icon} name="桌面端" status={status} meta={meta} actions={actions} />;
}
