import { test } from "node:test";
import assert from "node:assert/strict";
import { DEPARTMENTS, EMPLOYEES, FIXED_EMPLOYEE_ID, employeeById } from "../public/data.js";
import { DEPARTMENT_QUESTIONS, BEHAVIOR_QUESTIONS, CORE_QUESTIONS, questionsFor, questionText } from "../public/questions.js";

test("synthetic departments and employees match the planned organization", () => {
  assert.equal(DEPARTMENTS.reduce((sum, d) => sum + d.headcount, 0), 56);
  assert.equal(EMPLOYEES.length, 18);
  assert.equal(new Set(EMPLOYEES.map((e) => e.id)).size, 18);
  for (const d of DEPARTMENTS) assert.equal(EMPLOYEES.filter((e) => e.department === d.id).length, 3);
  assert.ok(employeeById(FIXED_EMPLOYEE_ID));
});

test("every department has 5 department, 5 behavior and 3 core value questions in both wordings", () => {
  assert.equal(BEHAVIOR_QUESTIONS.length, 5);
  assert.equal(CORE_QUESTIONS.length, 3);
  for (const d of DEPARTMENTS) {
    const employee = EMPLOYEES.find((e) => e.department === d.id);
    const qs = questionsFor(d.id);
    assert.equal(DEPARTMENT_QUESTIONS[d.id].length, 5);
    assert.deepEqual(qs.map((q) => q.section), [...Array(5).fill("department"), ...Array(5).fill("behavior"), ...Array(3).fill("core")]);
    assert.equal(new Set(qs.map((q) => q.id)).size, 13);
    for (const q of qs) {
      assert.match(questionText(q, "self", employee), /^I [a-z]/);
      assert.ok(questionText(q, "manager", employee).startsWith(employee.firstName + " "));
    }
  }
});
