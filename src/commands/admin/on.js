import { PREFIX } from "../../config.js";
import { WarningError } from "../../errors/index.js";
import { activateGroup } from "../../utils/database.js";
import { isGroupPlanActive } from "../../services/groupPlans.js";

export default {
  name: "on",
  description: "Reativa o bot no grupo quando o VIP do grupo já está ativo",
  commands: ["on"],
  usage: `${PREFIX}on`,
  /**
   * @param {CommandHandleProps} props
   */
  handle: async ({ sendReply, sendSuccessReply, remoteJid, isGroup }) => {
    if (!isGroup) {
      throw new WarningError("Este comando deve ser usado dentro de um grupo.");
    }

    if (!isGroupPlanActive(remoteJid)) {
      await sendReply(
        "🚫 Este grupo não tem VIP ativo. A ativação é feita pelo dono do bot.\n\n" +
          `📩 Pede com *${PREFIX}pedir-ativacao* ou fala com o dono.`,
      );
      return;
    }

    activateGroup(remoteJid);
    await sendSuccessReply("Bot ativado no grupo!");
  },
};
