const countFields = [
  "customers",
  "leads",
  "opportunities",
  "openCases",
  "dueActivities",
];

const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function isValidDashboardModel(model) {
  if (
    !isRecord(model) ||
    (model.userName != null && typeof model.userName !== "string") ||
    !isRecord(model.counts)
  ) {
    return false;
  }
  if (
    !countFields.every(
      (field) =>
        Number.isInteger(model.counts[field]) && model.counts[field] >= 0,
    )
  ) {
    return false;
  }

  if (
    !Array.isArray(model.attentionItems) ||
    !Array.isArray(model.recentCustomers) ||
    !Array.isArray(model.recentActivities)
  ) {
    return false;
  }

  return (
    model.attentionItems.every(
      (item) =>
        isRecord(item) &&
        typeof item.entityType === "string" &&
        typeof item.entityId === "string" &&
        typeof item.title === "string",
    ) &&
    model.recentCustomers.every(
      (customer) =>
        isRecord(customer) &&
        typeof customer.id === "string" &&
        typeof customer.name === "string",
    ) &&
    model.recentActivities.every(
      (activity) =>
        isRecord(activity) &&
        typeof activity.id === "string" &&
        typeof activity.subject === "string",
    )
  );
}
