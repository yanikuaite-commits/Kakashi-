import { PREFIX } from "../../config.js";
import { getGroupPlan, groupPlanDaysRemaining, groupPlanExpiryLabel, isGroupPlanActive } from "../../services/groupPlans.js";
import { getVip, vipDaysRemaining, vipExpiryLabel } from "../../services/vip.js";
import { resolveAccess } from "../../services/access.js";
import { panelMessage } from "../../utils/formatMessage.js";

export default {
  name: "conta",
  description: "Mostra o estado do VIP privado ou do plano do grupo",
  commands: ["conta", "vip", "plano", "assinatura", "meu-vip"],
  usage: `${PREFIX}conta`,
  /**
   * @param {CommandHandleProps} props
   */
  handle: async ({ remoteJid, userLid, isGroup, isOwner, sendReply }) => {
    if (isOwner) {
      await sendReply(
        panelMessage({
          icone: "👑",
          titulo: "Acesso do dono",
          campos: ["Acesso total em qualquer chat, sem VIP."],
        }),
      );
      return;
    }

    if (isGroup) {
      const plan = getGroupPlan(remoteJid);
      const ativo = isGroupPlanActive(remoteJid);

      await sendReply(
        panelMessage({
          icone: ativo ? "⭐" : "🚫",
          titulo: ativo ? "VIP do grupo" : "Grupo sem VIP",
          campos: ativo
            ? [
                `📅 Válido até: ${groupPlanExpiryLabel(plan)}`,
                `⏳ Dias restantes: ${groupPlanDaysRemaining(plan)}`,
                "",
                "👥 Todos os membros usam as funções de membro.",
                "ℹ️ O VIP do grupo não dá acesso privado a ninguém.",
              ]
            : [
                "As funções de membro estão bloqueadas neste grupo.",
                "O VIP privado de um membro não vale em grupos.",
                "",
                `📩 Admins: *${PREFIX}pedir-ativacao*`,
                `👑 Dono: *${PREFIX}ativar-grupo 30*`,
              ],
        }),
      );
      return;
    }

    const jid = userLid || remoteJid;
    const vip = getVip(jid);
    const access = resolveAccess({ chatId: remoteJid, userId: jid, isGroup: false });

    await sendReply(
      panelMessage({
        icone: access.allowed ? "⭐" : "🚫",
        titulo: access.allowed ? "VIP privado ativo" : "Sem VIP privado",
        campos: access.allowed
          ? [
              `📅 Válido até: ${vipExpiryLabel(vip)}`,
              `⏳ Dias restantes: ${vipDaysRemaining(vip)}`,
              "",
              "✅ Podes usar downloads, IA, stickers e imagens no privado.",
              "ℹ️ Este VIP vale só no privado; não ativa grupos.",
            ]
          : [
              "As funções de membro exigem VIP privado ativo.",
              "O VIP vale só no privado; para grupos existe o VIP do grupo.",
              "",
              `📋 Tabela: *${PREFIX}tabela*`,
              `👑 Ativação: fala com o dono do bot`,
            ],
      }),
    );
  },
};
