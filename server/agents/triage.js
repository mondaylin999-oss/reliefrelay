const URGENCY_BASE = {
  critical: 100,
  high: 78,
  medium: 52,
  low: 28,
};

const TYPE_BOOST = {
  medicine: 12,
  water: 9,
  shelter: 7,
  food: 4,
  transport: 2,
};

export function triageNeed(need, now = Date.now()) {
  const base = URGENCY_BASE[need.urgency] ?? 40;
  const typeBoost = TYPE_BOOST[need.type] ?? 0;
  const created = Date.parse(need.createdAt);
  const ageHours = Number.isFinite(created) ? Math.max(0, (now - created) / 36e5) : 0;
  const ageBoost = Math.min(8, Math.round(ageHours * 0.4 * 10) / 10);
  const qtyBoost = Math.min(6, Math.round(Math.log10((need.quantity || 1) + 1) * 20) / 10);
  const raw = base + typeBoost + ageBoost + qtyBoost;
  const score = Math.max(1, Math.min(100, Math.round(raw)));
  const band = score >= 92 ? "critical" : score >= 76 ? "high" : score >= 50 ? "medium" : "low";
  const reasons = [
    `Stated urgency "${need.urgency}" sets a base of ${base}.`,
    `${need.type} adds ${typeBoost} because delays raise harm faster for this type.`,
  ];
  if (ageBoost >= 1) {
    reasons.push(`Open for about ${ageHours.toFixed(1)} hours, adding ${ageBoost}.`);
  }
  if (qtyBoost >= 1) {
    reasons.push(`Quantity ${need.quantity} ${need.unit} adds ${qtyBoost}.`);
  }
  return { score, band, reasons, ageHours: Math.round(ageHours * 10) / 10 };
}

export function triageOpenNeeds(needs, now = Date.now()) {
  return needs
    .filter((need) => need.status === "open" || need.status === "matched")
    .map((need) => ({
      needId: need.id,
      type: need.type,
      locationId: need.locationId,
      quantity: need.quantity,
      unit: need.unit,
      ...triageNeed(need, now),
    }))
    .sort((a, b) => b.score - a.score || a.needId.localeCompare(b.needId));
}
