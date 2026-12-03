import { PREFIX } from "../../config.js";
import { InvalidParameterError } from "../../errors/index.js";
import { getPrefix } from "../../utils/database.js";
import { formatMessage } from "../../utils/formatMessage.js";

const VIP_FLOW = `
O bot funciona por VIP.

⭐ *VIP privado* — vale só na tua conversa privada com o bot.
👥 *VIP de grupo* — o dono ativa o grupo por dias e todos os membros usam.

📌 Como ativar o VIP privado:
1️⃣ Fala com o dono do bot para combinar os dias
2️⃣ O dono ativa o teu VIP manualmente
3️⃣ O acesso fica ativo pelos dias definidos

📊 ${PREFIX}conta — vê o teu VIP e os dias restantes
ℹ️ O VIP privado NÃO vale em grupos. Para grupos, o dono usa ${PREFIX}ativar-grupo 30.
`;

export default {
  name: "help",
  description: "Ajuda sobre comandos, VIP privado e VIP de grupo",
  commands: ["help"],
  usage: `${PREFIX}help [categoria]`,
  /** @param {import("../../utils/loadCommonFunctions.js").CommonFunctions} props */
  handle: async ({ fullArgs, remoteJid, sendReply }) => {
    const prefix = getPrefix(remoteJid);
    const section = fullArgs.trim().toLowerCase();

    if (["vip", "plano", "planos", "conta", "assinatura"].includes(section)) {
      return sendReply(
        formatMessage({
          icone: "⭐",
          titulo: "VIP",
          campos: [VIP_FLOW.trim()],
        }),
      );
    }

    if (section) {
      const helpByCategory = {
        download: `Use comandos de download respondendo ou enviando links.

${prefix}baixar <link>
${prefix}instagram <link>
${prefix}facebook <link>
${prefix}tiktok <link>
${prefix}tiktok-audio <link>
${prefix}xtwitter <link>
${prefix}pinterest <link>

⭐ Downloads exigem VIP privado ativo (ou VIP do grupo, se estiveres num grupo).
📊 Vê o teu estado com ${prefix}conta.`.trim(),
      };

      const categoryIcons = { download: "📥" };
      const categoryTitles = { download: "Downloads" };

      const content = helpByCategory[section];
      if (!content) {
        throw new InvalidParameterError(
          `Categoria desconhecida. Usa ${prefix}help para ver o tema do VIP.`,
        );
      }

      return sendReply(
        formatMessage({
          icone: categoryIcons[section] || "📖",
          titulo: categoryTitles[section] || section,
          campos: [content],
        }),
      );
    }

    return sendReply(
      formatMessage({
        icone: "📖",
        titulo: "Ajuda",
        campos: [
          `${prefix}menu — ver categorias
${prefix}conta — estado do VIP privado ou do grupo
${prefix}tabela — tabela principal de planos
${prefix}help vip — como funciona o VIP

💡 Dica: para ver todos os comandos, usa ${prefix}menu.`,
        ],
      }),
    );
  },
};
