export function calculateSchedule(milestones, settings, completions = {}) {
  const baseAllocation = Number(settings.allocation || 14);
  let carry = 0;
  let nextStart = new Date(`${settings.startDate}T12:00:00`);
  return milestones.map(milestone => {
    const saved = completions[milestone.id];
    const completion = saved?.completedAt || null;
    const available = baseAllocation + carry;
    const allocation = Math.max(1, Number(saved?.allocatedDays || available));
    const start = saved?.startDate ? new Date(`${saved.startDate}T12:00:00`) : new Date(nextStart);
    const due = new Date(saved?.plannedDue ? `${saved.plannedDue}T12:00:00` : start);
    if (!saved?.plannedDue) due.setDate(due.getDate() + allocation - 1);
    const debt = Math.min(0, available - allocation);
    let used = null;
    nextStart = new Date(due);
    if (completion) {
      const completedDay = new Date(completion);
      completedDay.setHours(12, 0, 0, 0);
      used = Number(saved.actualDays) || Math.max(1, Math.round((completedDay - start) / 86400000) + 1);
      carry = debt + allocation - used;
      nextStart = completedDay;
    } else {
      carry = debt;
    }
    nextStart.setDate(nextStart.getDate() + 1);
    return { milestone, allocation, carry, start, due, completion, used };
  });
}
