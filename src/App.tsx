import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  approveMatch,
  deliverMatch,
  getState,
  overrideMatch,
  postNeed,
  postOffer,
  resetDrill,
  runAgents,
} from "./api";
import type { AppState, Location, Match, Need, Offer, ReliefType, Urgency } from "./types";

const TYPES: ReliefType[] = ["food", "water", "medicine", "shelter", "transport"];
const URGENCIES: Urgency[] = ["critical", "high", "medium", "low"];
const TYPE_LABEL: Record<ReliefType, string> = {
  food: "Food",
  water: "Water",
  medicine: "Medicine",
  shelter: "Shelter",
  transport: "Transport",
};

const MAP_LABELS: Record<string, { text: string; dx: number; dy: number; anchor: "start" | "middle" | "end" }> = {
  "hlaing-hub": { text: "Hlaing Hub", dx: 0, dy: 7.1, anchor: "middle" },
  "insein-camp": { text: "Insein Camp", dx: 4.6, dy: -1.8, anchor: "start" },
  "mayangone-school": { text: "Mayangone", dx: 4.6, dy: 1.4, anchor: "start" },
  "kamayut-clinic": { text: "Kamayut", dx: -4.6, dy: 1.2, anchor: "end" },
  "ahlone-ferry": { text: "Ahlone Ferry", dx: 4.6, dy: 1.4, anchor: "start" },
  "okkalapa-ward": { text: "N. Okkalapa", dx: -4.6, dy: 1.4, anchor: "end" },
};

function locationName(locations: Location[], id: string) {
  return locations.find((location) => location.id === id)?.name ?? id;
}

function remainingOffer(offer: Offer, matches: Match[]) {
  const used = matches
    .filter((match) => match.offerId === offer.id && match.status !== "overridden" && match.status !== "rejected")
    .reduce((sum, match) => sum + match.quantity, 0);
  return Math.max(0, offer.quantity - used);
}

function displayText(text: string, state: AppState) {
  const replacements = [
    ...state.offers.map((offer) => [offer.id, `${locationName(state.locations, offer.locationId)} ${offer.type} offer`] as const),
    ...state.needs.map((need) => [need.id, `${locationName(state.locations, need.locationId)} ${need.type} need`] as const),
    ...state.locations.map((location) => [location.id, location.name] as const),
  ].sort((a, b) => b[0].length - a[0].length);
  return replacements.reduce((out, [id, label]) => out.split(id).join(label), text);
}

function TypeMark({ type }: { type: ReliefType }) {
  return <span className={`type-mark type-${type}`}>{TYPE_LABEL[type]}</span>;
}

function MapBoard({ state }: { state: AppState }) {
  const unmetByLocation = useMemo(() => {
    const counts = new Map<string, number>();
    for (const need of state.needs) {
      if (need.status === "delivered") continue;
      counts.set(need.locationId, (counts.get(need.locationId) ?? 0) + 1);
    }
    return counts;
  }, [state.needs]);

  return (
    <>
      <svg className="map" viewBox="0 0 100 100" role="img" aria-label="Township drill map">
        <defs>
          <linearGradient id="land" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#d7ece6" />
            <stop offset="100%" stopColor="#b7d4cc" />
          </linearGradient>
        </defs>
        <rect width="100" height="100" fill="#cfe3ee" />
        <path d="M8 70 C 20 40, 30 30, 48 36 S 78 20, 92 42 S 80 88, 50 90 S 10 86, 8 70" fill="url(#land)" />
        <path d="M18 78 C 34 70, 40 58, 52 60 S 70 74, 84 66" fill="none" stroke="#4f8aa3" strokeWidth="1.6" strokeLinecap="round" />
        {state.locations.map((location) => {
          const hot = (unmetByLocation.get(location.id) ?? 0) > 0;
          const label = MAP_LABELS[location.id] ?? { text: location.name, dx: 4.6, dy: 1.2, anchor: "start" as const };
          return (
            <g key={location.id}>
              <circle cx={location.x} cy={location.y} r={hot ? 3.1 : 2.4} fill={hot ? "#c2410c" : "#0f5f59"} />
              <circle cx={location.x} cy={location.y} r={hot ? 4.4 : 3.5} fill="none" stroke={hot ? "#c2410c" : "#0f5f59"} strokeWidth="0.45" opacity="0.45" />
              <text x={location.x + label.dx} y={location.y + label.dy} textAnchor={label.anchor} className="map-label">
                {label.text}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="legend">
        {state.locations.map((location) => {
          const hot = (unmetByLocation.get(location.id) ?? 0) > 0;
          return (
            <li key={location.id}>
              <span className={`dot ${hot ? "hot" : ""}`} aria-hidden="true" />
              {location.name}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function formatTraceItem(item: unknown) {
  if (typeof item === "string") return item;
  if (item && typeof item === "object" && "needId" in item) {
    const row = item as { needId: string; score?: number; band?: string; reasons?: string[] };
    const reasons = row.reasons?.join(" ") ?? "";
    return `${row.needId}: ${row.band ?? "scored"} ${row.score ?? ""}. ${reasons}`.trim();
  }
  return JSON.stringify(item);
}

function NeedRow({ need, locations }: { need: Need; locations: Location[] }) {
  return (
    <article className="row">
      <header>
        <strong>
          {need.quantity} {need.unit} {need.type}
        </strong>
        <span className={`chip ${need.urgency}`}>{need.urgency}</span>
      </header>
      <div className="row-tags">
        <TypeMark type={need.type} />
        <span className={`chip ${need.status}`}>{need.status}</span>
      </div>
      <div className="meta">{locationName(locations, need.locationId)}</div>
      <div className="meta">{need.notes}</div>
    </article>
  );
}

function OfferRow({ offer, locations }: { offer: Offer; locations: Location[] }) {
  return (
    <article className="row">
      <header>
        <strong>
          {offer.quantity} {offer.unit} {offer.type}
        </strong>
        <span className={`chip ${offer.status}`}>{offer.status}</span>
      </header>
      <div className="row-tags">
        <TypeMark type={offer.type} />
      </div>
      <div className="meta">{locationName(locations, offer.locationId)}</div>
      <div className="meta">{offer.notes}</div>
    </article>
  );
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [tab, setTab] = useState<"board" | "post" | "agent" | "gaps">("board");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<"need" | "offer">("need");
  const [form, setForm] = useState({
    type: "water" as ReliefType,
    quantity: 20,
    locationId: "insein-camp",
    urgency: "high" as Urgency,
    contact: "Desk · placeholder",
    notes: "",
  });
  const [overrideFor, setOverrideFor] = useState<string | null>(null);
  const [overrideOffer, setOverrideOffer] = useState("");

  async function load() {
    try {
      setState(await getState());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load state");
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!error) return;
    document.querySelector(".error")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error]);

  async function wrap(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return (
      <main className="app loading-shell">
        <div className="loading-card">
          <div className="brand-mark" aria-hidden="true" />
          <p className="sans">Loading ReliefRelay…</p>
        </div>
        {error && <div className="error">{error}</div>}
      </main>
    );
  }

  const openNeeds = state.needs.filter((need) => need.status !== "delivered").length;
  const suggested = state.matches.filter((match) => match.status === "suggested").length;
  const approved = state.matches.filter((match) => match.status === "approved").length;
  const unmet = state.latestRun ? state.live.gaps.unmet.length : state.needs.filter((need) => need.status === "open").length;

  async function onPost(event: FormEvent) {
    event.preventDefault();
    await wrap(async () => {
      const result =
        kind === "need"
          ? await postNeed(form)
          : await postOffer({
              type: form.type,
              quantity: form.quantity,
              locationId: form.locationId,
              contact: form.contact,
              notes: form.notes,
            });
      setState(result.state);
      setTab("board");
    });
  }

  const visibleMatches = state.matches.filter((match) => match.status !== "overridden" && match.status !== "rejected");

  return (
    <div className="shell">
      <header className="masthead">
        <div className="masthead-inner">
          <div className="brand">
            <div className="brand-lockup">
              <div className="brand-mark" aria-hidden="true" />
              <div>
                <div className="kicker">HackBeyondBorders · Agentic AI</div>
                <h1>ReliefRelay</h1>
              </div>
            </div>
            <p className="scenario-name">{state.scenario.name}</p>
            <p className="lede">{state.scenario.summary}</p>
          </div>
          <div className="actions">
            <button className="btn" disabled={busy} onClick={() => wrap(async () => setState((await runAgents()).state))}>
              Run agent pipeline
            </button>
            <button className="btn secondary" disabled={busy} onClick={() => wrap(async () => setState(await resetDrill()))}>
              Reset drill
            </button>
          </div>
        </div>
      </header>

      <main className="app">
        <div className="banner sans">
          <span className="demo-chip">Fictional drill</span>
          <span>
            {state.scenario.disclaimer} Agent mode: {state.agent.mode}
            {state.agent.provider ? ` (${state.agent.provider})` : " — matching stays offline and rule-based"}.
          </span>
        </div>
        {error && <div className="error">{error}</div>}

        <section className="kpis" aria-label="Board totals">
          <div className="kpi kpi-open">
            <span>Open needs</span>
            <strong>{openNeeds}</strong>
          </div>
          <div className="kpi kpi-suggested">
            <span>Suggested matches</span>
            <strong>{suggested}</strong>
          </div>
          <div className="kpi kpi-approved">
            <span>Approved</span>
            <strong>{approved}</strong>
          </div>
          <div className="kpi kpi-unmet">
            <span>Unmet lines</span>
            <strong>{unmet}</strong>
          </div>
        </section>

        <nav className="tabs" aria-label="ReliefRelay sections">
          {(["board", "post", "agent", "gaps"] as const).map((item) => (
            <button
              key={item}
              className={`tab ${tab === item ? "active" : ""}`}
              aria-pressed={tab === item}
              onClick={() => setTab(item)}
            >
              {item === "board" ? "Coordinator board" : item === "post" ? "Post need or offer" : item === "agent" ? "Agent trace" : "Gaps and dispatch"}
            </button>
          ))}
        </nav>

        {tab === "board" && (
          <section className="grid-2">
            <div className="stack">
              <div className="card">
                <div className="card-head stacked">
                  <h2>Location board</h2>
                  <p className="meta">Rust pins still have undelivered needs. Names are in the key under the map. Approve matches below.</p>
                </div>
                <MapBoard state={state} />
              </div>
              <div className="card">
                <div className="card-head split">
                  <h2>Match desk</h2>
                  {visibleMatches.length > 0 && <span className="count-pill">{visibleMatches.length}</span>}
                </div>
                {visibleMatches.length === 0 && <p className="muted empty">Run the agent pipeline to propose matches.</p>}
                <div className="list list-open">
                  {visibleMatches.map((match: Match) => {
                    const need = state.needs.find((item) => item.id === match.needId);
                    const alternatives = state.offers.filter(
                      (offer) => offer.type === match.type && offer.id !== match.offerId && remainingOffer(offer, state.matches) > 0
                    );
                    return (
                      <article className="row match-row" key={match.id}>
                        <header>
                          <strong>
                            {match.quantity} {match.unit} {match.type}
                          </strong>
                          <span className={`chip ${match.status}`}>{match.status}</span>
                        </header>
                        <div className="row-tags">
                          <TypeMark type={match.type} />
                        </div>
                        <div className="route">
                          <span>{locationName(state.locations, match.fromLocationId)}</span>
                          <span className="route-arrow" aria-hidden="true">
                            →
                          </span>
                          <span>{locationName(state.locations, match.toLocationId)}</span>
                        </div>
                        <div className="meta">{displayText(match.reason, state)}</div>
                        {need && <div className="meta">Need: {need.notes}</div>}
                        <div className="match-actions">
                          {match.status === "suggested" && (
                            <button className="btn small" disabled={busy} onClick={() => wrap(async () => setState(await approveMatch(match.id)))}>
                              Approve
                            </button>
                          )}
                          {(match.status === "suggested" || match.status === "approved") && (
                            <button
                              className="btn small ghost"
                              disabled={busy}
                              onClick={() => {
                                setOverrideFor(match.id);
                                setOverrideOffer(alternatives[0]?.id ?? "");
                              }}
                            >
                              Override
                            </button>
                          )}
                          {match.status === "approved" && (
                            <button className="btn small secondary" disabled={busy} onClick={() => wrap(async () => setState(await deliverMatch(match.id)))}>
                              Mark delivered
                            </button>
                          )}
                        </div>
                        {overrideFor === match.id && (
                          <div className="form override-box">
                            <label>
                              Reassign to another offer, or leave unmatched
                              <select value={overrideOffer} onChange={(event) => setOverrideOffer(event.target.value)}>
                                <option value="">Leave unmatched</option>
                                {alternatives.map((offer) => (
                                  <option key={offer.id} value={offer.id}>
                                    {offer.quantity} {offer.unit} at {locationName(state.locations, offer.locationId)}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <div className="match-actions">
                              <button
                                className="btn small"
                                disabled={busy}
                                onClick={() =>
                                  wrap(async () => {
                                    setState(
                                      await overrideMatch(match.id, overrideOffer ? { action: "reassign", offerId: overrideOffer } : { action: "reject" })
                                    );
                                    setOverrideFor(null);
                                  })
                                }
                              >
                                Confirm override
                              </button>
                              <button className="btn small ghost" onClick={() => setOverrideFor(null)}>
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="stack">
              <div className="card">
                <div className="card-head split">
                  <h2>Needs</h2>
                  <span className="count-pill">{state.needs.length}</span>
                </div>
                <div className="list">
                  {state.needs.map((need) => (
                    <NeedRow key={need.id} need={need} locations={state.locations} />
                  ))}
                </div>
              </div>
              <div className="card">
                <div className="card-head split">
                  <h2>Offers</h2>
                  <span className="count-pill">{state.offers.length}</span>
                </div>
                <div className="list">
                  {state.offers.map((offer) => (
                    <OfferRow key={offer.id} offer={offer} locations={state.locations} />
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {tab === "post" && (
          <section className="card post-card">
            <div className="card-head stacked">
              <h2>Post a need or an offer</h2>
              <p className="meta">Saved records appear on the coordinator board. Run the pipeline again after posting.</p>
            </div>
            <form className="form" onSubmit={onPost}>
              <div className="form-row">
                <label>
                  Kind
                  <select value={kind} onChange={(event) => setKind(event.target.value as "need" | "offer")}>
                    <option value="need">Need</option>
                    <option value="offer">Offer</option>
                  </select>
                </label>
                <label>
                  Type
                  <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as ReliefType })}>
                    {TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="form-row">
                <label>
                  Quantity
                  <input
                    type="number"
                    min={1}
                    value={form.quantity}
                    onChange={(event) => setForm({ ...form, quantity: Number(event.target.value) })}
                  />
                </label>
                <label>
                  Location
                  <select value={form.locationId} onChange={(event) => setForm({ ...form, locationId: event.target.value })}>
                    {state.locations.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {kind === "need" && (
                <label>
                  Urgency
                  <select value={form.urgency} onChange={(event) => setForm({ ...form, urgency: event.target.value as Urgency })}>
                    {URGENCIES.map((urgency) => (
                      <option key={urgency} value={urgency}>
                        {urgency}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Contact placeholder
                <input value={form.contact} onChange={(event) => setForm({ ...form, contact: event.target.value })} />
              </label>
              <label>
                Notes
                <textarea rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
              </label>
              <button className="btn" disabled={busy} type="submit">
                Save to the board
              </button>
            </form>
          </section>
        )}

        {tab === "agent" && (
          <section className="card">
            <div className="card-head">
              <h2>Agent trace</h2>
            </div>
            {!state.latestRun && <p className="muted empty">No run yet. Start the pipeline from the header.</p>}
            {state.latestRun && (
              <>
                <p className="sans run-summary">{state.latestRun.summary}</p>
                <p className="meta">This trace is the last pipeline run. Approvals, overrides, and deliveries update the board and the Gaps tab immediately.</p>
                <div className="trace">
                  {state.latestRun.trace.map((step, index) => (
                    <div className="step" key={step.step}>
                      <div className="step-index">{index + 1}</div>
                      <div>
                        <h3>{step.title}</h3>
                        <p className="meta">{step.detail}</p>
                        <ul>
                          {step.items.slice(0, 12).map((item, itemIndex) => (
                            <li key={itemIndex}>{formatTraceItem(item)}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        {tab === "gaps" && (
          <section className="grid-2">
            <div className="card">
              <div className="card-head">
                <h2>Unmet needs</h2>
              </div>
              {!state.latestRun && <p className="muted empty">Run the pipeline to build the gap report.</p>}
              {state.latestRun && state.live.gaps.unmet.length === 0 && <p>Every open need is covered.</p>}
              {state.latestRun && state.live.gaps.unmet.length > 0 && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Place</th>
                        <th>Gap</th>
                        <th>Urgency</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.live.gaps.unmet.map((row) => (
                        <tr key={row.needId}>
                          <td>{row.locationName}</td>
                          <td className="nowrap">
                            {row.remaining} {row.unit} {row.type}
                          </td>
                          <td>
                            <span className={`chip ${row.urgency ?? ""}`}>{row.urgency}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="card-head spaced">
                <h2>Surplus</h2>
              </div>
              {state.latestRun && state.live.gaps.surplus.length === 0 && <p className="muted">No surplus left on the current board.</p>}
              {state.latestRun && state.live.gaps.surplus.length > 0 && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Place</th>
                        <th>Left</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.live.gaps.surplus.map((row) => (
                        <tr key={row.offerId}>
                          <td>{row.locationName}</td>
                          <td className="nowrap">
                            {row.remaining} {row.unit} {row.type}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="card">
              <div className="card-head">
                <h2>Dispatch plan</h2>
              </div>
              {!state.latestRun && <p className="muted empty">The dispatch agent fills this after a run.</p>}
              {state.latestRun && state.live.dispatch.routes.length === 0 && <p>No open legs left to dispatch.</p>}
              {state.latestRun &&
                state.live.dispatch.routes.map((route) => (
                  <article className="row dispatch-row" key={route.fromLocationId}>
                    <strong>From {route.fromName}</strong>
                    <div className="meta">
                      {route.stopCount} {route.stopCount === 1 ? "stop" : "stops"} · {route.travelUnits} map units
                    </div>
                    <ol className="sans dispatch-stops">
                      {route.stops.map((stop) => (
                        <li key={stop.matchId}>
                          {stop.quantity} {stop.unit} {stop.type} to {stop.toName} (score {stop.urgencyScore}, {stop.status})
                        </li>
                      ))}
                    </ol>
                  </article>
                ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
