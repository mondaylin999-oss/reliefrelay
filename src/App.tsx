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

function locationName(locations: Location[], id: string) {
  return locations.find((location) => location.id === id)?.name ?? id;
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
        <path d="M8 70 C 20 40, 30 30, 48 36 S 78 20, 92 42 S 80 88, 50 90 S 10 86, 8 70" fill="#b9cdc4" opacity="0.7" />
        <path d="M18 78 C 34 70, 40 58, 52 60 S 70 74, 84 66" fill="none" stroke="#7aa0b0" strokeWidth="1.4" />
        {state.locations.map((location) => {
          const hot = (unmetByLocation.get(location.id) ?? 0) > 0;
          return <circle key={location.id} cx={location.x} cy={location.y} r={hot ? 2.8 : 2.2} fill={hot ? "#9b3412" : "#1f4d4a"} />;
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
      <div className="meta">
        {locationName(locations, need.locationId)} · <span className={`chip ${need.status}`}>{need.status}</span>
      </div>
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
      <main className="app">
        <p className="sans">Loading ReliefRelay…</p>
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
    <main className="app">
      <header className="top">
        <div className="brand">
          <div className="kicker">HackBeyondBorders · Agentic AI</div>
          <h1>ReliefRelay</h1>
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
      </header>

      <div className="banner sans">
        {state.scenario.disclaimer} Agent mode: {state.agent.mode}
        {state.agent.provider ? ` (${state.agent.provider})` : " — matching stays offline and rule-based"}.
      </div>
      {error && <div className="error">{error}</div>}

      <section className="kpis">
        <div className="kpi"><span>Open needs</span><strong>{openNeeds}</strong></div>
        <div className="kpi"><span>Suggested matches</span><strong>{suggested}</strong></div>
        <div className="kpi"><span>Approved</span><strong>{approved}</strong></div>
        <div className="kpi"><span>Unmet lines</span><strong>{unmet}</strong></div>
      </section>

      <nav className="tabs" aria-label="ReliefRelay sections">
        {(["board", "post", "agent", "gaps"] as const).map((item) => (
          <button key={item} className={`tab ${tab === item ? "active" : ""}`} onClick={() => setTab(item)}>
            {item === "board" ? "Coordinator board" : item === "post" ? "Post need or offer" : item === "agent" ? "Agent trace" : "Gaps and dispatch"}
          </button>
        ))}
      </nav>

      {tab === "board" && (
        <section className="grid-2">
          <div className="card">
            <h2>Location board</h2>
            <MapBoard state={state} />
            <p className="meta">Rust pins still have undelivered needs. Names are in the key under the map. Approve matches below.</p>
            <h2 style={{ marginTop: 16 }}>Match desk</h2>
            {visibleMatches.length === 0 && <p className="muted">Run the agent pipeline to propose matches.</p>}
            <div className="list">
              {visibleMatches.map((match: Match) => {
                const need = state.needs.find((item) => item.id === match.needId);
                const alternatives = state.offers.filter((offer) => offer.type === match.type && offer.id !== match.offerId);
                return (
                  <article className="row" key={match.id}>
                    <header>
                      <strong>
                        {match.quantity} {match.unit} {match.type}
                      </strong>
                      <span className={`chip ${match.status}`}>{match.status}</span>
                    </header>
                    <div className="meta">
                      {locationName(state.locations, match.fromLocationId)} → {locationName(state.locations, match.toLocationId)}
                    </div>
                    <div className="meta">{match.reason}</div>
                    {need && <div className="meta">Need: {need.notes}</div>}
                    <div className="match-actions">
                      {match.status === "suggested" && (
                        <button className="btn small" disabled={busy} onClick={() => wrap(async () => setState(await approveMatch(match.id)))}>
                          Approve
                        </button>
                      )}
                      {(match.status === "suggested" || match.status === "approved") && (
                        <button className="btn small ghost" disabled={busy} onClick={() => { setOverrideFor(match.id); setOverrideOffer(alternatives[0]?.id ?? ""); }}>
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
                      <div className="form" style={{ marginTop: 8 }}>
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
                          <button className="btn small ghost" onClick={() => setOverrideFor(null)}>Cancel</button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
          <div className="card">
            <h2>Needs</h2>
            <div className="list">
              {state.needs.map((need) => (
                <NeedRow key={need.id} need={need} locations={state.locations} />
              ))}
            </div>
            <h2 style={{ marginTop: 16 }}>Offers</h2>
            <div className="list">
              {state.offers.map((offer) => (
                <OfferRow key={offer.id} offer={offer} locations={state.locations} />
              ))}
            </div>
          </div>
        </section>
      )}

      {tab === "post" && (
        <section className="card" style={{ maxWidth: 640 }}>
          <h2>Post a need or an offer</h2>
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
                    <option key={type} value={type}>{type}</option>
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
                    <option key={location.id} value={location.id}>{location.name}</option>
                  ))}
                </select>
              </label>
            </div>
            {kind === "need" && (
              <label>
                Urgency
                <select value={form.urgency} onChange={(event) => setForm({ ...form, urgency: event.target.value as Urgency })}>
                  {URGENCIES.map((urgency) => (
                    <option key={urgency} value={urgency}>{urgency}</option>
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
            <button className="btn" disabled={busy} type="submit">Save to the board</button>
          </form>
        </section>
      )}

      {tab === "agent" && (
        <section className="card">
          <h2>Agent trace</h2>
          {!state.latestRun && <p className="muted">No run yet. Start the pipeline from the header.</p>}
          {state.latestRun && (
            <>
              <p className="sans">{state.latestRun.summary}</p>
              <p className="meta">This trace is the last pipeline run. Approvals, overrides, and deliveries update the board and the Gaps tab immediately.</p>
              <div className="trace" style={{ marginTop: 14 }}>
                {state.latestRun.trace.map((step) => (
                  <div className="step" key={step.step}>
                    <h3>{step.title}</h3>
                    <p className="meta">{step.detail}</p>
                    <ul>
                      {step.items.slice(0, 12).map((item, index) => (
                        <li key={index}>{formatTraceItem(item)}</li>
                      ))}
                    </ul>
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
            <h2>Unmet needs</h2>
            {!state.latestRun && <p className="muted">Run the pipeline to build the gap report.</p>}
            {state.latestRun && state.live.gaps.unmet.length === 0 && <p>Every open need is covered.</p>}
            {state.latestRun && (
              <table>
                <thead><tr><th>Place</th><th>Gap</th><th>Urgency</th></tr></thead>
                <tbody>
                  {state.live.gaps.unmet.map((row) => (
                    <tr key={row.needId}>
                      <td>{row.locationName}</td>
                      <td>{row.remaining} {row.unit} {row.type}</td>
                      <td>{row.urgency}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <h2 style={{ marginTop: 18 }}>Surplus</h2>
            {state.latestRun && state.live.gaps.surplus.length === 0 && <p className="muted">No surplus left on the current board.</p>}
            {state.latestRun && (
              <table>
                <thead><tr><th>Place</th><th>Left</th></tr></thead>
                <tbody>
                  {state.live.gaps.surplus.map((row) => (
                    <tr key={row.offerId}>
                      <td>{row.locationName}</td>
                      <td>{row.remaining} {row.unit} {row.type}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="card">
            <h2>Dispatch plan</h2>
            {!state.latestRun && <p className="muted">The dispatch agent fills this after a run.</p>}
            {state.latestRun && state.live.dispatch.routes.length === 0 && <p>No open legs left to dispatch.</p>}
            {state.latestRun && state.live.dispatch.routes.map((route) => (
              <article className="row" key={route.fromLocationId} style={{ marginBottom: 8 }}>
                <strong>From {route.fromName}</strong>
                <div className="meta">{route.stopCount} {route.stopCount === 1 ? "stop" : "stops"} · {route.travelUnits} map units</div>
                <ol className="sans">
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
  );
}
