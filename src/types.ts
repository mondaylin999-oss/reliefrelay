export type ReliefType = "food" | "water" | "medicine" | "shelter" | "transport";
export type Urgency = "critical" | "high" | "medium" | "low";
export type NeedStatus = "open" | "matched" | "delivered";
export type OfferStatus = "available" | "allocated" | "delivered";
export type MatchStatus = "suggested" | "approved" | "overridden" | "rejected" | "delivered";

export interface Location {
  id: string;
  name: string;
  kind: string;
  x: number;
  y: number;
}

export interface Need {
  id: string;
  type: ReliefType;
  quantity: number;
  unit: string;
  locationId: string;
  urgency: Urgency;
  contact: string;
  notes: string;
  status: NeedStatus;
  createdAt: string;
}

export interface Offer {
  id: string;
  type: ReliefType;
  quantity: number;
  unit: string;
  locationId: string;
  contact: string;
  notes: string;
  status: OfferStatus;
  createdAt: string;
}

export interface Match {
  id: string;
  needId: string;
  offerId: string;
  type: ReliefType;
  quantity: number;
  unit: string;
  fromLocationId: string;
  toLocationId: string;
  distance: number;
  sameLocation: boolean;
  status: MatchStatus;
  reason: string;
  createdAt: string;
  overrideNote?: string;
}

export interface TraceStep {
  step: string;
  title: string;
  detail: string;
  items: unknown[];
}

export interface GapRow {
  needId?: string;
  offerId?: string;
  type: ReliefType;
  locationId: string;
  locationName: string;
  remaining: number;
  unit: string;
  urgency?: Urgency;
  notes: string;
}

export interface AgentRun {
  id: string;
  startedAt: string;
  finishedAt: string;
  mode: string;
  provider: string | null;
  llmUsed: boolean;
  llmError: string | null;
  summary: string;
  triage: Array<{
    needId: string;
    type: ReliefType;
    locationId: string;
    quantity: number;
    unit: string;
    score: number;
    band: string;
    reasons: string[];
  }>;
  dispatch: {
    routes: Array<{
      fromLocationId: string;
      fromName: string;
      stopCount: number;
      travelUnits: number;
      stops: Array<{
        order: number;
        matchId: string;
        needId: string;
        type: ReliefType;
        quantity: number;
        unit: string;
        toName: string;
        urgencyScore: number;
        status: string;
      }>;
    }>;
    notes: string[];
  };
  gaps: {
    unmet: GapRow[];
    surplus: GapRow[];
    byType: Array<{ type: ReliefType; unmet: number; surplus: number; unit: string }>;
    hotspots: Array<{ locationId: string; locationName: string; unmetLines: number }>;
    fullyCoveredNeeds: number;
  };
  trace: TraceStep[];
}

export interface AppState {
  scenario: { id: string; name: string; summary: string; disclaimer: string };
  locations: Location[];
  needs: Need[];
  offers: Offer[];
  matches: Match[];
  latestRun: AgentRun | null;
  live: {
    gaps: AgentRun["gaps"];
    dispatch: AgentRun["dispatch"];
    triage: AgentRun["triage"];
  };
  runs: Array<{ id: string; startedAt: string; mode: string; summary: string }>;
  agent: { mode: string; provider: string | null; offlineSafe: boolean };
}
