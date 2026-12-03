/**
 * Resolução de acesso ao bot.
 *
 * Regra do produto:
 *
 * - dono: ilimitado em qualquer chat;
 * - grupo com plano ativo: todos os membros usam as funções de membro;
 * - privado com VIP ativo: o utilizador usa as funções de membro;
 * - VIP privado NUNCA autoriza grupo, e plano de grupo NUNCA vira VIP privado.
 *
 * O acesso é resolvido pelo chat, não pela pessoa: num grupo vale o plano do
 * grupo; no privado vale o VIP do utilizador.
 *
 * @author Dev Yanik
 */
import { FREE_COMMANDS } from "../config.js";
import { getGroupPlan, isGroupPlanActive } from "./groupPlans.js";
import { getVip, isVipActive } from "./vip.js";

/**
 * @param {{chatId: string, userId?: string, isGroup: boolean, isOwner?: boolean, now?: number}} params
 * @returns {{allowed: boolean, kind: "owner"|"group"|"vip"|"none", reason?: string, plan?: object|null, vip?: object|null}}
 */
export function resolveAccess({
  chatId,
  userId = "",
  isGroup,
  isOwner = false,
  now = Date.now(),
}) {
  if (isOwner) {
    return { allowed: true, kind: "owner" };
  }

  // Grupo primeiro: um VIP privado nunca autoriza um grupo.
  if (isGroup) {
    const plan = getGroupPlan(chatId, now);

    if (plan && isGroupPlanActive(chatId, now)) {
      return { allowed: true, kind: "group", plan };
    }

    return {
      allowed: false,
      kind: "none",
      reason: plan ? "group-expired" : "group-no-plan",
      plan,
    };
  }

  const vip = getVip(userId || chatId, now);

  if (vip && isVipActive(userId || chatId, now)) {
    return { allowed: true, kind: "vip", vip };
  }

  return {
    allowed: false,
    kind: "none",
    reason: vip ? "vip-expired" : "no-vip",
    vip,
  };
}

/** O comando de membro exige VIP/plano? Navegação e ajuda não exigem. */
export function commandRequiresAccess(command) {
  if (!command) return false;
  return !FREE_COMMANDS.includes(command.name);
}

/** Mensagem de recusa, adaptada ao chat. */
export function accessDeniedMessage({ access, prefix = "." }) {
  if (access?.kind === "group" || access?.kind === "vip" || access?.kind === "owner") {
    return "";
  }

  if (access?.reason === "group-no-plan" || access?.reason === "group-expired") {
    return (
      "⭐ *Este grupo não tem VIP ativo.*\n\n" +
      "O VIP privado de um membro não vale em grupos. Para liberar downloads, IA e stickers para todos, o dono precisa de ativar o VIP do grupo.\n\n" +
      `👑 Dono: *${prefix}ativar-grupo 30*\n` +
      `📊 Estado: *${prefix}grupo-status*\n` +
      `📩 Pedido: *${prefix}pedir-ativacao*`
    );
  }

  if (access?.reason === "vip-expired") {
    return (
      "⭐ *Seu VIP terminou.*\n\n" +
      "Pede ao dono para renovar o teu acesso.\n\n" +
      `📋 Tabela: *${prefix}tabela*\n` +
      `📊 Estado: *${prefix}conta*`
    );
  }

  return (
    "⭐ *VIP necessário.*\n\n" +
    "As funções de membro (downloads, IA, stickers e imagens) exigem VIP privado ativo.\n\n" +
    `📋 Tabela: *${prefix}tabela*\n` +
    `👑 Ativação: fala com o dono do bot\n` +
    `📊 Estado: *${prefix}conta*\n\n` +
    "ℹ️ O VIP privado vale só no privado; para grupos existe o VIP de grupo."
  );
}
