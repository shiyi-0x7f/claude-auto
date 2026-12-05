import { Button, Empty, Space } from "antd";
import { ImportOutlined, PlusOutlined } from "@ant-design/icons";

import { api } from "../../api/commands";
import type { Snapshot } from "../../api/types";
import type { Action } from "../../hooks/useSnapshot";
import { AccountCard } from "../AccountCard";

export function CliPage({ snap, now, action }: { snap: Snapshot; now: number; action: Action }) {
  if (snap.accounts.length === 0) {
    return (
      <Empty description="还没有账号" style={{ padding: "48px 0" }}>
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
    );
  }
  return (
    <div className="settings__grid">
      {snap.accounts.map((a) => (
        <AccountCard
          key={a.id}
          account={a}
          settings={snap.settings}
          now={now}
          busy={action.busy}
          onSwitch={() => void action.run(`switch:${a.id}`, () => api.switchAccount(a.id))}
          onRemove={() => void action.run(`remove:${a.id}`, () => api.removeAccount(a.id))}
          onRename={(label) =>
            void action.run(`rename:${a.id}`, () => api.renameAccount(a.id, label))
          }
          onRelogin={() => void action.run("login", api.startLogin)}
          onSetRenewal={(at) =>
            void action.run(`renewal:${a.id}`, () => api.setSubscriptionExpiry(a.id, at))
          }
        />
      ))}
    </div>
  );
}
