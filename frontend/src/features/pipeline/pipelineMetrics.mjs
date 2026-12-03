const closedStages = ["ClosedWon", "ClosedLost"];
const unavailableWinRate = {
  value: "—",
  description: "Win rate unavailable.",
};

const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function isValidPipelineSummary(summary) {
  if (
    !isRecord(summary) ||
    !Number.isFinite(summary.totalPipelineAmount) ||
    !Number.isFinite(summary.totalWeightedAmount) ||
    !Number.isInteger(summary.totalOpenDeals) ||
    summary.totalOpenDeals < 0 ||
    !Number.isFinite(summary.winRatePercentage) ||
    summary.winRatePercentage < 0 ||
    summary.winRatePercentage > 100 ||
    !Array.isArray(summary.stages)
  ) {
    return false;
  }

  return summary.stages.every(
    (stage) =>
      isRecord(stage) &&
      typeof stage.stage === "string" &&
      Number.isInteger(stage.dealCount) &&
      stage.dealCount >= 0,
  ) && closedStages.every((stageName) =>
    summary.stages.some(
      (stage) => stage.stage.toLowerCase() === stageName.toLowerCase(),
    ),
  );
}

export function getWinRateDisplay(summary) {
  if (!summary || !Array.isArray(summary.stages)) {
    return unavailableWinRate;
  }

  const counts = closedStages.map((stageName) =>
    summary.stages.find(
      (stage) => stage?.stage?.toLowerCase() === stageName.toLowerCase(),
    )?.dealCount,
  );

  if (!counts.every((count) => Number.isInteger(count) && count >= 0)) {
    return unavailableWinRate;
  }

  if (counts[0] + counts[1] === 0) {
    return {
      value: "—",
      description: "No deals have closed yet.",
    };
  }

  if (
    !Number.isFinite(summary.winRatePercentage) ||
    summary.winRatePercentage < 0 ||
    summary.winRatePercentage > 100
  ) {
    return unavailableWinRate;
  }

  return {
    value: `${summary.winRatePercentage}%`,
    description: "Of all deals that have closed.",
  };
}

export function getStageExpectedAmount(opportunities, defaultProbability) {
  return opportunities.reduce(
    (total, opportunity) =>
      total +
      (Number(opportunity.amount ?? 0) *
        Number(opportunity.probability ?? defaultProbability)) /
        100,
    0,
  );
}
