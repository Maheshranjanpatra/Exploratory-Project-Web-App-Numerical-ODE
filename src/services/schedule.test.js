import test from "node:test";
import assert from "node:assert/strict";
import { calculateSchedule } from "./schedule.js";

const milestones = [{ id: "m1" }, { id: "m2" }, { id: "m3" }];
const settings = { startDate: "2027-01-01", allocation: 14 };

test("carries eight unused days into the next milestone allocation", () => {
  const plan = calculateSchedule(milestones, settings, {
    m1: { completedAt: "2027-01-06T12:00:00.000Z" }
  });
  assert.equal(plan[0].used, 6);
  assert.equal(plan[1].allocation, 22);
});

test("carries the remaining seven days onward after using fifteen of twenty-two", () => {
  const plan = calculateSchedule(milestones, settings, {
    m1: { completedAt: "2027-01-06T12:00:00.000Z" },
    m2: {
      completedAt: "2027-01-21T12:00:00.000Z", allocatedDays: 22,
      actualDays: 15, startDate: "2027-01-07", plannedDue: "2027-01-28"
    }
  });
  assert.equal(plan[1].carry, 7);
  assert.equal(plan[2].allocation, 21);
});

test("projects the base allocation after an unfinished milestone", () => {
  const plan = calculateSchedule(milestones, settings, {
    m1: { completedAt: "2027-01-06T12:00:00.000Z" }
  });
  assert.equal(plan[1].allocation, 22);
  assert.equal(plan[2].allocation, 14);
});

test("keeps schedule debt when late work exceeds the next base allocation", () => {
  const plan = calculateSchedule(milestones, settings, {
    m1: { completedAt: "2027-02-04T12:00:00.000Z" },
    m2: { completedAt: "2027-02-10T12:00:00.000Z" }
  });
  assert.equal(plan[1].allocation, 1);
  assert.equal(plan[1].used, 6);
  assert.equal(plan[2].allocation, 1);
  assert.equal(plan[1].carry, -13);
});

test("snapshots completed allocations when schedule settings change", () => {
  const plan = calculateSchedule(milestones, { ...settings, allocation: 20 }, {
    m1: {
      completedAt: "2027-01-06T12:00:00.000Z", allocatedDays: 14,
      actualDays: 6, startDate: "2027-01-01", plannedDue: "2027-01-14"
    }
  });
  assert.equal(plan[0].allocation, 14);
  assert.equal(plan[0].used, 6);
  assert.equal(plan[1].allocation, 28);
});
