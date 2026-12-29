import express from "express";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadState, saveState, resetState, newId } from "./store.js";
import { runPipeline, refreshStatuses } from "./agents/pipeline.js";
import { agentMode } from "./agents/briefing.js";
import { remainingOffer } from "./agents/match.js";
import { triageOpenNeeds } from "./agents/triage.js";
import { buildDispatchPlan, buildGapReport } from "./agents/dispatch.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.PORT || 4310);
const DEV = process.argv.includes("--dev");

const TYPES = new Set(["food", "water", "medicine", "shelter", "transport"]);
const URGENCIES = new Set(["critical", "high", "medium", "low"]);
const UNITS = {
  food: "meals",
  water: "litres",
  medicine: "kits",
  shelter: "beds",
  transport: "seats",
};

const app = express();
app.use(express.json({ limit: "200kb" }));

function publicState(state) {
  const triage = triageOpenNeeds(state.needs);
  const gaps = buildGapReport({
    locations: state.locations,
    needs: state.needs,
    offers: state.offers,
    matches: state.matches,
  });
  const dispatch = buildDispatchPlan({
    locations: state.locations,
    needs: state.needs,
    offers: state.offers,
    matches: state.matches,
    triage,
  });
  return {
    scenario: state.scenario,
    locations: state.locations,
    needs: state.needs,
    offers: state.offers,
    matches: state.matches,
    latestRun: state.runs?.[0] ?? null,
    live: { gaps, dispatch, triage },
    runs: (state.runs || []).map((run) => ({
      id: run.id,
      startedAt: run.startedAt,
      mode: run.mode,
      summary: run.summary,
    })),
    agent: agentMode(),
  };
}

function bad(res, message, status = 400) {
  return res.status(status).json({ error: message });
}

function requireLocation(state, locationId) {
  return state.locations.some((location) => location.id === locationId);
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "reliefrelay", agent: agentMode() });
});

app.get("/api/state", (_req, res) => {
  res.json(publicState(loadState()));
});

app.post("/api/reset", (_req, res) => {
  res.json(publicState(resetState()));
});

app.post("/api/needs", (req, res) => {
  const state = loadState();
  const body = req.body || {};
  if (!TYPES.has(body.type)) return bad(res, "type must be food, water, medicine, shelter, or transport");
  if (!URGENCIES.has(body.urgency)) return bad(res, "urgency must be critical, high, medium, or low");
  if (!requireLocation(state, body.locationId)) return bad(res, "unknown locationId");
  const quantity = Number(body.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) return bad(res, "quantity must be a positive number");

  const need = {
    id: newId("need"),
    kind: "need",
    type: body.type,
    quantity,
    unit: UNITS[body.type],
    locationId: body.locationId,
    urgency: body.urgency,
    contact: String(body.contact || "Desk · placeholder").slice(0, 80),
    notes: String(body.notes || "").slice(0, 280),
    status: "open",
    createdAt: new Date().toISOString(),
  };
  state.needs.unshift(need);
  saveState(state);
  res.status(201).json({ need, state: publicState(state) });
});

app.post("/api/offers", (req, res) => {
  const state = loadState();
  const body = req.body || {};
  if (!TYPES.has(body.type)) return bad(res, "type must be food, water, medicine, shelter, or transport");
  if (!requireLocation(state, body.locationId)) return bad(res, "unknown locationId");
  const quantity = Number(body.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) return bad(res, "quantity must be a positive number");

  const offer = {
    id: newId("offer"),
    kind: "offer",
    type: body.type,
    quantity,
    unit: UNITS[body.type],
    locationId: body.locationId,
    contact: String(body.contact || "Donor desk · placeholder").slice(0, 80),
    notes: String(body.notes || "").slice(0, 280),
    status: "available",
    createdAt: new Date().toISOString(),
  };
  state.offers.unshift(offer);
  saveState(state);
  res.status(201).json({ offer, state: publicState(state) });
});

app.post("/api/agent/run", async (_req, res) => {
  try {
    const state = loadState();
    const run = await runPipeline(state);
    saveState(state);
    res.json({ run, state: publicState(state) });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "pipeline failed" });
  }
});

app.post("/api/matches/:id/approve", (req, res) => {
  const state = loadState();
  const match = state.matches.find((item) => item.id === req.params.id);
  if (!match) return bad(res, "match not found", 404);
  if (match.status !== "suggested") return bad(res, "only suggested matches can be approved");
  match.status = "approved";
  refreshStatuses(state);
  saveState(state);
  res.json(publicState(state));
});

app.post("/api/matches/:id/override", (req, res) => {
  const state = loadState();
  const match = state.matches.find((item) => item.id === req.params.id);
  if (!match) return bad(res, "match not found", 404);
  if (match.status !== "suggested" && match.status !== "approved") {
    return bad(res, "only suggested or approved matches can be overridden");
  }

  const action = req.body?.action || "reject";
  match.status = "overridden";
  match.overrideNote = String(req.body?.note || "Coordinator override").slice(0, 200);

  if (action === "reassign") {
    const offer = state.offers.find((item) => item.id === req.body?.offerId);
    const need = state.needs.find((item) => item.id === match.needId);
    if (!offer || !need) return bad(res, "reassign needs a valid offerId");
    if (offer.type !== need.type) return bad(res, "offer type must match the need");
    const usable = state.matches.filter((item) => item.status !== "overridden" && item.status !== "rejected");
    const free = remainingOffer(offer, usable);
    const quantity = Math.min(match.quantity, free);
    if (quantity <= 0) return bad(res, "that offer has no remaining quantity");
    state.matches.push({
      id: newId("match"),
      needId: need.id,
      offerId: offer.id,
      type: need.type,
      quantity,
      unit: need.unit,
      fromLocationId: offer.locationId,
      toLocationId: need.locationId,
      distance: 0,
      sameLocation: offer.locationId === need.locationId,
      status: "approved",
      reason: `Coordinator reassigned ${quantity} ${need.unit} to ${offer.id}.`,
      createdAt: new Date().toISOString(),
    });
  }

  refreshStatuses(state);
  saveState(state);
  res.json(publicState(state));
});

app.post("/api/matches/:id/deliver", (req, res) => {
  const state = loadState();
  const match = state.matches.find((item) => item.id === req.params.id);
  if (!match) return bad(res, "match not found", 404);
  if (match.status !== "approved") return bad(res, "approve the match before marking it delivered");
  match.status = "delivered";

  const need = state.needs.find((item) => item.id === match.needId);
  const offer = state.offers.find((item) => item.id === match.offerId);
  if (need) {
    const delivered = state.matches
      .filter((item) => item.needId === need.id && item.status === "delivered")
      .reduce((sum, item) => sum + item.quantity, 0);
    if (delivered >= need.quantity) need.status = "delivered";
  }
  if (offer) {
    const delivered = state.matches
      .filter((item) => item.offerId === offer.id && item.status === "delivered")
      .reduce((sum, item) => sum + item.quantity, 0);
    if (delivered >= offer.quantity) offer.status = "delivered";
  }
  refreshStatuses(state);
  saveState(state);
  res.json(publicState(state));
});

if (DEV) {
  const vite = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5173"], {
    cwd: ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  vite.on("exit", (code) => {
    if (code) process.exit(code ?? 1);
  });
} else if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(DIST, "index.html"));
  });
}

app.listen(PORT, "0.0.0.0", () => {
  loadState();
  const mode = agentMode();
  console.log(`ReliefRelay listening on http://127.0.0.1:${PORT}`);
  console.log(`Agent mode: ${mode.mode}${mode.provider ? ` (${mode.provider})` : ""}`);
  if (DEV) console.log("Dev UI: http://127.0.0.1:5173");
});
