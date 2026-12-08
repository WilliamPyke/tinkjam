import type { BoardToolsPlacement, ClientSettings, EnvironmentId } from "@t3tools/contracts";
import { EMBER_THEME, GROVE_THEME, IRIS_THEME, OCEAN_THEME } from "@t3tools/shared/themePalettes";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronRightIcon,
  LaptopIcon,
  MonitorIcon,
  MoonIcon,
  PlusIcon,
  SunIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";

import { requestConfirmDialog } from "~/confirmDialog";
import {
  boardAccountsEnabled,
  readBoardAccountProfile,
  useBoardAccount,
} from "~/guest/boardAccount";
import { useCustomThemes } from "~/hooks/useCustomThemes";
import { useEnvironmentThemeDefinitions } from "~/hooks/useEnvironmentTheme";
import { updateClientSettings, useClientSettings } from "~/hooks/useSettings";
import { useTheme } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { setShellMode } from "~/shellMode";
import {
  getThemeDefinition,
  getThemeModes,
  type ThemeAppearance,
  type ThemeDefinition,
  type ThemePreferenceMode,
} from "~/themePalette";

import { notifyThemeSaveFailure } from "../CommandPaletteThemeItems";
import { useT3ConnectAuthPrompt } from "../clerk/useT3ConnectAuthPrompt";
import { openConnectComputer } from "../ConnectComputerDialog";
import type { BringAgentComputer } from "../guest/bringAgent.logic";
import { ComputersLoading, ComputersNotLoaded } from "../guest/ComputerRow";
import {
  COMPUTER_STATUS_TONE,
  canRetryComputer,
  computerStatusLine,
  useRemoveComputer,
  useYourComputers,
} from "../guest/yourComputers";
import { useClerk } from "../clerk/clerkHooks";
import { PageTopBar } from "../PageTopBar";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { ConnectionTimingsSwitch } from "./ConnectionTimingsSwitch";
import { TEXT_SIZE_OPTIONS, TEXT_SIZE_PRESETS, textSizePresetOf } from "./SettingsPanels.logic";
import { useThemeEditorStore } from "./themeEditorStore";
import {
  STANDARD_THEME_CARDS,
  type ThemeCardDefinition,
  getThemeCardDefinition,
  previewColorsOf,
} from "./ThemePreviewCircles";
import { ThemeWireframe } from "./ThemeWireframe";

type SectionId = "appearance" | "computers" | "account" | "advanced";

const sectionDomId = (id: SectionId) => `simple-settings-${id}`;

/**
 * Settings in Simple mode, as a page beside the sidebar: who you are and how Tinkjam looks on
 * one side, the computers your agents run on and the way to everything else on the other.
 */
export function SimpleSettingsPage() {
  const accounts = boardAccountsEnabled();
  return (
    <SidebarInset
      {...workspaceAreaProps("settings", 1, "Settings")}
      role="main"
      className="flex h-dvh min-h-0 flex-col overflow-hidden"
      data-simple-settings
    >
      <PageTopBar title="Settings" meta="Saved as you change them" />
      <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <div className="@container mx-auto w-full max-w-300 px-4 pt-6 pb-10 pb-safe sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 gap-x-16 gap-y-9 @4xl:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-9">
              {accounts ? <AccountSection /> : null}
              <AppearanceSection />
            </div>
            <div className="flex min-w-0 flex-col gap-9">
              <ComputersSection />
              <AdvancedSection />
              <SettingsFoot />
            </div>
          </div>
        </div>
      </div>
    </SidebarInset>
  );
}

/** A group of settings under a quiet heading, with an optional action beside it. */
function Section({
  id,
  title,
  action,
  children,
}: {
  readonly id: SectionId;
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section
      id={sectionDomId(id)}
      aria-labelledby={`${sectionDomId(id)}-title`}
      className="flex scroll-mt-6 flex-col gap-3"
    >
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-3">
        <h2 id={`${sectionDomId(id)}-title`} className="text-xs font-medium text-body">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One setting on a line: what it is, and its control at the end, over a hairline. */
function Row({
  label,
  hint,
  children,
}: {
  readonly label: string;
  readonly hint?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-rule py-3.5">
      <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
        <h3 className="text-ui-sm font-medium text-foreground">{label}</h3>
        {hint === undefined ? null : <p className="text-xs text-pretty text-quiet">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function FieldLabel({ children }: { readonly children: ReactNode }) {
  return <h3 className="text-ui-sm font-medium text-foreground">{children}</h3>;
}

/** Under everything else: which Tinkjam this is, its news, and the way out. */
function SettingsFoot() {
  const account = useBoardAccount();
  const clerk = useClerk();
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
      <p className="me-auto font-mono text-2xs text-faint">Tinkjam</p>
      <Button size="xs" variant="ghost" render={<Link to="/whats-new" />} data-settings-whats-new>
        What's new
      </Button>
      {account.status === "signed-in" ? (
        <Button size="xs" variant="ghost" onClick={() => void clerk?.signOut()}>
          Sign out
        </Button>
      ) : null}
    </div>
  );
}

const APPEARANCE: ReadonlyArray<{
  readonly mode: ThemePreferenceMode;
  readonly label: string;
  readonly icon: LucideIcon;
}> = [
  { mode: "light", label: "Light", icon: SunIcon },
  { mode: "dark", label: "Dark", icon: MoonIcon },
  { mode: "system", label: "System", icon: MonitorIcon },
];

// The product's own themes, in the order the design shows them.
const TINKJAM_THEMES: ReadonlyArray<ThemeDefinition> = [
  GROVE_THEME,
  OCEAN_THEME,
  EMBER_THEME,
  IRIS_THEME,
];

/** One theme card per id, the standard one first, then built-in, published, and your own. */
function useThemeChoices() {
  const customThemes = useCustomThemes();
  const environmentThemes = useEnvironmentThemeDefinitions();
  const seen = new Set<string>();
  const choices: Array<{ readonly id: string | null; readonly card: ThemeCardDefinition }> =
    STANDARD_THEME_CARDS.map((card) => ({ id: null, card }));
  for (const definition of [...TINKJAM_THEMES, ...environmentThemes, ...customThemes]) {
    if (seen.has(definition.id)) continue;
    seen.add(definition.id);
    choices.push({ id: definition.id, card: getThemeCardDefinition(definition) });
  }
  return choices;
}

function AppearanceSection() {
  const {
    theme,
    themeHalves,
    resolvedTheme,
    appearanceMode,
    setAppearanceMode,
    setTheme,
    setThemeHalf,
  } = useTheme();
  const openThemeEditor = useThemeEditorStore((store) => store.openThemeEditor);
  const choices = useThemeChoices();
  const baseId = getThemeDefinition(theme)?.id ?? null;
  const ownerOf = (appearance: ThemeAppearance) => themeHalves?.[appearance] ?? baseId;
  const current = ownerOf(resolvedTheme);

  const pick = (id: string | null) => {
    if (id === null) {
      if (!setTheme(appearanceMode)) notifyThemeSaveFailure();
      return;
    }
    const definition = getThemeDefinition(id);
    const modes = definition === null ? [] : getThemeModes(definition);
    const saved = modes.length === 1 ? setThemeHalf(modes[0]!, id) : setTheme(id);
    if (!saved) notifyThemeSaveFailure();
  };

  return (
    <Section id="appearance" title="Appearance">
      <div className="flex flex-col">
        <Row label="Light or dark">
          <ToggleGroup
            aria-label="Light or dark"
            value={[appearanceMode]}
            onValueChange={(next) => {
              const picked = APPEARANCE.find((option) => option.mode === next[0]);
              if (picked !== undefined && !setAppearanceMode(picked.mode)) {
                notifyThemeSaveFailure();
              }
            }}
            data-simple-appearance
          >
            {APPEARANCE.map((option) => (
              <Toggle key={option.mode} value={option.mode}>
                {option.label}
              </Toggle>
            ))}
          </ToggleGroup>
        </Row>
      </div>

      <div className="flex flex-col gap-3">
        <FieldLabel>Theme</FieldLabel>
        <div
          role="radiogroup"
          aria-label="Theme"
          className="grid grid-cols-2 gap-2.5 @md:grid-cols-3"
          data-simple-theme-picker
        >
          {choices.map(({ id, card }) => {
            const active = current === id;
            const colors = previewColorsOf(card, resolvedTheme) ?? card.previews[0]!.colors;
            const only = card.previews.length === 1 ? card.previews[0]!.mode : null;
            return (
              <button
                key={id ?? "standard"}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => pick(id)}
                className={cn(
                  "flex min-w-0 cursor-pointer flex-col gap-2 rounded-lg bg-card p-2 text-start ring-1 ring-inset outline-none transition-[box-shadow,background-color] hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "ring-2 ring-primary" : "ring-rule hover:ring-input",
                )}
              >
                <ThemeWireframe className="h-16 rounded-md" panes={[{ colors }]} />
                <span className="flex min-w-0 items-baseline gap-1.5 px-0.5">
                  <span className="truncate text-xs font-medium text-foreground">{card.label}</span>
                  {only === null ? null : (
                    <span className="shrink-0 font-mono text-3xs text-faint">
                      {only === "light" ? "Light only" : "Dark only"}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() =>
              openThemeEditor({
                editingThemeId: null,
                seedThemeId: current,
                seedName: null,
                initialAppearance: resolvedTheme,
              })
            }
            className="flex min-h-24 min-w-0 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg text-xs font-medium text-body ring-1 ring-inset ring-rule outline-none transition-[box-shadow,background-color] hover:bg-card hover:text-foreground hover:ring-input focus-visible:ring-2 focus-visible:ring-ring"
            data-simple-theme-create
          >
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-md bg-card ring-1 ring-inset ring-rule"
            >
              <PlusIcon className="size-3.5" />
            </span>
            Make your own
          </button>
        </div>
        <div>
          <Button
            size="sm"
            variant="ghost-muted"
            render={<Link to="/settings/appearance" />}
            data-simple-theme-more
          >
            All theme options
            <ChevronRightIcon aria-hidden />
          </Button>
        </div>
      </div>

      <div className="flex flex-col border-t border-rule">
        <TextSizeRow />
        <BoardToolsRow />
      </div>
    </Section>
  );
}

const selectFontSizes = (settings: ClientSettings) => ({
  fontSizeInterface: settings.fontSizeInterface,
  fontSizePrompt: settings.fontSizePrompt,
  fontSizeCode: settings.fontSizeCode,
  fontSizeTerminal: settings.fontSizeTerminal,
});

const BOARD_TOOLS: ReadonlyArray<{ readonly value: BoardToolsPlacement; readonly label: string }> =
  [
    { value: "left", label: "Left" },
    { value: "bottom", label: "Bottom" },
  ];

function BoardToolsRow() {
  const placement = useClientSettings((settings) => settings.boardToolsPlacement);
  return (
    <Row label="Tools on a board">
      <ToggleGroup
        aria-label="Where a board's tools sit"
        value={[placement]}
        onValueChange={(next) => {
          const picked = BOARD_TOOLS.find((option) => option.value === next[0]);
          if (picked !== undefined) {
            void updateClientSettings({ boardToolsPlacement: picked.value });
          }
        }}
        data-board-tools-placement
      >
        {BOARD_TOOLS.map((option) => (
          <Toggle key={option.value} value={option.value}>
            {option.label}
          </Toggle>
        ))}
      </ToggleGroup>
    </Row>
  );
}

function TextSizeRow() {
  const preset = textSizePresetOf(useClientSettings(selectFontSizes));
  return (
    <Row
      label="Text size"
      hint={
        preset === null
          ? "Using custom sizes from Advanced settings. Pick one to replace them."
          : undefined
      }
    >
      <ToggleGroup
        aria-label="Text size"
        value={preset === null ? [] : [preset]}
        onValueChange={(next) => {
          const picked = TEXT_SIZE_OPTIONS.find((option) => option.preset === next[0]);
          if (picked !== undefined) void updateClientSettings(TEXT_SIZE_PRESETS[picked.preset]);
        }}
      >
        {TEXT_SIZE_OPTIONS.map((option) => (
          <Toggle key={option.preset} value={option.preset}>
            {option.label}
          </Toggle>
        ))}
      </ToggleGroup>
    </Row>
  );
}

function ComputersSection() {
  // The account's computers too, so one this browser never opened can still be removed.
  const list = useYourComputers({ active: true, pollEveryMs: null });
  const removeComputer = useRemoveComputer();
  const [removing, setRemoving] = useState<EnvironmentId | null>(null);
  const [retrying, setRetrying] = useState<EnvironmentId | null>(null);
  const remove = async (computer: BringAgentComputer) => {
    const question = removeComputer.question(computer.name);
    const confirmed =
      (await requestConfirmDialog(question, { variant: "destructive" })) ??
      window.confirm(question);
    if (!confirmed) return;
    setRemoving(computer.environmentId);
    const failed = await removeComputer.remove(computer);
    setRemoving(null);
    if (failed !== null) {
      toastManager.add({
        type: "error",
        title: `Could not remove ${computer.name}`,
        description: failed,
      });
    }
  };
  const retry = async (computer: BringAgentComputer) => {
    setRetrying(computer.environmentId);
    await list.retry(computer);
    setRetrying(null);
  };
  const empty = list.computers.length === 0 && !list.loading && !list.failed;
  return (
    <Section
      id="computers"
      title="Your computers"
      action={
        <Button size="ui-sm" variant="outline" onClick={openConnectComputer}>
          Connect a computer
        </Button>
      }
    >
      {list.computers.length > 0 ? (
        <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-xl bg-card ring-1 ring-inset ring-rule">
          {list.computers.map((computer) => {
            const thisComputer = list.primaryIds.has(computer.environmentId);
            const status = computerStatusLine(computer);
            return (
              <li
                key={computer.environmentId}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5"
                data-computer={computer.status}
              >
                <LaptopIcon aria-hidden className="size-3.5 shrink-0 text-faint" />
                <span className="min-w-40 flex-1">
                  <span className="block text-ui-sm font-medium wrap-anywhere">
                    {computer.name}
                  </span>
                  <span
                    className={cn(
                      "block text-xs text-pretty",
                      COMPUTER_STATUS_TONE[computer.status],
                    )}
                  >
                    {thisComputer ? `This computer · ${status}` : status}
                  </span>
                </span>
                <span className="ms-auto flex shrink-0 items-center gap-1.5">
                  {canRetryComputer(computer) ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={retrying !== null}
                      onClick={() => void retry(computer)}
                      data-retry-computer
                    >
                      {retrying === computer.environmentId ? "Checking…" : "Try again"}
                    </Button>
                  ) : null}
                  {thisComputer ? null : (
                    <Button
                      size="sm"
                      variant="destructive-outline"
                      disabled={removing !== null}
                      onClick={() => void remove(computer)}
                      aria-label={`Remove ${computer.name}`}
                      data-remove-computer
                    >
                      {removing === computer.environmentId ? "Removing…" : "Remove"}
                    </Button>
                  )}
                </span>
                <ConnectionTimingsSwitch
                  environmentId={computer.environmentId}
                  computerName={computer.name}
                />
              </li>
            );
          })}
        </ul>
      ) : null}
      {list.loading && list.computers.length === 0 ? <ComputersLoading /> : null}
      {list.failed ? <ComputersNotLoaded onRetry={list.refresh} /> : null}
      {empty ? (
        <p className="text-ui-sm text-pretty text-muted-foreground" data-no-computers>
          No computer connected yet. Connect one to use its agents, such as Claude Code or Codex, on
          your boards.
        </p>
      ) : null}
      {list.computers.length > 0 ? (
        <p className="text-xs text-quiet">Your agents run on these. Nobody else can start them.</p>
      ) : null}
    </Section>
  );
}

function AccountSection() {
  const account = useBoardAccount();
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  const signedIn = account.status === "signed-in";
  const name = signedIn ? (account.name ?? "No name yet") : "Not signed in";
  const imageUrl = signedIn ? readBoardAccountProfile()?.imageUrl : undefined;
  return (
    <Section id="account" title="Account">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 rounded-xl bg-card p-3 ring-1 ring-inset ring-rule">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-panel text-xs font-medium text-body"
        >
          {imageUrl ? (
            <img src={imageUrl} alt="" className="size-full object-cover" />
          ) : signedIn ? (
            initialOf(name)
          ) : (
            <UserRoundIcon className="size-4" />
          )}
        </span>
        <span className="flex min-w-40 flex-1 flex-col gap-0.5">
          <span className="text-ui-sm font-medium wrap-anywhere text-foreground">{name}</span>
          <span
            className={cn(
              "wrap-anywhere text-faint",
              signedIn && account.email ? "font-mono text-2xs" : "text-xs",
            )}
          >
            {signedIn
              ? account.email || "Your name, picture and sign-in"
              : "Sign in to see your boards on every device."}
          </span>
        </span>
        {signedIn ? (
          <Button size="ui-sm" variant="outline" render={<Link to="/account" />}>
            Name, picture and sign-in
          </Button>
        ) : (
          <Button size="ui-sm" onClick={openAuthPrompt} disabled={account.status === "loading"}>
            Sign in
          </Button>
        )}
      </div>
    </Section>
  );
}

const initialOf = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? "?";

function AdvancedSection() {
  const navigate = useNavigate();
  return (
    <Section id="advanced" title="Advanced">
      <div className="flex flex-col border-t border-rule">
        <Row
          label="Advanced mode"
          hint="For developers. Adds projects and code changes beside your boards and chats."
        >
          <Switch
            aria-label="Advanced mode"
            checked={false}
            onCheckedChange={(checked) => {
              if (!checked) return;
              setShellMode("advanced");
              void navigate({ to: "/settings/general", replace: true });
            }}
          />
        </Row>
        <Row label="Advanced settings" hint="Every setting, without switching modes.">
          <Button
            size="ui-sm"
            variant="ghost"
            render={<Link to="/settings/general" />}
            data-advanced-settings
          >
            Open
          </Button>
        </Row>
      </div>
    </Section>
  );
}
