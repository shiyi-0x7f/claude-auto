import { Button, Popconfirm, Space, Tag, Tooltip, Typography } from "antd";
import { DeleteOutlined, DesktopOutlined, SwapOutlined, WarningOutlined } from "@ant-design/icons";

import type { AccountView, Settings } from "../api/types";
import { Masked, useTimedReveal } from "../components/Masked";
import { Mascot } from "../components/Mascot";
import { formatTime, moodOf, planLabel } from "../utils/format";
import { ExpiryRows } from "./ExpiryRows";
import { Meter } from "./Meter";

interface Props {
  account: AccountView;
  settings: Settings;
  now: number;
  busy: string | null;
  onSwitch: () => void;
  /** 同时切换桌面端；仅当该账号有可用桌面端快照且桌面端不是该账号时提供 */
  onSwitchWithDesktop?: () => void;
  onRemove: () => void;
  onRename: (label: string) => void;
  onRelogin: () => void;
  onSetRenewal: (at: number | null) => void;
}

export function AccountCard({
  account: a,
  settings,
  now,
  busy,
  onSwitch,
  onSwitchWithDesktop,
  onRemove,
  onRename,
  onRelogin,
  onSetRenewal,
}: Props) {
  const mood = moodOf(a, settings, now);
  const { revealed, setRevealed } = useTimedReveal();
  const hidden = settings.privacyMode && !revealed;
  return (
    <div className={`acc-card${a.isActive ? " acc-card--active" : ""}`}>
      <div className="acc-card__head">
        <div className="acc-card__avatar">
          <Mascot mood={mood} size={30} still={!a.isActive} />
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
                editable={{ onChange: onRename, maxLength: 40, tooltip: "重命名" }}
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
          {a.isActive && <span className="badge-live">使用中</span>}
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

      <ExpiryRows account={a} now={now} onRelogin={onRelogin} onSetRenewal={onSetRenewal} />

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
            description="只从本工具移除，不会登出 CLI。"
            okText="移除"
            cancelText="取消"
            onConfirm={onRemove}
          >
            <Tooltip title="移除">
              <Button type="text" size="small" icon={<DeleteOutlined />} />
            </Tooltip>
          </Popconfirm>
          {!a.isActive && (
            <Space.Compact size="small">
              <Button
                type="primary"
                icon={<SwapOutlined />}
                loading={busy === `switch:${a.id}`}
                disabled={busy !== null || a.needsRelogin}
                onClick={onSwitch}
              >
                切换到此账号
              </Button>
              {onSwitchWithDesktop && (
                <Popconfirm
                  title="CLI 与桌面端一起切换？"
                  description="需要退出并重启 Claude 桌面端，其中正在运行的 Claude Code 会话会被中断。"
                  okText="一起切换"
                  cancelText="取消"
                  onConfirm={onSwitchWithDesktop}
                >
                  <Tooltip title="同时切换桌面端">
                    <Button
                      type="primary"
                      icon={<DesktopOutlined />}
                      loading={busy === `switchBoth:${a.id}`}
                      disabled={busy !== null || a.needsRelogin}
                      aria-label="同时切换桌面端"
                    />
                  </Tooltip>
                </Popconfirm>
              )}
            </Space.Compact>
          )}
        </div>
      </div>
    </div>
  );
}
