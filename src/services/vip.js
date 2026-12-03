/**
 * VIP privado por dias.
 *
 * O VIP é PESSOAL: vale apenas na conversa privada do utilizador. Um VIP
 * privado nunca autoriza o uso do bot num grupo — para isso existe o plano de
 * grupo (`src/services/groupPlans.js`).
 *
 * O registo guarda um intervalo exato (`startedAt`/`expiresAt`), não um par de
 * dias: quem compra 7 dias às 23h recebe 7 dias completos, não 6.
 *
 * @author Dev Yanik
 */
import { readVip, saveVip } from "../utils/database.js";
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function activeRecord(record, now) {
  return Boolean(record?.active !== false && Number(record?.expiresAt) > now);
}

/** Dias que faltam até ao fim do VIP (0 quando já acabou). */
export function vipDaysRemaining(record, now = Date.now()) {
  if (!activeRecord(record, now)) return 0;
  return Math.max(1, Math.ceil((Number(record.expiresAt) - now) / MS_PER_DAY));
}

/** VIP de um utilizador, já com a expiração aplicada. */
export function getVip(jid, now = Date.now()) {
  const state = readVip();
  const atual = state.users?.[jid];

  if (!atual) return null;

  if (atual.active !== false && Number(atual.expiresAt) <= now) {
    atual.active = false;
    atual.expiredAt = new Date(now).toISOString();
    state.users[jid] = atual;
    saveVip(state);
  }

  return { ...atual };
}

/** true se o utilizador tem VIP privado ativo. */
export function isVipActive(jid, now = Date.now()) {
  return activeRecord(getVip(jid, now), now);
}

/**
 * Ativa ou renova o VIP privado.
 *
 * Renovar com um VIP ativo SOMA os dias ao fim do atual. Quem paga 7 dias a
 * meio de um plano de 30 não perde os dias que já tinha.
 */
export function activateVip(
  jid,
  days,
  { now = Date.now(), source = "manual", by = null, note = "" } = {},
) {
  const quantidade = Number(days);
  if (!jid || !Number.isFinite(quantidade) || quantidade <= 0) {
    return { ok: false, reason: "dias-invalidos", vip: null };
  }

  const state = readVip();
  const atual = state.users?.[jid] || null;
  const ativo = activeRecord(atual, now);
  const inicio = ativo ? Number(atual.expiresAt) : now;
  const fim = inicio + quantidade * MS_PER_DAY;

  const registo = {
    jid,
    days: (ativo ? Number(atual?.days || 0) : 0) + quantidade,
    startedAt: (ativo && atual?.startedAt) || new Date(now).toISOString(),
    expiresAt: fim,
    active: true,
    source,
    activatedBy: by,
    note,
    createdAt: atual?.createdAt || new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
    history: [
      ...(Array.isArray(atual?.history) ? atual.history.slice(-19) : []),
      {
        days: quantidade,
        at: new Date(now).toISOString(),
        source,
        by,
        note,
      },
    ],
  };

  state.users = { ...(state.users || {}), [jid]: registo };
  saveVip(state);

  return {
    ok: true,
    vip: { ...registo },
    extended: ativo,
    daysRemaining: vipDaysRemaining(registo, now),
  };
}

/** Remove o VIP de um utilizador. */
export function removeVip(jid, { now = Date.now(), by = null } = {}) {
  const state = readVip();
  const atual = state.users?.[jid];

  if (!atual) return { ok: false, reason: "nao-encontrado" };

  atual.active = false;
  atual.expiredAt = new Date(now).toISOString();
  atual.removedBy = by;
  state.users[jid] = atual;
  saveVip(state);

  return { ok: true, vip: { ...atual } };
}

/** VIPs ativos, do que expira primeiro para o que expira por último. */
export function listActiveVips(now = Date.now()) {
  return Object.values(readVip().users || {})
    .filter((record) => activeRecord(record, now))
    .sort((a, b) => Number(a.expiresAt) - Number(b.expiresAt));
}

/** Formata a data de expiração em dd/mm/aaaa (hora de Moçambique). */
export function vipExpiryLabel(record) {
  if (!record?.expiresAt) return "—";
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: "Africa/Maputo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(Number(record.expiresAt)));
}

export { MS_PER_DAY };
