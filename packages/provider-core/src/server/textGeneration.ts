import type {
  OwnSuggestionItem,
  BranchNamingOptions,
  ChatAttachment,
  ModelSelection,
  PullRequestReviewGuide,
  ScribeLiveNote,
  TextGenerationError,
} from "@t3tools/contracts";
import type * as Effect from "effect/Effect";

import type { TextGenerationPolicy } from "./textGenerationPolicy.ts";
import type { ThreadTitleForkSource } from "./textGenerationPrompts.ts";

export interface CommitMessageGenerationInput {
  cwd: string;
  branch: string | null;
  stagedSummary: string;
  stagedPatch: string;
  includeBranch?: boolean;
  policy?: TextGenerationPolicy | undefined;
  modelSelection: ModelSelection;
}

export interface CommitMessageGenerationResult {
  subject: string;
  body: string;
  branch?: string | undefined;
}

export interface PrContentGenerationInput {
  cwd: string;
  baseBranch: string;
  headBranch: string;
  commitSummary: string;
  diffSummary: string;
  diffPatch: string;
  changeRequestTemplate?: string | undefined;
  threadContext?: string | undefined;
  policy?: TextGenerationPolicy | undefined;
  modelSelection: ModelSelection;
}

export interface PrContentGenerationResult {
  title: string;
  body: string;
}

export interface BranchNameGenerationInput {
  naming?: BranchNamingOptions | undefined;
  cwd: string;
  message: string;
  attachments?: ReadonlyArray<ChatAttachment> | undefined;
  modelSelection: ModelSelection;
}

export interface BranchNameGenerationResult {
  branch: string;
}

export interface ThreadTitleGenerationInput {
  linkedContext?: string | undefined;
  cwd: string;
  message: string;
  previousTitle?: string | undefined;
  forkSource?: ThreadTitleForkSource | undefined;
  attachments?: ReadonlyArray<ChatAttachment> | undefined;
  instructions?: string | undefined;
  modelSelection: ModelSelection;
}

export interface ThreadTitleGenerationResult {
  title: string;
  needsRefinement?: boolean | undefined;
}

export interface ReviewGuideStackLayer {
  readonly number: number;
  readonly title: string | null;
  readonly headSha: string | null;
  readonly state: "open" | "closed" | "merged";
}

export interface ReviewGuideGenerationInput {
  cwd: string;
  number: number;
  title: string;
  description: string;
  baseBranch: string;
  baseCommit: string;
  settledReview: string;
  instructions?: string | undefined;
  stack?: ReadonlyArray<ReviewGuideStackLayer> | undefined;
  modelSelection: ModelSelection;
}

export type ReviewGuideGenerationResult = Omit<
  PullRequestReviewGuide,
  "headSha" | "generatedAt" | "modelSelection"
>;

export interface TranscriptionPostProcessingInput {
  cwd: string;
  prompt: string;
  modelSelection: ModelSelection;
}

export interface TranscriptionPostProcessingResult {
  transcription: string;
}

export interface SuggestionsGenerationInput {
  /** An empty directory: the run reads nothing but its prompt. */
  cwd: string;
  /** One person's own writing, and nothing else. */
  items: ReadonlyArray<OwnSuggestionItem>;
  /** Suggestions that person already added or dismissed. */
  handled: ReadonlyArray<string>;
  modelSelection: ModelSelection;
}

/** As the model wrote it. `ownSuggestionsOfReply` decides what of it may be shown. */
export interface SuggestionsGenerationResult {
  suggestions: ReadonlyArray<{
    readonly kind: string;
    readonly text: string;
    readonly why: string;
    readonly about: ReadonlyArray<string>;
  }>;
}

export interface LiveNotesGenerationInput {
  /** An empty directory: the run reads nothing but its prompt. */
  cwd: string;
  /** The call's title, from Scribe. */
  title: string;
  /** The cards live notes wrote that nobody changed since, and no others. */
  notes: ReadonlyArray<ScribeLiveNote>;
  /** What was said since the last update, from the person's own recording. */
  transcript: string;
  /** The call ended: this is the last update. */
  final: boolean;
  /** Also find requests for the board made in the call. */
  requests?: boolean;
  /** Who was in the call, as the person's Scribe lists them. */
  participants?: ReadonlyArray<string>;
  /** The note-taker's own name on the board. */
  noteTaker?: string;
  modelSelection: ModelSelection;
}

/**
 * As the model wrote it. `liveNotesOfReply` decides what of it goes on the board, and
 * `callRequestsOfReply` which requests the transcript bears out.
 */
export interface LiveNotesGenerationResult {
  notes: ReadonlyArray<{ readonly id: string; readonly kind: string; readonly text: string }>;
  requests?: ReadonlyArray<{
    readonly speaker: string;
    readonly quote: string;
    readonly ask: string;
  }>;
}

export interface ProviderTextGeneration {
  /**
   * Keeps a section of notes from a call's transcript. It must change nothing, so only a driver
   * whose run starts with every tool off has it, as `generateSuggestions`.
   */
  readonly generateLiveNotes?: (
    input: LiveNotesGenerationInput,
  ) => Effect.Effect<LiveNotesGenerationResult, TextGenerationError>;

  /**
   * Suggests what one person could do next from their own writing. It must change nothing, so
   * only a driver whose run starts with every tool off has it; on any other it is absent.
   */
  readonly generateSuggestions?: (
    input: SuggestionsGenerationInput,
  ) => Effect.Effect<SuggestionsGenerationResult, TextGenerationError>;

  readonly generateTranscriptionPostProcessing: (
    input: TranscriptionPostProcessingInput,
  ) => Effect.Effect<TranscriptionPostProcessingResult, TextGenerationError>;

  readonly generateCommitMessage: (
    input: CommitMessageGenerationInput,
  ) => Effect.Effect<CommitMessageGenerationResult, TextGenerationError>;

  readonly generatePrContent: (
    input: PrContentGenerationInput,
  ) => Effect.Effect<PrContentGenerationResult, TextGenerationError>;

  readonly generateBranchName: (
    input: BranchNameGenerationInput,
  ) => Effect.Effect<BranchNameGenerationResult, TextGenerationError>;

  readonly generateThreadTitle: (
    input: ThreadTitleGenerationInput,
  ) => Effect.Effect<ThreadTitleGenerationResult, TextGenerationError>;

  readonly generateReviewGuide: (
    input: ReviewGuideGenerationInput,
  ) => Effect.Effect<ReviewGuideGenerationResult, TextGenerationError>;
}
