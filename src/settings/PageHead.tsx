import { Button } from "antd";
import { PlusOutlined } from "@ant-design/icons";

import { api } from "../api/commands";
import type { Action } from "../hooks/useSnapshot";
import type { PageKey } from "./nav";

const META: Record<PageKey, { title: string; desc: string; addAccount?: boolean }> = {
  overview: { title: "总览", desc: "所有账号的额度与登录状态", addAccount: true },
  accounts: {
    title: "账号",
    desc: "每个账号同时管理 CLI 凭据与桌面端登录，可分别或一起切换",
    addAccount: true,
  },
  rules: { title: "自动切换", desc: "切换方式、触发阈值、监控与网络代理" },
  history: { title: "切换记录", desc: "本次运行以来的账号切换" },
};

export function PageHead({ page, action }: { page: PageKey; action: Action }) {
  const m = META[page];
  return (
    <div className="page-head">
      <div>
        <h1 className="page-head__title">{m.title}</h1>
        <p className="page-head__desc">{m.desc}</p>
      </div>
      {m.addAccount && (
        <Button
          type="primary"
          icon={<PlusOutlined />}
          loading={action.busy === "login"}
          onClick={() => void action.run("login", api.startLogin)}
        >
          添加账号
        </Button>
      )}
    </div>
  );
}
