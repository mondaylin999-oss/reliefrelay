import { mapDistance, remainingNeed, remainingOffer } from "./match.js";

function locationName(locations, id) {
  return locations.find((location) => location.id === id)?.name ?? id;
}

export function buildDispatchPlan({ locations, needs, offers, matches, triage }) {
  const active = matches.filter((match) => match.status === "suggested" || match.status === "approved");
  const triageById = new Map(triage.map((row) => [row.needId, row]));
  const groups = new Map();

  for (const match of active) {
    const key = match.fromLocationId;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(match);
  }

  const routes = [...groups.entries()].map(([fromLocationId, legs]) => {
    const ordered = [...legs].sort((a, b) => {
      const scoreDiff = (triageById.get(b.needId)?.score ?? 0) - (triageById.get(a.needId)?.score ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      return a.distance - b.distance;
    });
    const stops = ordered.map((leg, index) => ({
      order: index + 1,
      matchId: leg.id,
      needId: leg.needId,
      offerId: leg.offerId,
      type: leg.type,
      quantity: leg.quantity,
      unit: leg.unit,
      toLocationId: leg.toLocationId,
      toName: locationName(locations, leg.toLocationId),
      distance: leg.distance,
      urgencyScore: triageById.get(leg.needId)?.score ?? 0,
      status: leg.status,
    }));
    const travel = stops.reduce((sum, stop) => sum + (stop.distance || 0), 0);
    return {
      fromLocationId,
      fromName: locationName(locations, fromLocationId),
      stopCount: stops.length,
      travelUnits: Math.round(travel * 10) / 10,
      stops,
    };
  });

  routes.sort((a, b) => b.stops[0]?.urgencyScore - a.stops[0]?.urgencyScore || a.fromName.localeCompare(b.fromName));

  const notes = [];
  if (routes.length === 0) {
    notes.push("No suggested or approved legs to dispatch.");
  } else {
    notes.push(`${routes.length} origin${routes.length === 1 ? "" : "s"} in the plan, ordered by the highest-scoring stop.`);
  }

  const longHops = active.filter((match) => !match.sameLocation && match.distance >= 40);
  if (longHops.length) {
    notes.push(`${longHops.length} leg${longHops.length === 1 ? "" : "s"} cross a long map hop and may need a boat or high-clearance van.`);
  }

  return { routes, notes, generatedFrom: active.length };
}

export function buildGapReport({ locations, needs, offers, matches }) {
  const usableMatches = matches.filter((match) => match.status !== "overridden" && match.status !== "rejected");
  const unmet = [];
  const surplus = [];

  for (const need of needs.filter((item) => item.status !== "delivered")) {
    const remaining = remainingNeed(need, usableMatches);
    if (remaining > 0) {
      unmet.push({
        needId: need.id,
        type: need.type,
        locationId: need.locationId,
        locationName: locationName(locations, need.locationId),
        remaining,
        unit: need.unit,
        urgency: need.urgency,
        notes: need.notes,
      });
    }
  }

  for (const offer of offers.filter((item) => item.status !== "delivered")) {
    const remaining = remainingOffer(offer, usableMatches);
    if (remaining > 0) {
      surplus.push({
        offerId: offer.id,
        type: offer.type,
        locationId: offer.locationId,
        locationName: locationName(locations, offer.locationId),
        remaining,
        unit: offer.unit,
        notes: offer.notes,
      });
    }
  }

  const byType = {};
  for (const row of unmet) {
    byType[row.type] ??= { type: row.type, unmet: 0, surplus: 0, unit: row.unit };
    byType[row.type].unmet += row.remaining;
  }
  for (const row of surplus) {
    byType[row.type] ??= { type: row.type, unmet: 0, surplus: 0, unit: row.unit };
    byType[row.type].surplus += row.remaining;
  }

  const hotspots = locations
    .map((location) => {
      const localUnmet = unmet.filter((row) => row.locationId === location.id);
      return {
        locationId: location.id,
        locationName: location.name,
        unmetLines: localUnmet.length,
        unmetQuantity: localUnmet.reduce((sum, row) => sum + row.remaining, 0),
      };
    })
    .filter((row) => row.unmetLines > 0)
    .sort((a, b) => b.unmetLines - a.unmetLines || b.unmetQuantity - a.unmetQuantity);

  return {
    unmet,
    surplus,
    byType: Object.values(byType).sort((a, b) => b.unmet - a.unmet),
    hotspots,
    fullyCoveredNeeds: needs.filter((need) => need.status !== "delivered" && remainingNeed(need, usableMatches) === 0).length,
  };
}

export function estimateHopKm(locations, fromId, toId) {
  return Math.round(mapDistance(locations, fromId, toId) * 0.18 * 10) / 10;
}
