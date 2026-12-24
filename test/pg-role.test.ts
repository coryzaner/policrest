import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  CREATE_ROLE_SQL,
  hasAdminPower,
  readGrantConfig,
} from "../src/pg-role.ts";

const valid = {
  APP_ROLE: "policrest_app",
  PGDATABASE: "policrest",
  APP_PRINCIPAL_ID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  ADMIN_PRINCIPAL_ID: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  AZURE_SUBSCRIPTION_ID: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  AZURE_TENANT_ID: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  PGSERVER: "psql-policrest",
  PGHOST: "psql-policrest.postgres.database.azure.com",
  ADMIN_NAME: "id-policrest-pgadmin",
  AZURE_RESOURCE_GROUP: "rg-policrest",
};

describe("pg role grant", () => {
  test("the create statement is a non-admin service principal", () => {
    assert.match(CREATE_ROLE_SQL, /pgaadauth_create_principal_with_oid/);
    assert.match(CREATE_ROLE_SQL, /'service', false, false/);
    const source = readFileSync(new URL("../src/pg-role.ts", import.meta.url), "utf8");
    assert.match(source, /from "pg"/);
    assert.doesNotMatch(source, /pg8000|pip install|pypi/i);
  });

  test("identifiers and guids are checked before they reach SQL or ARM", () => {
    assert.equal(readGrantConfig(valid).role, "policrest_app");
    assert.throws(() => readGrantConfig({ ...valid, APP_ROLE: "policrest-app" }), /safe identifier/);
    assert.throws(() => readGrantConfig({ ...valid, APP_PRINCIPAL_ID: "not-a-guid" }), /not a guid/);
    assert.throws(() => readGrantConfig({ ...valid, PGSERVER: "PSQL_BAD" }), /PGSERVER/);
  });

  test("admin powers are rejected for bool and 0/1 shapes", () => {
    assert.equal(hasAdminPower([false, false, false], false), false);
    assert.equal(hasAdminPower([0, 0, 0], 0), false);
    assert.equal(hasAdminPower([false, false, true], false), true);
    assert.equal(hasAdminPower([false, false, false], 1), true);
    assert.equal(hasAdminPower([false, false, false], "t"), true);
  });
});
