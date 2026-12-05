import { Button, Popconfirm, Tag, Tooltip, Typography } from "antd";
import { DeleteOutlined, SwapOutlined, WarningOutlined } from "@ant-design/icons";

import type { AccountView, Settings } from "../api/types";
import { Masked, useTimedReveal } from "../components/Masked";
import { Mascot } from "../components/Mascot";
import { formatTime, moodOf, planLabel } from "../utils/format";
import { CredentialRows, type DesktopCred, RESTART_WARNING } from "./CredentialRows";
import { Meter } from "./Meter";
import { SubscriptionRow } from "./SubscriptionRow";

interface Props {
  account: AccountView;
  settings: Settings;
  now: number;
  busy: string | null;
  desktop: DesktopCred;
  onSwitchCli: () => void;
  onSwitchDesktop: () => void;
  /** CLI 与桌面端都能切到该账号时提供 */
  onSwitchBoth?: () => void;
  onCaptureDesktop: () => void;
  onRemoveSnapshot: () => void;
  onRemove: () => void;
  onRename: (label: string) => void;
  onRelogin: () => void;
  onSetRenewal: (at: number | null) => void;
}

export function AccountCard(props: Props) {
  const { account: a, settings, now, busy, desktop, onSwitchBoth } = props;
  const mood = moodOf(a, settings, now);
  const { revealed, setRevealed } = useTimedReveal();
  const hidden = settings.privacyMode && !revealed;
  const inUse = a.isActive || desktop.isCurrent;
  return (
    <div className={`acc-card${inUse ? " acc-card--active" : ""}`}>
      <div className="acc-card__head">
        <div className="acc-card__avatar">
          <Mascot mood={mood} size={30} still={!inUse} />
        </div>
        <div className="acc-card__id">
          {hidden ? (
            <span className="acc-card__reveal" title="点击显示" onClick={() => setRevealed(true)}>
              <span className="acc-card__label">
                <Masked text={a.label} masked />
              </span>
              <span className="acc-card__email">
                <Masked text={a.email ?? a.label} masked />
              </span>
            </span>
          ) : (
            <>
              <Typography.Text
                strong
                className="acc-card__label"
                editable={{ onChange: props.onRename, maxLength: 40, tooltip: "重命名" }}
              >
                {a.label}
              </Typography.Text>
              {a.email !== a.label && (
                <Typography.Text type="secondary" className="acc-card__email" ellipsis>
                  {a.email ?? "邮箱未知"}
                </Typography.Text>
              )}
            </>
          )}
        </div>
        <div className="acc-card__tags">
          <Tag variant="filled">{planLabel(a.plan)}</Tag>
        </div>
      </div>

      <div className="acc-card__meters">
        <Meter
          label="5 小时"
          window={a.usage?.fiveHour}
          threshold={settings.fiveHourThreshold}
          now={now}
        />
        <Meter
          label="每周"
          window={a.usage?.sevenDay}
          threshold={settings.sevenDayThreshold}
          now={now}
        />
      </div>

      <CredentialRows
        account={a}
        now={now}
        busy={busy}
        desktop={desktop}
        onSwitchCli={props.onSwitchCli}
        onRelogin={props.onRelogin}
        onSwitchDesktop={props.onSwitchDesktop}
        onCaptureDesktop={props.onCaptureDesktop}
        onRemoveSnapshot={props.onRemoveSnapshot}
      />

      <SubscriptionRow account={a} now={now} onSetRenewal={props.onSetRenewal} />

      {a.error && (
        <Typography.Paragraph
          type={a.needsRelogin ? "danger" : "warning"}
          className="acc-card__error"
          copyable={{ text: a.error, tooltips: ["复制错误", "已复制"] }}
        >
          <WarningOutlined /> {a.needsRelogin ? "凭据失效，请重新登录。" : ""}
          {a.error}
        </Typography.Paragraph>
      )}

      <div className="acc-card__foot">
        <Typography.Text type="secondary" className="acc-card__meta">
          更新于 {formatTime(a.checkedAt)}
        </Typography.Text>
        <div className="acc-card__actions">
          <Popconfirm
            title="移除该账号？"
            description="只从本工具移除（连同桌面端快照），不会登出 CLI 或桌面端。"
            okText="移除"
            cancelText="取消"
            onConfirm={props.onRemove}
          >
            <Tooltip title="移除账号">
              <Button type="text" size="small" icon={<DeleteOutlined />} aria-label="移除账号" />
            </Tooltip>
          </Popconfirm>
          {onSwitchBoth && (
            <Popconfirm
              title="CLI 与桌面端都切换到该账号？"
              description={RESTART_WARNING}
              okText="都切换"
              cancelText="取消"
              onConfirm={onSwitchBoth}
            >
              <Button
                size="small"
                type="primary"
                icon={<SwapOutlined />}
                loading={busy === `switchBoth:${a.id}`}
                disabled={busy !== null}
              >
                两端都切换
              </Button>
            </Popconfirm>
          )}
        </div>
      </div>
    </div>
  );
}
