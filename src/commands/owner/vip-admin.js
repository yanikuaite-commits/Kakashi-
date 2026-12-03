import { OWNER_LID, PREFIX } from "../../config.js";
import { InvalidParameterError } from "../../errors/index.js";
import {
  activateVip,
  listActiveVips,
  removeVip,
  vipDaysRemaining,
  vipExpiryLabel,
} from "../../services/vip.js";
import { onlyNumbers } from "../../utils/index.js";
import { panelMessage } from "../../utils/formatMessage.js";

export default {
  name: "vip-ativar",
  description: "Ativa, remove ou lista VIPs privados (dono)",
  commands: ["vip-ativar", "vip-remover", "vips-ativos"],
  usage: `${PREFIX}vip-ativar 30 @usuario | ${PREFIX}vip-remover @usuario | ${PREFIX}vips-ativos`,
  /**
   * @param {CommandHandleProps} props
   */
  handle: async ({
    commandName,
    fullArgs,
    isReply,
    replyLid,
    sendReply,
    sendErrorReply,
  }) => {
    if (commandName === "vipsativos") {
      const ativos = listActiveVips();

      if (!ativos.length) {
        await sendReply(
          panelMessage({
            icone: "⭐",
            titulo: "VIPs ativos",
            campos: ["Não há VIPs privados ativos."],
          }),
        );
        return;
      }

      const campos = ativos.flatMap((vip, index) => [
        `*${index + 1}. @${String(vip.jid).split("@")[0]}*`,
        `   ├ ⏳ ${vipDaysRemaining(vip)} dias restantes`,
        `   ├ 📅 Até ${vipExpiryLabel(vip)}`,
        `   └ 📦 ${vip.days} dias comprados`,
      ]);

      await sendReply(
        panelMessage({
          icone: "⭐",
          titulo: `VIPs ativos (${ativos.length})`,
          campos,
        }),
        ativos.map((vip) => vip.jid),
      );
      return;
    }

    const parts = fullArgs.trim().split(/\s+/).filter(Boolean);
    const mentioned = parts.find((part) => part.includes("@"));
    const targetLid = isReply
      ? replyLid
      : mentioned
        ? `${onlyNumbers(mentioned)}@lid`
        : "";

    if (!targetLid) {
      throw new InvalidParameterError(
        `Mencione o usuário ou responda a uma mensagem dele. Ex: ${PREFIX}vip-ativar 30 @usuario`,
      );
    }

    if (targetLid === OWNER_LID) {
      throw new InvalidParameterError("O dono do bot tem acesso total; não precisa de VIP.");
    }

    if (commandName === "vipremover") {
      const resultado = removeVip(targetLid, { by: "dono" });

      if (!resultado.ok) {
        await sendErrorReply(
          `❌ @${String(targetLid).split("@")[0]} não tem VIP para remover.`,
          [targetLid],
        );
        return;
      }

      await sendReply(
        `✅ *VIP removido!*\n\n👤 Usuário: @${String(targetLid).split("@")[0]}\n` +
          "O acesso privado volta a ficar bloqueado.",
        [targetLid],
      );
      return;
    }

    const days = Number(parts.find((part) => /^\d+$/.test(part)) || 0);

    if (!days) {
      throw new InvalidParameterError(
        `Informe quantos dias de VIP. Ex: ${PREFIX}vip-ativar 30 @usuario`,
      );
    }

    const resultado = activateVip(targetLid, days, {
      source: "manual",
      by: "dono",
      note: "ativado pelo dono",
    });

    if (!resultado.ok) {
      await sendErrorReply("❌ Não consegui ativar o VIP. Verifica os dias indicados.");
      return;
    }

    await sendReply(
      panelMessage({
        icone: "⭐",
        titulo: "VIP ativado",
        campos: [
          `👤 Usuário: @${String(targetLid).split("@")[0]}`,
          `⭐ Dias adicionados: ${days}`,
          `📅 Válido até: ${vipExpiryLabel(resultado.vip)}`,
          `⏳ Dias restantes: ${vipDaysRemaining(resultado.vip)}`,
          resultado.extended ? "🔁 Renovação somada ao plano atual." : "",
          "",
          "ℹ️ Vale só no privado; em grupos é preciso o VIP do grupo.",
        ].filter(Boolean),
      }),
      [targetLid],
    );
  },
};
