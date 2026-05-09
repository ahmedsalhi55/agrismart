import { spacing } from './spacing';

export const layout = {
  maxContentWidth: 720,
  screenPadding: spacing.lg,
  headerLogoSize: 150,
  // Logo PNG has built-in transparent padding on the left; shift the image left
  // by this amount so the visible green mark aligns with text below it.
  headerLogoLeftNudge: -30,
};
