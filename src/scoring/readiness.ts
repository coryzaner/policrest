export type ControlStatus = "Implemented" | "Partially implemented" | "Not implemented";

export interface ScoreControl {
  id: string;
  title?: string;
  status: ControlStatus | string;
  tests?: { result?: string }[];
  evidence?: { status?: string }[];
  last_test?: string;
  maps?: Record<string, string[]>;
  checks?: CheckResult[];
}

export interface CheckResult {
  status: string;
  controls?: string[];
  check_id?: string;
}

const WEIGHT: Record<string, number> = {
  Implemented: 1,
  "Partially implemented": 0.5,
  "Not implemented": 0,
};

export function controlGaps(control: ScoreControl, checks: CheckResult[] = []): string[] {
  const issues: string[] = [];
  if (control.status !== "Implemented") issues.push(String(control.status));
  const evidence = control.evidence ?? [];
  if (!evidence.length) issues.push("No evidence");
  else if (evidence.every((item) => item.status === "Expired")) issues.push("Evidence expired");
  const last = control.tests?.[0]?.result ?? control.last_test;
  if (last === "Fail") issues.push("Failed test");
  if (last === "Exception") issues.push("Open exception");
  const observed = checks.length ? checks : (control.checks ?? []);
  if (observed.some((check) => check.status === "fail")) issues.push("Failing check");
  return issues;
}

export function readinessPercent(controls: ScoreControl[], checksFor: (id: string) => CheckResult[] = () => []): number {
  if (!controls.length) return 0;
  const ready = controls.filter((control) => controlGaps(control, checksFor(control.id)).length === 0).length;
  return Math.round((ready / controls.length) * 100);
}

export function readinessLabel(percent: number): "Ready" | "Nearly ready" | "Significant gaps" | "Not ready" {
  if (percent >= 90) return "Ready";
  if (percent >= 75) return "Nearly ready";
  if (percent >= 50) return "Significant gaps";
  return "Not ready";
}

export function frameworkScores(
  controls: ScoreControl[],
  frameworks: { id: string; name: string }[],
  checksFor: (id: string) => CheckResult[] = () => [],
) {
  return frameworks.map((framework) => {
    const mapped = controls.filter((control) => control.maps?.[framework.id]?.length);
    const readiness_percent = readinessPercent(mapped, checksFor);
    return {
      framework: framework.name,
      readiness_percent,
      commentary: `${mapped.filter((control) => controlGaps(control, checksFor(control.id)).length === 0).length} of ${mapped.length} mapped controls are audit-ready.`,
    };
  });
}

export function checksForControl(controlId: string, checks: CheckResult[] = []): CheckResult[] {
  return checks.filter((check) => check.controls?.includes(controlId));
}

export function applyDeterministicGapScores<T extends {
  audit_readiness?: string;
  frameworks?: { framework: string; readiness_percent: number; commentary?: string }[];
}>(result: T, controls: ScoreControl[], frameworks: { id: string; name: string }[], checks: CheckResult[] = []): T {
  const checksFor = (id: string) => {
    const control = controls.find((item) => item.id === id);
    const attached = control?.checks ?? [];
    return [...attached, ...checksForControl(id, checks)];
  };
  const scores = frameworkScores(controls, frameworks, checksFor);
  const average = scores.length ? Math.round(scores.reduce((sum, row) => sum + row.readiness_percent, 0) / scores.length) : readinessPercent(controls, checksFor);
  return {
    ...result,
    audit_readiness: readinessLabel(average),
    frameworks: scores.map((row) => ({
      framework: row.framework,
      readiness_percent: row.readiness_percent,
      commentary: result.frameworks?.find((item) => item.framework === row.framework)?.commentary ?? row.commentary,
    })),
  };
}
