import {
  Alert,
  Button,
  Card,
  Empty,
  Popconfirm,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { DeleteOutlined, PlayCircleOutlined, SaveOutlined, SwapOutlined } from "@ant-design/icons";

import { api } from "../../api/commands";
import type { AccountView, DesktopSnapshotView, Snapshot } from "../../api/types";
import { Masked } from "../../components/Masked";
import type { Action } from "../../hooks/useSnapshot";
import { formatTime } from "../../utils/format";

const RESTART_WARNING = "需要退出 Claude 桌面端，其中正在运行的 Claude Code 会话会被中断。";

export function DesktopPage({ snap, action }: { snap: Snapshot; action: Action }) {
  const d = snap.desktop;
  const privacy = snap.settings.privacyMode;
  if (!d.supported) {
    return (
      <Empty
        style={{ padding: "48px 0" }}
        description="未检测到 Claude 桌面端（目前仅支持 Windows 版）"
      />
    );
  }
  const current = snap.accounts.find((a) => a.id === d.currentId);
  const byAccount = new Map(d.snapshots.map((s) => [s.accountId, s]));

  return (
    <div className="page">
      <Card size="small" title="桌面端状态">
        <div className="kv">
          <span className="kv__k">运行</span>
          <span>
            {d.running ? (
              <Tag variant="filled" color="cyan">
                运行中
              </Tag>
            ) : (
              <Tag variant="filled">未运行</Tag>
            )}
          </span>
          <span className="kv__k">当前账号</span>
          <span>
            {current ? (
              <Masked text={current.label} masked={privacy} revealable />
            ) : d.loggedIn ? (
              <Typography.Text type="warning">未纳管账号（先在「CLI 凭据」中添加）</Typography.Text>
            ) : (
              <Typography.Text type="secondary">未登录</Typography.Text>
            )}
          </span>
          <span className="kv__k">数据目录</span>
          <Typography.Text className="mono" copyable>
            {d.dataDir}
          </Typography.Text>
        </div>
        <Space style={{ marginTop: 12 }}>
          <Popconfirm
            title="保存当前桌面端登录？"
            description={RESTART_WARNING + "保存后会自动重新启动。"}
            okText="保存"
            cancelText="取消"
            disabled={!current}
            onConfirm={() => void action.run("desktop:capture", api.desktopCapture)}
          >
            <Button
              type="primary"
              icon={<SaveOutlined />}
              disabled={!current || action.busy !== null}
              loading={action.busy === "desktop:capture"}
            >
              保存当前登录
            </Button>
          </Popconfirm>
          {!d.running && (
            <Button
              icon={<PlayCircleOutlined />}
              loading={action.busy === "desktop:launch"}
              onClick={() => void action.run("desktop:launch", api.desktopLaunch)}
            >
              启动桌面端
            </Button>
          )}
        </Space>
      </Card>

      <Alert
        type="info"
        showIcon
        title="添加其他账号的桌面端登录"
        description="在桌面端退出登录，改用另一个账号登录（该账号须已在「CLI 凭据」中），再回到这里点「保存当前登录」。之后即可在下方一键切换。桌面端切换只能手动触发，不参与自动切换。"
      />

      <Card size="small" title="账号快照">
        <Table<AccountView>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={snap.accounts}
          locale={{ emptyText: "还没有账号" }}
          columns={[
            {
              title: "账号",
              render: (_, a) => <Masked text={a.label} masked={privacy} revealable />,
            },
            {
              title: "快照",
              width: 200,
              render: (_, a) => (
                <SnapshotStatus snap={byAccount.get(a.id)} isCurrent={a.id === d.currentId} />
              ),
            },
            {
              title: "",
              width: 170,
              align: "right",
              render: (_, a) => (
                <RowActions
                  account={a}
                  snapshot={byAccount.get(a.id)}
                  isCurrent={a.id === d.currentId}
                  unmanagedLoggedIn={d.loggedIn && !current}
                  action={action}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

function SnapshotStatus({
  snap,
  isCurrent,
}: {
  snap: DesktopSnapshotView | undefined;
  isCurrent: boolean;
}) {
  return (
    <Space size={4}>
      {isCurrent && (
        <Tag variant="filled" color="cyan">
          当前
        </Tag>
      )}
      {!snap ? (
        <Typography.Text type="secondary">未保存</Typography.Text>
      ) : snap.usable ? (
        <Typography.Text type="secondary" className="mono">
          保存于 {formatTime(snap.capturedAt)}
        </Typography.Text>
      ) : (
        <Tooltip title="桌面端数据被重置过，需重新登录该账号并保存">
          <Tag variant="filled" color="error">
            已失效
          </Tag>
        </Tooltip>
      )}
    </Space>
  );
}

function RowActions(props: {
  account: AccountView;
  snapshot: DesktopSnapshotView | undefined;
  isCurrent: boolean;
  unmanagedLoggedIn: boolean;
  action: Action;
}) {
  const { account: a, snapshot, isCurrent, unmanagedLoggedIn, action } = props;
  const switchKey = `desktop:switch:${a.id}`;
  return (
    <Space size={4}>
      {snapshot && (
        <Popconfirm
          title="删除该账号的桌面端快照？"
          description="不影响桌面端当前登录。"
          okText="删除"
          cancelText="取消"
          onConfirm={() => void action.run(`desktop:remove:${a.id}`, () => api.desktopRemove(a.id))}
        >
          <Tooltip title="删除快照">
            <Button type="text" size="small" icon={<DeleteOutlined />} />
          </Tooltip>
        </Popconfirm>
      )}
      {!isCurrent && (
        <Popconfirm
          title="切换桌面端账号？"
          description={
            RESTART_WARNING +
            (unmanagedLoggedIn
              ? "桌面端当前登录的是未纳管账号，切换后它的登录不会被保存。"
              : "当前账号的最新登录会先自动保存。")
          }
          okText="切换"
          cancelText="取消"
          disabled={!snapshot?.usable}
          onConfirm={() => void action.run(switchKey, () => api.desktopSwitch(a.id))}
        >
          <Button
            size="small"
            type="primary"
            icon={<SwapOutlined />}
            disabled={!snapshot?.usable || action.busy !== null}
            loading={action.busy === switchKey}
          >
            切换
          </Button>
        </Popconfirm>
      )}
    </Space>
  );
}
