// 与 src-tauri/src/state.rs、settings.rs、anthropic.rs 的 DTO 一一对应（serde camelCase）

export interface UsageWindow {
  /** 已用百分比 0~100 */
  utilization: number;
  /** 窗口重置时间（毫秒时间戳） */
  resetsAt: number | null;
}

export interface Usage {
  fiveHour: UsageWindow | null;
  sevenDay: UsageWindow | null;
}

export interface AccountView {
  id: string;
  label: string;
  email: string | null;
  plan: string | null;
  isActive: boolean;
  tokenExpiresAt: number | null;
  /** 登录有效期（refresh token 到期时间），过期需重新登录；未知为 null */
  refreshExpiresAt: number | null;
  /** 订阅续费/到期日：manual 为手动设置，estimated 为按月推算 */
  renewal: { at: number; source: "manual" | "estimated" } | null;
  usage: Usage | null;
  error: string | null;
  needsRelogin: boolean;
  checkedAt: number | null;
}

export type SwitchMode = "semi" | "auto";

/** cli：读取 CLI settings.json 的 env 代理；custom：使用 proxyUrl；none：直连 */
export type ProxyMode = "cli" | "custom" | "none";

export interface Settings {
  mode: SwitchMode;
  fiveHourThreshold: number;
  sevenDayThreshold: number;
  pollSecs: number;
  proxyMode: ProxyMode;
  proxyUrl: string;
  /** 隐私模式：遮挡账号名（防录屏） */
  privacyMode: boolean;
  /** 自动/半自动切换 CLI 时桌面端随之切换（需有可用快照；运行中倒计时提示后重启） */
  desktopFollow: boolean;
}

export type Exhaustion = "fiveHour" | "sevenDay";

export interface PendingView {
  fromId: string;
  fromLabel: string;
  toId: string | null;
  toLabel: string | null;
  reason: Exhaustion;
  reasonLabel: string;
  /** 执行该建议时桌面端会随之切换 */
  desktopFollows: boolean;
}

/** 倒计时中的桌面端切换 */
export interface DesktopPendingView {
  toId: string;
  toLabel: string;
  /** 到点执行的时间（毫秒时间戳） */
  dueAt: number;
}

export interface SwitchRecord {
  at: number;
  fromLabel: string | null;
  toLabel: string;
  trigger: string;
}

export interface Snapshot {
  accounts: AccountView[];
  activeId: string | null;
  cliLoggedIn: boolean;
  cliConfigDir: string;
  settings: Settings;
  pending: PendingView | null;
  history: SwitchRecord[];
  /** 进行中的登录授权链接 */
  loginUrl: string | null;
  /** 当前生效代理（已隐去凭据），null 为直连 */
  proxy: string | null;
  lastError: string | null;
  lastPollAt: number | null;
  desktop: DesktopView;
  desktopPending: DesktopPendingView | null;
}

export interface DesktopSnapshotView {
  accountId: string;
  capturedAt: number;
  /** 与桌面端当前数据目录的加密密钥一致，可以还原 */
  usable: boolean;
}

/** Claude 桌面端登录态（与 state.rs DesktopView 对应） */
export interface DesktopView {
  /** 找到了桌面端数据目录（目前仅 Windows） */
  supported: boolean;
  dataDir: string | null;
  running: boolean;
  loggedIn: boolean;
  /** 桌面端当前账号在库中的 id；未登录或未纳管为 null */
  currentId: string | null;
  snapshots: DesktopSnapshotView[];
}

/** 后端 AppError 序列化形态 */
export interface ApiError {
  code: string;
  message: string;
}
