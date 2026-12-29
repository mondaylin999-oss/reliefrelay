import { triageOpenNeeds } from "./triage.js";
import { matchNeeds } from "./match.js";
import { buildDispatchPlan, buildGapReport } from "./dispatch.js";
import { writeBriefing } from "./briefing.js";

function refreshStatuses(state) {
  const usable = state.matches.filter((match) => match.status !== "overridden" && match.status !== "rejected");

  for (const need of state.needs) {
    if (need.status === "delivered") continue;
    const covered = usable.filter((match) => match.needId === need.id).reduce((sum, match) => sum + match.quantity, 0);
    const approvedOrDelivered = usable
      .filter((match) => match.needId === need.id && (match.status === "approved" || match.status === "delivered"))
      .reduce((sum, match) => sum + match.quantity, 0);
    if (approvedOrDelivered >= need.quantity) need.status = "matched";
    else if (covered > 0 && need.status === "matched") need.status = "open";
    else if (need.status !== "matched") need.status = "open";
  }

  for (const offer of state.offers) {
    if (offer.status === "delivered") continue;
    const used = usable.filter((match) => match.offerId === offer.id).reduce((sum, match) => sum + match.quantity, 0);
    offer.status = used > 0 ? "allocated" : "available";
  }
}

export async function runPipeline(state) {
  const startedAt = new Date().toISOString();
  const trace = [];

  const triage = triageOpenNeeds(state.needs);
  trace.push({
    step: "triage",
    title: "Triage agent",
    detail: `Scored ${triage.length} open or matched needs. Highest score ${triage[0]?.score ?? 0}.`,
    items: triage.map((row) => ({
      needId: row.needId,
      score: row.score,
      band: row.band,
      reasons: row.reasons,
    })),
  });

  const matching = matchNeeds({
    needs: state.needs,
    offers: state.offers,
    locations: state.locations,
    existingMatches: state.matches,
    triage,
    nowIso: startedAt,
  });
  state.matches = [...matching.kept, ...matching.suggestions];
  trace.push({
    step: "match",
    title: "Matching agent",
    detail: `Kept ${matching.kept.length} approved or delivered matches. Proposed ${matching.suggestions.length} new pairings.`,
    items: matching.steps,
  });

  refreshStatuses(state);

  const dispatch = buildDispatchPlan({
    locations: state.locations,
    needs: state.needs,
    offers: state.offers,
    matches: state.matches,
    triage,
  });
  trace.push({
    step: "dispatch",
    title: "Dispatch agent",
    detail: `Built ${dispatch.routes.length} origin route${dispatch.routes.length === 1 ? "" : "s"}.`,
    items: dispatch.notes,
  });

  const gaps = buildGapReport({
    locations: state.locations,
    needs: state.needs,
    offers: state.offers,
    matches: state.matches,
  });
  trace.push({
    step: "gaps",
    title: "Gap report",
    detail: `${gaps.unmet.length} unmet need line${gaps.unmet.length === 1 ? "" : "s"} and ${gaps.surplus.length} surplus line${gaps.surplus.length === 1 ? "" : "s"}.`,
    items: gaps.unmet.map((row) => `${row.locationName}: ${row.remaining} ${row.unit} ${row.type} still open`),
  });

  const briefing = await writeBriefing({
    scenario: state.scenario,
    triage,
    matches: state.matches,
    gaps,
    dispatch,
  });
  trace.push({
    step: "briefing",
    title: briefing.llmUsed ? "Briefing agent (LLM)" : "Briefing agent (rule-based)",
    detail: briefing.llmUsed
      ? `Wrote a coordinator briefing with ${briefing.provider}. Matching itself stayed rule-based.`
      : briefing.llmError
        ? `LLM unavailable (${briefing.llmError}). Used the offline template briefing.`
        : "No API key set. Used the offline template briefing.",
    items: [briefing.summary],
  });

  const run = {
    id: `run-${Date.now().toString(36)}`,
    startedAt,
    finishedAt: new Date().toISOString(),
    mode: briefing.mode,
    provider: briefing.provider,
    llmUsed: briefing.llmUsed,
    llmError: briefing.llmError ?? null,
    summary: briefing.summary,
    triage,
    dispatch,
    gaps,
    trace,
  };
  state.runs = [run, ...(state.runs || [])].slice(0, 12);
  return run;
}

export { refreshStatuses };
