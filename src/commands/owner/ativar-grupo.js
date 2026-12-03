import { PREFIX } from "../../config.js";
import { InvalidParameterError, WarningError } from "../../errors/index.js";
import {
  activateGroupPlan,
  deactivateGroupPlan,
  groupPlanDaysRemaining,
  groupPlanExpiryLabel,
  listActiveGroupPlans,
} from "../../services/groupPlans.js";
import { activateGroup } from "../../utils/database.js";
import { panelMessage } from "../../utils/formatMessage.js";

export default {
  name: "ativar-grupo",
  description: "Ativa ou renova o VIP de um grupo por dias (dono)",
  commands: ["ativar-grupo", "renovar-grupo", "desativar-grupo", "grupos-ativos"],
  usage: `${PREFIX}ativar-grupo 30 (dentro do grupo) | ${PREFIX}grupos-ativos`,
  /**
   * @param {CommandHandleProps} props
   */
  handle: async ({
    commandName,
    fullArgs,
    remoteJid,
    isGroup,
    sendReply,
    sendErrorReply,
  }) => {
    if (commandName === "gruposativos") {
      const ativos = listActiveGroupPlans();

      if (!ativos.length) {
        await sendReply(
          panelMessage({
            icone: "⭐",
            titulo: "Grupos VIP ativos",
            campos: ["Não há grupos VIP ativos."],
          }),
        );
        return;
      }

      const campos = ativos.flatMap((plan, index) => [
        `*${index + 1}. ${plan.groupJid}*`,
        `   ├ ⏳ ${groupPlanDaysRemaining(plan)} dias restantes`,
        `   └ 📅 Até ${groupPlanExpiryLabel(plan)}`,
      ]);

      await sendReply(
        panelMessage({
          icone: "⭐",
          titulo: `Grupos VIP ativos (${ativos.length})`,
          campos,
        }),
      );
      return;
    }

    if (!isGroup) {
      throw new WarningError(
        "Use este comando dentro do grupo que quer ativar. Ex: .ativar-grupo 30",
      );
    }

    if (commandName === "desativargrupo") {
      const resultado = deactivateGroupPlan(remoteJid, { by: "dono" });

      if (!resultado.ok) {
        await sendErrorReply("❌ Este grupo não tem VIP ativo para desativar.");
        return;
      }

      await sendReply("🚫 VIP do grupo desativado. As funções de membro ficam bloqueadas.");
      return;
    }

    const days = Number(
      fullArgs.trim().split(/\s+/).find((part) => /^\d+$/.test(part)) || 0,
    );

    if (!days) {
      throw new InvalidParameterError(
        `Informe quantos dias de VIP. Ex: ${PREFIX}ativar-grupo 30`,
      );
    }

    activateGroup(remoteJid);

    const resultado = activateGroupPlan(remoteJid, days, {
      by: "dono",
      note: "ativado pelo dono",
    });

    if (!resultado.ok) {
      await sendErrorReply("❌ Não consegui ativar o VIP do grupo. Verifica os dias.");
      return;
    }

    await sendReply(
      panelMessage({
        icone: "⭐",
        titulo: "VIP do grupo ativado",
        campos: [
          `⭐ Dias adicionados: ${days}`,
          `📅 Válido até: ${groupPlanExpiryLabel(resultado.plan)}`,
          `⏳ Dias restantes: ${groupPlanDaysRemaining(resultado.plan)}`,
          resultado.extended ? "🔁 Renovação somada ao plano atual." : "",
          "",
          "👥 Todos os membros podem usar as funções de membro.",
          "ℹ️ O VIP do grupo não dá acesso privado a ninguém.",
        ].filter(Boolean),
      }),
    );
  },
};
