function locationById(locations, id) {
  return locations.find((location) => location.id === id);
}

export function mapDistance(locations, fromId, toId) {
  const from = locationById(locations, fromId);
  const to = locationById(locations, toId);
  if (!from || !to) return 999;
  return Math.hypot(from.x - to.x, from.y - to.y);
}

function remainingNeed(need, matches) {
  const covered = matches
    .filter((match) => match.needId === need.id && match.status !== "overridden" && match.status !== "rejected")
    .reduce((sum, match) => sum + match.quantity, 0);
  return Math.max(0, need.quantity - covered);
}

function remainingOffer(offer, matches) {
  const used = matches
    .filter((match) => match.offerId === offer.id && match.status !== "overridden" && match.status !== "rejected")
    .reduce((sum, match) => sum + match.quantity, 0);
  return Math.max(0, offer.quantity - used);
}

export function lockedMatches(matches) {
  return matches.filter((match) => match.status === "approved" || match.status === "delivered");
}

export function matchNeeds({ needs, offers, locations, existingMatches, triage, nowIso }) {
  const kept = lockedMatches(existingMatches);
  const working = kept.map((match) => ({ ...match }));
  const triageById = new Map(triage.map((row) => [row.needId, row]));
  const openNeeds = needs
    .filter((need) => need.status !== "delivered")
    .map((need) => ({ need, remaining: remainingNeed(need, working), score: triageById.get(need.id)?.score ?? 0 }))
    .filter((row) => row.remaining > 0)
    .sort((a, b) => b.score - a.score || a.need.id.localeCompare(b.need.id));

  const suggestions = [];
  const steps = [];

  for (const row of openNeeds) {
    const { need } = row;
    let remaining = row.remaining;
    const candidates = offers
      .filter((offer) => offer.type === need.type && offer.status !== "delivered")
      .map((offer) => ({
        offer,
        remaining: remainingOffer(offer, working),
        distance: mapDistance(locations, offer.locationId, need.locationId),
        sameLocation: offer.locationId === need.locationId,
      }))
      .filter((candidate) => candidate.remaining > 0)
      .sort((a, b) => {
        if (a.sameLocation !== b.sameLocation) return a.sameLocation ? -1 : 1;
        if (a.distance !== b.distance) return a.distance - b.distance;
        return b.remaining - a.remaining;
      });

    if (candidates.length === 0) {
      steps.push(`No remaining ${need.type} offer can cover ${need.id} at ${need.locationId}.`);
      continue;
    }

    for (const candidate of candidates) {
      if (remaining <= 0) break;
      const quantity = Math.min(remaining, candidate.remaining);
      const match = {
        id: `match-${need.id}-${candidate.offer.id}-${suggestions.length + 1}`,
        needId: need.id,
        offerId: candidate.offer.id,
        type: need.type,
        quantity,
        unit: need.unit,
        fromLocationId: candidate.offer.locationId,
        toLocationId: need.locationId,
        distance: Math.round(candidate.distance * 10) / 10,
        sameLocation: candidate.sameLocation,
        status: "suggested",
        reason: candidate.sameLocation
          ? `Same location. Assigned ${quantity} ${need.unit} from ${candidate.offer.id}.`
          : `Nearest remaining ${need.type} offer (${candidate.distance.toFixed(1)} map units). Assigned ${quantity} ${need.unit}.`,
        createdAt: nowIso,
      };
      suggestions.push(match);
      working.push(match);
      remaining -= quantity;
      steps.push(
        `${need.id} (score ${row.score}) takes ${quantity} ${need.unit} from ${candidate.offer.id}` +
          (candidate.sameLocation ? " on site." : ` after a ${candidate.distance.toFixed(1)}-unit hop.`)
      );
    }

    if (remaining > 0) {
      steps.push(`${need.id} still short ${remaining} ${need.unit} after available offers.`);
    }
  }

  return { kept, suggestions, steps };
}

export { remainingNeed, remainingOffer };
