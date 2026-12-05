import { Button, Space, Tooltip, Typography } from "antd";
import { EyeInvisibleOutlined, EyeOutlined, PlusOutlined, ReloadOutlined } from "@ant-design/icons";

import { api } from "../api/commands";
import type { Snapshot } from "../api/types";
import { Masked } from "../components/Masked";
import { Mascot } from "../components/Mascot";
import type { Action } from "../hooks/useSnapshot";
import { formatTime, moodOf } from "../utils/format";

export function AppHeader({ snap, now, action }: { snap: Snapshot; now: number; action: Action }) {
  const active = snap.accounts.find((a) => a.isActive);
  const privacy = snap.settings.privacyMode;
  return (
    <header className="settings__header">
      <Mascot mood={moodOf(active, snap.settings, now)} size={52} />
      <div className="settings__heading">
        <h1 className="settings__title">
          CLAUDE<span>::</span>AUTO
        </h1>
        <Typography.Text type="secondary">
          {snap.accounts.length} 个账号 · CLI 当前{" "}
          {active ? <Masked text={active.label} masked={privacy} revealable /> : "未纳管"} ·
          上次刷新 {formatTime(snap.lastPollAt)}
        </Typography.Text>
      </div>
      <Space>
        <Tooltip title={privacy ? "隐私模式：已遮挡账号名" : "隐私模式：已关闭"}>
          <Button
            icon={privacy ? <EyeInvisibleOutlined /> : <EyeOutlined />}
            type={privacy ? "primary" : "default"}
            ghost={privacy}
            onClick={() =>
              void action.run("privacy", () =>
                api.updateSettings({ ...snap.settings, privacyMode: !privacy }),
              )
            }
          />
        </Tooltip>
        <Button icon={<ReloadOutlined />} onClick={() => void api.refreshNow()}>
          刷新
        </Button>
        <Button
          icon={<PlusOutlined />}
          type="primary"
          onClick={() => void action.run("login", api.startLogin)}
        >
          添加账号
        </Button>
      </Space>
    </header>
  );
}
