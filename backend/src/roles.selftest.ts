import assert from "node:assert/strict";
import {
  canManageRoles,
  canSeeQcIdentity,
  isManagerLike,
  primaryRole,
} from "./roles.js";

assert.equal(isManagerLike(["supervisor"]), true);
assert.equal(isManagerLike(["qc_expert"]), false);
assert.equal(canSeeQcIdentity(["supervisor"]), true);
assert.equal(canSeeQcIdentity(["manager"]), true);
assert.equal(canSeeQcIdentity(["manager", "supervisor"]), true);
assert.equal(canSeeQcIdentity(["qc_expert"]), false);
assert.equal(canSeeQcIdentity(["support_agent"]), false);
assert.equal(canManageRoles(["supervisor"]), false);
assert.equal(primaryRole(["supervisor", "qc_expert"]), "supervisor");
assert.equal(primaryRole(["qc_expert", "support_agent"]), "qc_expert");
assert.equal(primaryRole(["support_agent"]), "support_agent");
console.log("roles.selftest: ok");
