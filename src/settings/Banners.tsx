import { Alert, Button, Space, Typography } from "antd";
import { DesktopOutlined } from "@ant-design/icons";
import { ImportOutlined } from "@ant-design/icons";

import { api } from "../api/commands";
import type { Snapshot } from "../api/types";
import { Masked } from "../components/Masked";
import { type Action, useNow } from "../hooks/useSnapshot";

export function Banners({ snap, action }: { snap: Snapshot; action: Action }) {
  const managedActive = snap.activeId !== null;
  return (
    <div className="settings__banners">
      {snap.desktopPending && <DesktopCountdown snap={snap} />}
      {action.error && (
        <Alert
          type="error"
          showIcon
          closable
          onClose={action.clearError}
          title={`操作失败（${action.error.code}）`}
          description={
            <Typography.Paragraph copyable style={{ marginBottom: 0 }}>
              {action.error.message}
            </Typography.Paragraph>
          }
        />
      )}
      {snap.lastError && (
        <Alert
          type="warning"
          showIcon
          title="上次轮询出错"
          description={
            <Typography.Paragraph copyable style={{ marginBottom: 0 }}>
              {snap.lastError}
            </Typography.Paragraph>
          }
        />
      )}
      {snap.pending && (
        <Alert
          type={snap.pending.toId ? "info" : "error"}
          showIcon
          title={
            <>
              <Masked text={snap.pending.fromLabel} masked={snap.settings.privacyMode} revealable />{" "}
              已达{snap.pending.reasonLabel}
            </>
          }
          description={
            snap.pending.toId ? (
              <>
                建议切换到{" "}
                <Masked
                  text={snap.pending.toLabel ?? ""}
                  masked={snap.settings.privacyMode}
                  revealable
                />
                {snap.pending.desktopFollows && (
                  <Typography.Text type="warning">
                    {" "}
                    · <DesktopOutlined /> 桌面端也会随之切换（运行中会倒计时后重启）
                  </Typography.Text>
                )}
              </>
            ) : (
              "所有账号均已耗尽，等待窗口重置"
            )
          }
          action={
            <Space orientation="vertical">
              {snap.pending.toId && (
                <Button
                  type="primary"
                  size="small"
                  loading={action.busy === "apply"}
                  onClick={() => void action.run("apply", api.applyPending)}
                >
                  立即切换
                </Button>
              )}
              <Button size="small" onClick={() => void api.dismissPending()}>
                忽略
              </Button>
            </Space>
          }
        />
      )}
      {snap.cliLoggedIn && !managedActive && (
        <Alert
          type="info"
          showIcon
          title="CLI 当前登录的账号尚未纳入管理"
          action={
            <Button
              size="small"
              icon={<ImportOutlined />}
              loading={action.busy === "import"}
              onClick={() => void action.run("import", api.importCurrent)}
            >
              导入
            </Button>
          }
        />
      )}
    </div>
  );
}

/** 桌面端切换倒计时：醒目警告，可立即执行或取消（仅取消桌面端，CLI 已切换完成）。 */
function DesktopCountdown({ snap }: { snap: Snapshot }) {
  const now = useNow(1000);
  const p = snap.desktopPending;
  if (!p) return null;
  const secs = Math.max(Math.ceil((p.dueAt - now) / 1000), 0);
  return (
    <Alert
      type="warning"
      showIcon
      icon={<DesktopOutlined />}
      className="countdown"
      title={
        <>
          {secs > 0 ? `${secs} 秒后` : "正在"}切换 Claude 桌面端到{" "}
          <Masked text={p.toLabel} masked={snap.settings.privacyMode} revealable />
        </>
      }
      description="桌面端会退出并重启，其中正在运行的 Claude Code 会话会被中断。CLI 已切换完成，取消只影响桌面端。"
      action={
        <Space orientation="vertical">
          <Button size="small" type="primary" danger onClick={() => void api.desktopPendingNow()}>
            立即切换
          </Button>
          <Button size="small" onClick={() => void api.desktopPendingCancel()}>
            取消桌面端切换
          </Button>
        </Space>
      }
    />
  );
}
