import assert from "node:assert";
import test from "node:test";
import { OWNER_LID } from "../config.js";
import { isBotOwner } from "../middlewares/index.js";

const digits = String(OWNER_LID).replace(/\D/g, "");

test("o dono é reconhecido pelo LID exato", () => {
  assert.equal(isBotOwner({ userLid: OWNER_LID }), true);
});

test("o dono é reconhecido com sufixo de aparelho no LID", () => {
  assert.equal(isBotOwner({ userLid: `${digits}:12@lid` }), true);
});

test("o dono é reconhecido pelo número puro", () => {
  assert.equal(isBotOwner({ userLid: digits }), true);
});

test("outro LID não é reconhecido como dono", () => {
  assert.equal(isBotOwner({ userLid: "999999999999999@lid" }), false);
});
