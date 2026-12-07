import type { ClerkProviderProps } from "@clerk/react";

// Scoped to auth flows: UserProfile reuses formButtonPrimary for destructive confirmations.
const authFlowElements = {
  formButtonPrimary:
    "border-primary bg-primary bg-none text-primary-foreground shadow-xs shadow-primary/24 hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
};

export const clerkAppearance = {
  // index.css orders this layer below components and utilities so the element classes below win.
  cssLayerName: "clerk",
  options: {
    shimmer: false,
    logoImageUrl: "/tinkjam-mark.svg",
    logoPlacement: "inside",
    // One clear button per way in reads better than a row of bare icons.
    socialButtonsVariant: "blockButton",
    showOptionalFields: false,
  },
  variables: {
    borderRadius: "0.375rem",
    // Clerk reuses its primary color for filled buttons and bare links.
    colorPrimary: "var(--update-foreground)",
    colorPrimaryForeground: "var(--card)",
    colorDanger: "var(--error)",
    colorSuccess: "var(--success)",
    colorWarning: "var(--warning)",
    colorNeutral: "var(--contrast-foreground)",
    colorForeground: "var(--contrast-foreground)",
    // Clerk's muted token fills the footer; derive an opaque surface instead of stock dark translucency.
    colorMuted: "color-mix(in srgb, var(--card) 98%, var(--contrast-foreground))",
    colorMutedForeground: "var(--contrast-muted-foreground)",
    colorBackground: "var(--card)",
    colorInputForeground: "var(--contrast-foreground)",
    colorInput: "var(--secondary)",
    colorRing: "var(--ring)",
  },
  elements: {
    // The board's dotted canvas behind the sign-in, as on the welcome and join pages.
    modalBackdrop:
      "dialog-backdrop z-50 bg-[radial-gradient(var(--color-board-dot)_1px,transparent_1px)] bg-size-[24px_24px]",
    cardBox: "dialog-glass rounded-xl border",
    // "Last used" means nothing to someone on a new browser, or to two people sharing one.
    lastAuthenticationStrategyBadge: "hidden",
    card: "border-0 bg-transparent shadow-none",
    footer: "bg-transparent bg-none",
    header: "items-stretch text-start",
    headerTitle: "text-base font-semibold",
    headerSubtitle: "text-sm text-muted-foreground",
    buttonArrowIcon: "hidden",
    formFieldErrorText: { color: "var(--error-foreground)" },
    formFieldWarningText: { color: "var(--warning-foreground)" },
    formFieldSuccessText: { color: "var(--success-foreground)" },
    otpCodeFieldErrorText: { color: "var(--error-foreground)" },
    otpCodeFieldSuccessText: { color: "var(--success-foreground)" },
  },
  signIn: { elements: authFlowElements },
  signUp: { elements: authFlowElements },
} satisfies NonNullable<ClerkProviderProps["appearance"]>;

const linkElement =
  "pointer-coarse:-my-3 pointer-coarse:py-3 font-medium text-update-foreground underline underline-offset-3 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/**
 * The sign-in page's form, laid out as the page's own content: no card, a 28px heading, 36px
 * fields and buttons. Every colour, font and radius is the person's theme, through its tokens.
 */
export const signInScreenAppearance = {
  options: {
    logoPlacement: "none",
    socialButtonsVariant: "blockButton",
    // Clerk's field-hint swap keeps the old hint visible and the new one at zero height until
    // its animation ends, and where the animation stalls the password hint contradicts itself.
    animations: false,
  },
  variables: {
    colorBackground: "var(--background)",
    colorMuted: "var(--background)",
    fontFamily: "var(--font-sans)",
    fontSize: "0.875rem",
  },
  elements: {
    rootBox: "w-full",
    cardBox: "w-full max-w-none overflow-visible rounded-none border-0 bg-transparent shadow-none",
    card: "w-full gap-6 rounded-none border-0 bg-transparent p-0 shadow-none",
    header: "items-stretch gap-1.5 text-start",
    headerTitle: "font-heading text-heading-sm font-semibold tracking-heading text-foreground",
    headerSubtitle: "text-sm text-muted-foreground",
    socialButtons: "gap-2",
    socialButtonsBlockButton:
      "h-9 rounded-md border border-border bg-card text-ui-sm font-medium text-foreground shadow-none hover:border-input hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
    socialButtonsBlockButtonText: "text-ui-sm font-medium",
    dividerRow: "my-0",
    dividerLine: "bg-border",
    dividerText: "text-xs text-faint",
    formFieldLabel: "text-xs font-medium text-foreground",
    // A style object, not classes: Clerk applies it with its own specificity, so its input
    // padding and line height can no longer shrink the field below 36px. 16px text, or iOS zooms into the field.
    formFieldInput: {
      boxSizing: "border-box",
      height: "2.25rem",
      minHeight: "2.25rem",
      paddingBlock: 0,
      paddingInline: "0.625rem",
      borderRadius: "var(--radius-md)",
      border: "1px solid var(--contrast-input)",
      backgroundColor: "var(--card)",
      color: "var(--contrast-foreground)",
      fontSize: "1rem",
      lineHeight: 1.5,
      boxShadow: "none",
      "&:focus": { borderColor: "var(--ring)", boxShadow: "none" },
    },
    otpCodeFieldInput: "border border-input bg-card text-foreground",
    formButtonPrimary:
      "h-9 rounded-md border-primary bg-primary bg-none text-sm font-medium text-primary-foreground shadow-none hover:bg-accent-deep focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
    formFieldAction: linkElement,
    formResendCodeLink: linkElement,
    identityPreview: "min-w-0",
    identityPreviewText: "min-w-0 truncate",
    identityPreviewEditButton: linkElement,
    alternativeMethodsBlockButton:
      "h-9 rounded-md border border-border bg-card text-foreground shadow-none",
    backLink: linkElement,
    footer: "mt-0 bg-transparent bg-none p-0 [&>*]:px-0",
    footerAction: "justify-start px-0 py-0",
    footerActionText: "text-ui-sm text-muted-foreground",
    footerActionLink: `text-ui-sm ${linkElement}`,
    lastAuthenticationStrategyBadge: "hidden",
    buttonArrowIcon: "hidden",
    formFieldErrorText: { color: "var(--error-foreground)" },
    formFieldWarningText: { color: "var(--warning-foreground)" },
    formFieldSuccessText: { color: "var(--success-foreground)" },
    otpCodeFieldErrorText: { color: "var(--error-foreground)" },
    otpCodeFieldSuccessText: { color: "var(--success-foreground)" },
  },
} satisfies NonNullable<ClerkProviderProps["appearance"]>;

const TO_CONTINUE = "to continue to Tinkjam";
// The one line of what Tinkjam is, under every first step.
const VALUE = "Your team and your agents on one board, on every device.";
// The form makes an account for an email it does not know, so this is the way to sign up.
const NEW_HERE = "New here? Use the same form to create your account.";

/**
 * Clerk names the product with its dashboard's application name; every line that would show it
 * says Tinkjam instead.
 */
export const clerkLocalization = {
  signIn: {
    start: {
      title: "Sign in",
      subtitle: NEW_HERE,
      titleCombined: "Sign in",
      subtitleCombined: NEW_HERE,
      actionText: "New here?",
      actionLink: "Create an account",
    },
    password: { subtitle: TO_CONTINUE },
    passkey: { subtitle: TO_CONTINUE },
    emailCode: { subtitle: TO_CONTINUE },
    emailLink: { subtitle: TO_CONTINUE },
    phoneCode: { subtitle: TO_CONTINUE },
    emailCodeMfa: { subtitle: TO_CONTINUE },
    emailLinkMfa: { subtitle: TO_CONTINUE },
    phoneCodeMfa: { subtitle: TO_CONTINUE },
    backupCodeMfa: { subtitle: TO_CONTINUE },
    passkeyMfa: { subtitle: TO_CONTINUE },
  },
  signUp: {
    start: {
      title: "Create an account",
      titleCombined: "Create an account",
      subtitle: VALUE,
      subtitleCombined: VALUE,
      actionText: "Have an account?",
      actionLink: "Sign in",
    },
    emailCode: { subtitle: TO_CONTINUE },
    emailLink: { subtitle: TO_CONTINUE },
    phoneCode: { subtitle: TO_CONTINUE },
    continue: { subtitle: TO_CONTINUE },
  },
} satisfies NonNullable<ClerkProviderProps["localization"]>;
