import OK_SVG from "../assets/flags/ok.svg?raw";
import OUTSTANDING_PROJECT_SVG from "../assets/flags/outstanding-project.svg?raw";
import EMPTY_WORK_SVG from "../assets/flags/empty-work.svg?raw";
import INCOMPLETE_WORK_SVG from "../assets/flags/incomplete-work.svg?raw";
import INVALID_COMPILATION_SVG from "../assets/flags/invalid-compilation.svg?raw";
import NORME_SVG from "../assets/flags/norme.svg?raw";
import CHEAT_SVG from "../assets/flags/cheat.svg?raw";
import CRASH_SVG from "../assets/flags/crash.svg?raw";
import CONCERNING_SITUATION_SVG from "../assets/flags/concerning-situation.svg?raw";
import LEAKS_SVG from "../assets/flags/leaks.svg?raw";
import FORBIDDEN_FUNCTION_SVG from "../assets/flags/forbidden-function.svg?raw";
import CANT_SUPPORT_EXPLAIN_CODE_SVG from "../assets/flags/cant-support-explain-code.svg?raw";
import TRIANGLE_EXCLAMATION_SVG from "../assets/triangle-exclamation.svg?raw";

export interface ProjectFlag {
  id: number | null;
  name: string;
  positive: boolean;
}

const FLAG_ICONS: Record<number, string> = {
  1: OK_SVG,
  9: OUTSTANDING_PROJECT_SVG,
  2: EMPTY_WORK_SVG,
  3: INCOMPLETE_WORK_SVG,
  5: INVALID_COMPILATION_SVG,
  6: NORME_SVG,
  7: CHEAT_SVG,
  8: CRASH_SVG,
  11: CONCERNING_SITUATION_SVG,
  12: LEAKS_SVG,
  13: FORBIDDEN_FUNCTION_SVG,
  14: CANT_SUPPORT_EXPLAIN_CODE_SVG,
};

const FLAG_NAMES: Record<number, string> = {
  1: "Ok",
  9: "Outstanding project",
  2: "Empty work",
  3: "Incomplete work",
  5: "Invalid compilation",
  6: "Norme",
  7: "Cheat",
  8: "Crash",
  11: "Concerning situation",
  12: "Leaks",
  13: "Forbidden function",
  14: "Can't support / explain code",
};

const POSITIVE_FLAG_IDS = new Set([1, 9]);

export function flagIcon(flag: ProjectFlag | null): string {
  if (flag?.id != null && FLAG_ICONS[flag.id]) return FLAG_ICONS[flag.id];
  if (flag?.positive) return OK_SVG;
  return TRIANGLE_EXCLAMATION_SVG;
}

export function flagTone(flag: ProjectFlag | null): "success" | "error" {
  if (flag?.id != null && FLAG_ICONS[flag.id]) {
    return POSITIVE_FLAG_IDS.has(flag.id) ? "success" : "error";
  }
  return flag?.positive ? "success" : "error";
}

export function flagTitle(flag: ProjectFlag | null): string {
  if (!flag) return "";
  return flag.name || (flag.id != null ? FLAG_NAMES[flag.id] : "") || "Flag";
}
