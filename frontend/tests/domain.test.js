import test from "node:test";
import assert from "node:assert/strict";
import { isValidMark, isValidMaximum, emptySubject, adjustInternalCount, draftError, eligibleYear, countdown } from "../src/domain.js";

test("marks accept zero and special marks", () => {
  for (const mark of ["0","25","14.25","N/A","nil","-"]) assert.equal(isValidMark(mark,25,false),true);
  for (const mark of ["26","1.234","NaN","-3","abc",""]) assert.equal(isValidMark(mark,25,false),false);
});
test("maximums are strictly positive and bounded", () => {
  assert.equal(isValidMaximum("0.01"),true);
  assert.equal(isValidMaximum("100"),true);
  for (const value of ["","0","-1","100000","0.001","Infinity"]) assert.equal(isValidMaximum(value),false);
});
test("resize preserves the student's entered marks", () => {
  const draft = {internal_maximums:["25"],subjects:[{...emptySubject(1),internals:["20"]}]};
  const added = adjustInternalCount(draft,2);
  assert.deepEqual(added.subjects[0].internals,["20",""]);
  assert.deepEqual(adjustInternalCount(added,0).subjects[0].internals,[]);
});
test("drafts can be incomplete; completed records cannot", () => {
  const draft={internal_maximums:["25"],subjects:[emptySubject(1)]};
  assert.equal(draftError(draft),"");
  assert.notEqual(draftError(draft,true),"");
  draft.subjects[0].name="Python";
  draft.subjects[0].internals=["0"];
  draft.subjects[0].external_mark="N/A";
  assert.equal(draftError(draft,true),"");
});
test("passed-out and future admission years are rejected", () => {
  assert.equal(eligibleYear(2023,8,2026),true);
  assert.equal(eligibleYear(2022,8,2026),false);
  assert.equal(eligibleYear(2027,8,2026),false);
});
test("deadline locks precisely when it expires", () => {
  const now = Date.parse("2026-12-24T10:00:00Z");
  const deadline = new Date(now+15*86400*1000).toISOString();
  assert.equal(countdown(deadline,now).days,15);
  assert.equal(countdown(deadline,Date.parse(deadline)).locked,true);
  assert.equal(countdown(null,now),null);
});
