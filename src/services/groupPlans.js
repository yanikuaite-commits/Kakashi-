/**
 * Plano VIP de grupo por dias.
 *
 * O plano é do GRUPO, não do membro: enquanto estiver ativo, todos os
 * participantes usam as funções de membro do bot. O plano não dá
 * VIP privado a ninguém, e o VIP privado de um membro não ativa o grupo.
 *
 * @author Dev Yanik
 */
import { readGroupPlans, saveGroupPlans } from "../utils/database.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function activeRecord(record, now) {
  return Boolean(record?.active !== false && Number(record?.expiresAt) > now);
}

/** Dias que faltam até ao fim do plano (0 quando já acabou). */
export function groupPlanDaysRemaining(record, now = Date.now()) {
  if (!activeRecord(record, now)) return 0;
  return Math.max(1, Math.ceil((Number(record.expiresAt) - now) / MS_PER_DAY));
}

/** Plano de um grupo, já com a expiração aplicada. */
export function getGroupPlan(groupJid, now = Date.now()) {
  const state = readGroupPlans();
  const atual = state.groups?.[groupJid];

  if (!atual) return null;

  if (atual.active !== false && Number(atual.expiresAt) <= now) {
    atual.active = false;
    atual.expiredAt = new Date(now).toISOString();
    state.groups[groupJid] = atual;
    saveGroupPlans(state);
  }

  return { ...atual };
}

/** true se o grupo tem plano ativo. */
export function isGroupPlanActive(groupJid, now = Date.now()) {
  return activeRecord(getGroupPlan(groupJid, now), now);
}

/**
 * Ativa ou renova o plano de um grupo. Renovar soma os dias ao fim do atual.
 */
export function activateGroupPlan(
  groupJid,
  days,
  { now = Date.now(), by = null, note = "" } = {},
) {
  const quantidade = Number(days);
  if (!groupJid?.endsWith("@g.us") || !Number.isFinite(quantidade) || quantidade <= 0) {
    return { ok: false, reason: "dias-invalidos", plan: null };
  }

  const state = readGroupPlans();
  const atual = state.groups?.[groupJid] || null;
  const ativo = activeRecord(atual, now);
  const inicio = ativo ? Number(atual.expiresAt) : now;
  const fim = inicio + quantidade * MS_PER_DAY;

  const registo = {
    groupJid,
    days: (ativo ? Number(atual?.days || 0) : 0) + quantidade,
    startedAt: (ativo && atual?.startedAt) || new Date(now).toISOString(),
    expiresAt: fim,
    active: true,
    activatedBy: by,
    note,
    createdAt: atual?.createdAt || new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
    history: [
      ...(Array.isArray(atual?.history) ? atual.history.slice(-19) : []),
      {
        days: quantidade,
        at: new Date(now).toISOString(),
        by,
        note,
      },
    ],
  };

  state.groups = { ...(state.groups || {}), [groupJid]: registo };
  saveGroupPlans(state);

  return {
    ok: true,
    plan: { ...registo },
    extended: ativo,
    daysRemaining: groupPlanDaysRemaining(registo, now),
  };
}

/** Desativa o plano de um grupo. */
export function deactivateGroupPlan(groupJid, { now = Date.now(), by = null } = {}) {
  const state = readGroupPlans();
  const atual = state.groups?.[groupJid];

  if (!atual) return { ok: false, reason: "nao-encontrado" };

  atual.active = false;
  atual.expiredAt = new Date(now).toISOString();
  atual.removedBy = by;
  state.groups[groupJid] = atual;
  saveGroupPlans(state);

  return { ok: true, plan: { ...atual } };
}

/** Planos ativos, do que expira primeiro para o que expira por último. */
export function listActiveGroupPlans(now = Date.now()) {
  return Object.values(readGroupPlans().groups || {})
    .filter((record) => activeRecord(record, now))
    .sort((a, b) => Number(a.expiresAt) - Number(b.expiresAt));
}

/** Formata a data de expiração em dd/mm/aaaa (hora de Moçambique). */
export function groupPlanExpiryLabel(record) {
  if (!record?.expiresAt) return "—";
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: "Africa/Maputo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(Number(record.expiresAt)));
}

export { MS_PER_DAY };
