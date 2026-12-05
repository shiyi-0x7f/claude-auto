import { theme, type ThemeConfig } from "antd";

import type { Scheme } from "../hooks/useColorScheme";

/**
 * 管理页设计令牌（挂件保持自己的像素霓虹风，见 src/theme.ts）。
 * 中性色取 zinc 色阶，Claude 橙为唯一强调色；CSS 变量同名注入 `.app`。
 */
interface Palette {
  accent: string;
  accentSoft: string;
  bg: string;
  sidebar: string;
  surface: string;
  surface2: string;
  border: string;
  borderSoft: string;
  text: string;
  text2: string;
  text3: string;
  info: string;
  ok: string;
  warn: string;
  danger: string;
  track: string;
}

export const PALETTES: Record<Scheme, Palette> = {
  dark: {
    accent: "#E08A6B",
    accentSoft: "rgba(224, 138, 107, 0.14)",
    bg: "#0E0E11",
    sidebar: "#121215",
    surface: "#17171B",
    surface2: "#1F1F24",
    border: "#2A2A30",
    borderSoft: "#222227",
    text: "#EDEDEF",
    text2: "#A1A1AA",
    text3: "#71717A",
    ok: "#34D399",
    warn: "#FBBF24",
    danger: "#F87171",
    track: "#26262C",
    info: "#60A5FA",
  },
  light: {
    accent: "#C96442",
    accentSoft: "rgba(201, 100, 66, 0.10)",
    bg: "#F7F7F8",
    sidebar: "#F1F1F3",
    surface: "#FFFFFF",
    surface2: "#F4F4F5",
    border: "#E4E4E7",
    borderSoft: "#EDEDF0",
    text: "#18181B",
    text2: "#52525B",
    text3: "#A1A1AA",
    ok: "#059669",
    warn: "#D97706",
    danger: "#DC2626",
    track: "#ECECEF",
    info: "#2563EB",
  },
};

/** 注入到 `.app` 的 CSS 变量 */
export function cssVars(p: Palette): Record<string, string> {
  return Object.fromEntries(
    Object.entries(p).map(([k, v]) => [
      `--${k.replace(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`)}`,
      v,
    ]),
  );
}

const FONT = `"Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", system-ui, sans-serif`;

export function antdTheme(scheme: Scheme): ThemeConfig {
  const p = PALETTES[scheme];
  return {
    algorithm: scheme === "dark" ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: {
      colorPrimary: p.accent,
      colorInfo: p.info,
      colorSuccess: p.ok,
      colorWarning: p.warn,
      colorError: p.danger,
      colorBgBase: p.bg,
      colorBgLayout: p.bg,
      colorBgContainer: p.surface,
      colorBgElevated: p.surface,
      colorBorder: p.border,
      colorBorderSecondary: p.borderSoft,
      colorText: p.text,
      colorTextSecondary: p.text2,
      colorTextTertiary: p.text3,
      borderRadius: 8,
      borderRadiusLG: 12,
      fontFamily: FONT,
      fontSize: 14,
      controlHeight: 34,
      boxShadow: "none",
    },
    components: {
      Menu: {
        itemBg: "transparent",
        itemHeight: 36,
        itemBorderRadius: 8,
        itemMarginInline: 0,
        itemMarginBlock: 2,
        itemColor: p.text2,
        itemHoverBg: p.surface2,
        itemHoverColor: p.text,
        itemSelectedBg: p.accentSoft,
        itemSelectedColor: p.accent,
        activeBarBorderWidth: 0,
        iconSize: 15,
      },
      Card: { headerFontSize: 14, headerHeightSM: 44, paddingLG: 20 },
      Table: {
        headerBg: "transparent",
        headerColor: p.text3,
        headerSplitColor: "transparent",
        rowHoverBg: p.surface2,
        borderColor: p.borderSoft,
        cellPaddingBlockSM: 10,
      },
      Tag: { defaultBg: p.surface2, defaultColor: p.text2 },
      Button: { primaryShadow: "none", defaultShadow: "none", dangerShadow: "none" },
      Segmented: { trackBg: p.surface2 },
    },
  };
}
