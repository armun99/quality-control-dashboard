import assert from "node:assert/strict";
import {
  redactEvaluationForViewer,
  redactHistoryEntryForViewer,
  redactObjectionForViewer,
} from "./qc-identity.js";

const objection = {
  agent_name: "Agent",
  evaluator_name: "QC Person",
  reviewer_name: "QC Reviewer",
  reviewed_by: "qc-id",
  manager_reviewer_name: "Manager",
  manager_reviewed_by: "mgr-id",
};

const hidden = redactObjectionForViewer(
  { ...objection, evaluator_id: "qc-id" },
  false,
);
assert.equal(hidden.evaluator_name, null);
assert.equal(hidden.evaluator_id, null);
assert.equal(hidden.reviewer_name, null);
assert.equal(hidden.reviewed_by, null);
assert.equal(hidden.manager_reviewer_name, "Manager");
assert.equal(hidden.agent_name, "Agent");

const shown = redactObjectionForViewer(objection, true);
assert.equal(shown.evaluator_name, "QC Person");

const hist = redactHistoryEntryForViewer(
  { changed_by: "qc-id", changed_by_name: "QC Person" },
  false,
  true,
);
assert.equal(hist.changed_by, null);
assert.equal(hist.changed_by_name, null);

const evalRow = redactEvaluationForViewer(
  { evaluator_id: "qc-id", evaluator_name: "QC Person", final_score: 6.6 },
  false,
);
assert.equal(evalRow.evaluator_id, null);
assert.equal(evalRow.evaluator_name, null);
assert.equal(evalRow.final_score, 6.6);

console.log("qc-identity.selftest: ok");
