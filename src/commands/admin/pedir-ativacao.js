import { MAIN_MENU_OWNER_NUMBER, PREFIX } from "../../config.js";
import {
  getGroupPlan,
  groupPlanDaysRemaining,
  groupPlanExpiryLabel,
  isGroupPlanActive,
} from "../../services/groupPlans.js";
import { panelMessage } from "../../utils/formatMessage.js";
import { errorLog } from "../../utils/logger.js";

export default {
  name: "pedir-ativacao",
  description: "Mostra o estado do VIP do grupo ou pede ativação ao dono",
  commands: ["pedir-ativacao", "grupo-status", "vip-grupo"],
  usage: `${PREFIX}pedir-ativacao | ${PREFIX}grupo-status`,
  /**
   * @param {CommandHandleProps} props
   */
  handle: async ({
    commandName,
    socket,
    remoteJid,
    getGroupName,
    sendReply,
    sendErrorReply,
  }) => {
    const plan = getGroupPlan(remoteJid);
    const ativo = isGroupPlanActive(remoteJid);

    if (commandName === "grupostatus" || commandName === "vipgrupo") {
      await sendReply(
        panelMessage({
          icone: ativo ? "⭐" : "🚫",
          titulo: ativo ? "VIP do grupo ativo" : "Grupo sem VIP ativo",
          campos: ativo
            ? [
                `📅 Válido até: ${groupPlanExpiryLabel(plan)}`,
                `⏳ Dias restantes: ${groupPlanDaysRemaining(plan)}`,
                "👥 Todos os membros podem usar as funções de membro.",
              ]
            : [
                "As funções de membro estão bloqueadas neste grupo.",
                "O VIP privado de um membro não vale em grupos.",
                `👑 O dono ativa com *${PREFIX}ativar-grupo 30*`,
                `📩 Admins podem pedir com *${PREFIX}pedir-ativacao*`,
              ],
        }),
      );
      return;
    }

    const ownerDigits = String(MAIN_MENU_OWNER_NUMBER || "").replace(/\D/g, "");
    const ownerJid = ownerDigits ? `${ownerDigits}@s.whatsapp.net` : "";

    if (!ownerJid) {
      await sendErrorReply("❌ O dono do bot não está configurado para receber pedidos.");
      return;
    }

    const nome = (await getGroupName?.()?.catch?.(() => "")) || remoteJid;

    try {
      await socket.sendMessage(ownerJid, {
        text:
          "⭐ *PEDIDO DE VIP DE GRUPO*\n\n" +
          `👥 Grupo: ${nome}\n` +
          `🆔 ID: ${remoteJid}\n\n` +
          `Ative com *${PREFIX}ativar-grupo 30* dentro do grupo.`,
      });
    } catch (error) {
      errorLog(`[vip-grupo] falha ao avisar o dono: ${error.message}`);
      await sendErrorReply("❌ Não consegui avisar o dono agora. Tente novamente.");
      return;
    }

    await sendReply(
      "📩 Pedido enviado ao dono. Assim que o VIP do grupo for ativado, todos os membros poderão usar o bot.",
    );
  },
};
