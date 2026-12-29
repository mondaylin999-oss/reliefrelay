import type { AppState, ReliefType, Urgency } from "./types";

async function parse<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  return data as T;
}

export function getState() {
  return fetch("/api/state").then((response) => parse<AppState>(response));
}

export function resetDrill() {
  return fetch("/api/reset", { method: "POST" }).then((response) => parse<AppState>(response));
}

export function runAgents() {
  return fetch("/api/agent/run", { method: "POST" }).then((response) =>
    parse<{ run: AppState["latestRun"]; state: AppState }>(response)
  );
}

export function postNeed(body: {
  type: ReliefType;
  quantity: number;
  locationId: string;
  urgency: Urgency;
  contact: string;
  notes: string;
}) {
  return fetch("/api/needs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then((response) => parse<{ state: AppState }>(response));
}

export function postOffer(body: {
  type: ReliefType;
  quantity: number;
  locationId: string;
  contact: string;
  notes: string;
}) {
  return fetch("/api/offers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then((response) => parse<{ state: AppState }>(response));
}

export function approveMatch(id: string) {
  return fetch(`/api/matches/${id}/approve`, { method: "POST" }).then((response) => parse<AppState>(response));
}

export function overrideMatch(id: string, body: { action: "reject" | "reassign"; offerId?: string; note?: string }) {
  return fetch(`/api/matches/${id}/override`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then((response) => parse<AppState>(response));
}

export function deliverMatch(id: string) {
  return fetch(`/api/matches/${id}/deliver`, { method: "POST" }).then((response) => parse<AppState>(response));
}
