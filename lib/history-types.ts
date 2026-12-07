import type { Mode, VisibilityHeadline } from "./types";

export type HistoryEntry = {
  handle: string;
  checkedAt: string;
  headline: VisibilityHeadline;
  score: number;
  mode: Mode;
};
