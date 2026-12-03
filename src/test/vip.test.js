/**
 * Testes das regras de acesso VIP: privado e grupo são escopos separados.
 *
 * @author Dev Yanik
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { DATABASE_DIR } from "../config.js";
import { resolveAccess } from "../services/access.js";
import {
  activateGroupPlan,
  deactivateGroupPlan,
  getGroupPlan,
  isGroupPlanActive,
} from "../services/groupPlans.js";
import { activateVip, getVip, isVipActive, removeVip } from "../services/vip.js";

const runId = randomUUID().slice(0, 8);
const user = `access${runId}@lid`;
const group = `120363${runId.replace(/\D/g, "").padEnd(9, "1").slice(0, 9)}@g.us`;

const FICHEIROS = ["vip", "group-plans"].map((nome) =>
  path.join(DATABASE_DIR, `${nome}.json`),
);

let anteriores = [];

before(async () => {
  anteriores = await Promise.all(
    FICHEIROS.map(async (ficheiro) => {
      try {
        return [ficheiro, await readFile(ficheiro, "utf8")];
      } catch {
        return [ficheiro, null];
      }
    }),
  );
  await writeFile(FICHEIROS[0], JSON.stringify({ users: {} }));
  await writeFile(FICHEIROS[1], JSON.stringify({ groups: {} }));
});

after(async () => {
  for (const [ficheiro, conteudo] of anteriores) {
    if (conteudo === null) await rm(ficheiro, { force: true });
    else await writeFile(ficheiro, conteudo);
  }
});

beforeEach(() => {
  removeVip(user);
  deactivateGroupPlan(group);
});

const acessoPrivado = () =>
  resolveAccess({ chatId: user, userId: user, isGroup: false });
const acessoGrupo = () =>
  resolveAccess({ chatId: group, userId: user, isGroup: true });

test("sem VIP, o privado e o grupo ficam bloqueados", () => {
  assert.equal(acessoPrivado().allowed, false);
  assert.equal(acessoGrupo().allowed, false);
  assert.equal(acessoGrupo().reason, "group-no-plan");
});

test("o dono tem acesso total em qualquer chat", () => {
  const donoPrivado = resolveAccess({ chatId: user, isOwner: true, isGroup: false });
  const donoGrupo = resolveAccess({ chatId: group, isOwner: true, isGroup: true });
  assert.equal(donoPrivado.kind, "owner");
  assert.equal(donoGrupo.kind, "owner");
});

test("VIP privado autoriza o privado", () => {
  activateVip(user, 7, { by: "dono" });

  const acesso = acessoPrivado();
  assert.equal(acesso.allowed, true);
  assert.equal(acesso.kind, "vip");
});

test("VIP privado NÃO autoriza grupo", () => {
  activateVip(user, 7, { by: "dono" });

  const acesso = acessoGrupo();
  assert.equal(acesso.allowed, false);
  assert.equal(acesso.reason, "group-no-plan");
});

test("VIP de grupo autoriza o grupo para todos", () => {
  activateGroupPlan(group, 30, { by: "dono" });

  const acesso = acessoGrupo();
  assert.equal(acesso.allowed, true);
  assert.equal(acesso.kind, "group");
});

test("VIP de grupo NÃO autoriza o privado", () => {
  activateGroupPlan(group, 30, { by: "dono" });

  assert.equal(acessoPrivado().allowed, false);
  assert.ok(["no-vip", "vip-expired"].includes(acessoPrivado().reason));
});

test("renovar com o plano ativo soma os dias", () => {
  const primeiro = activateVip(user, 7, { by: "dono" });
  const segundo = activateVip(user, 7, { by: "dono" });

  assert.equal(primeiro.extended, false);
  assert.equal(segundo.extended, true);
  assert.equal(getVip(user).days, 14);
  assert.equal(isVipActive(user), true);
});

test("um plano caducado recomeça em vez de somar os dias antigos", () => {
  const agora = Date.now();
  activateVip(user, 7, { now: agora - 8 * 24 * 60 * 60 * 1000, by: "dono" });

  assert.equal(isVipActive(user, agora), false);

  const novo = activateVip(user, 7, { now: agora, by: "dono" });
  assert.equal(novo.extended, false);
  assert.equal(getVip(user).days, 7);
});

test("remover o plano de grupo fecha o acesso", () => {
  activateGroupPlan(group, 30, { by: "dono" });
  assert.equal(isGroupPlanActive(group), true);

  deactivateGroupPlan(group);

  assert.equal(isGroupPlanActive(group), false);
  assert.equal(getGroupPlan(group)?.active, false);
});
