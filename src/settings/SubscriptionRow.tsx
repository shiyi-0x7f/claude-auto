import { Button, DatePicker, Tooltip, Typography } from "antd";
import { UndoOutlined } from "@ant-design/icons";
import dayjs from "dayjs";

import type { AccountView } from "../api/types";
import { daysLeft, formatDate } from "../utils/format";

interface Props {
  account: AccountView;
  now: number;
  /** null 恢复按月推算 */
  onSetRenewal: (at: number | null) => void;
}

function remain(d: number): string {
  return d < 0 ? "已过期" : `剩 ${d} 天`;
}

/** 订阅续费/到期日（登录有效期见 CredentialRows 的 CLI 行） */
export function SubscriptionRow({ account: a, now, onSetRenewal }: Props) {
  const renewal = a.renewal;
  const manual = renewal?.source === "manual";

  return (
    <div className="expiry">
      <div className="expiry__row">
        <span className="expiry__label">订阅</span>
        <Typography.Text className="expiry__value" type="secondary">
          {renewal
            ? `${manual ? "" : "预计 "}${formatDate(renewal.at)} ${manual ? "到期" : "续费"} · ${remain(daysLeft(renewal.at, now))}`
            : "未知"}
        </Typography.Text>
        <Tooltip title="手动设置实际到期日（如已取消续订）">
          <DatePicker
            size="small"
            variant="borderless"
            className="expiry__picker"
            placeholder="设置到期日"
            value={manual && renewal ? dayjs(renewal.at) : null}
            allowClear={false}
            onChange={(d) => d && onSetRenewal(d.endOf("day").valueOf())}
          />
        </Tooltip>
        {manual && (
          <Tooltip title="恢复按订阅开始日按月推算">
            <Button
              size="small"
              type="text"
              icon={<UndoOutlined />}
              onClick={() => onSetRenewal(null)}
            />
          </Tooltip>
        )}
      </div>
    </div>
  );
}
