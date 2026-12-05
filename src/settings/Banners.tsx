import { Alert, Button, Space, Typography } from "antd";
import { ImportOutlined } from "@ant-design/icons";

import { api } from "../api/commands";
import type { Snapshot } from "../api/types";
import { Masked } from "../components/Masked";
import type { Action } from "../hooks/useSnapshot";

export function Banners({ snap, action }: { snap: Snapshot; action: Action }) {
  const managedActive = snap.activeId !== null;
  return (
    <div className="settings__banners">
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
