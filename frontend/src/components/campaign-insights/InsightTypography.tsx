import type { ElementType } from "react";
import MuiTypography, { type TypographyProps } from "@mui/material/Typography";

/**
 * MUI 9 removed the deprecated system props from Typography, so `fontWeight` and `display` passed as
 * props are silently ignored: headings lose their weight and captions stop breaking onto their own line.
 * This wrapper moves those two props into `sx`, so existing markup renders as it was written.
 */
export type InsightTypographyProps = TypographyProps & {
  fontWeight?: number | string;
  display?: string;
  component?: ElementType;
};

export default function Typography({ fontWeight, display, sx, ...rest }: InsightTypographyProps) {
  const legacyStyle = {
    ...(fontWeight !== undefined ? { fontWeight } : {}),
    ...(display !== undefined ? { display } : {}),
  };
  const extra = sx === undefined ? [] : Array.isArray(sx) ? sx : [sx];
  return <MuiTypography {...rest} sx={[legacyStyle, ...extra] as TypographyProps["sx"]} />;
}
