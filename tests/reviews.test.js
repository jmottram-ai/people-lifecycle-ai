import { test } from "node:test";
import assert from "node:assert/strict";
import { DEPARTMENTS, EMPLOYEES, CYCLES } from "../public/data.js";
import { questionsFor, NOT_OBSERVED } from "../public/questions.js";
import {
  newReview, emptyGoal, canAdvance, isComplete, timeLeft, checkGoal,
  sampleReview, compareReviews, difference, TOTAL_STEPS,
} from "../public/review-model.js";

test("review flow has 16 steps and blocks Next until a rating is chosen", () => {
  assert.equal(TOTAL_STEPS, 16);
  for (const employee of EMPLOYEES) {
    const review = newReview();
    for (const [i, q] of questionsFor(employee.department).entries()) {
      assert.equal(canAdvance(review, employee, i), false);
      review.answers[q.id] = { rating: i % 2 ? NOT_OBSERVED : 3, comment: "" };
      assert.equal(canAdvance(review, employee, i), true);
    }
    assert.equal(canAdvance(review, employee, 13), true);
    assert.equal(canAdvance(review, employee, 14), true);
    assert.equal(canAdvance(review, employee, 15), false);
    assert.equal(isComplete(review, employee), true);
  }
});

test("each department and cycle takes about 15 minutes and never over 20", () => {
  for (const d of DEPARTMENTS) {
    const e = EMPLOYEES.find((x) => x.department === d.id);
    for (const c of Object.keys(CYCLES)) {
      assert.ok(CYCLES[c]);
      assert.equal(timeLeft(newReview(), e), 15);
      assert.ok(timeLeft(newReview(), e) <= 20);
    }
  }
});

test("SMART checks distinguish empty, vague and complete goals", () => {
  const statuses = (g) => checkGoal(g).map((c) => c.status);
  assert.deepEqual(statuses(emptyGoal()), Array(5).fill("Needs detail"));
  const vague = { ...emptyGoal(), specific: "Improve", measurable: "Work gets much better", achievable: "Easy", relevant: "Team", timing: "Soon" };
  assert.deepEqual(statuses(vague), Array(5).fill("Needs detail"));
  const complete = sampleReview(EMPLOYEES[0], "annual", "self").goals[0];
  assert.deepEqual(statuses(complete), Array(5).fill("Clear"));
  assert.equal(checkGoal({ ...complete, date: "2027-02-31" })[4].status, "Needs detail");
});

test("gaps start at two points and ignore Not observed", () => {
  assert.equal(difference(3, 4).gap, false);
  assert.equal(difference(5, 3).text, "Gap of 2");
  assert.equal(difference(NOT_OBSERVED, 5).label, "–");
  assert.equal(difference(5, NOT_OBSERVED).gap, false);
  for (const e of EMPLOYEES) {
    const c = compareReviews(e, sampleReview(e, "annual", "self"), sampleReview(e, "annual", "manager"));
    assert.ok(c.gaps.length >= 2);
    assert.equal(c.rows.length, 13);
    assert.equal(c.averages.length, 3);
  }
});
