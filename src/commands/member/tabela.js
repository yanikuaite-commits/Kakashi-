import { PREFIX } from "../../config.js";
import { InvalidParameterError } from "../../errors/index.js";
import { sendTabela } from "../../utils/richTable.js";

export default {
  name: "tabela",
  description: "Mostra a tabela principal de planos",
  commands: ["tabela", "tabelas", "precos"],
  usage: `${PREFIX}tabela`,
  /**
   * @param {CommandHandleProps} props
   */
  handle: async ({ socket, remoteJid, webMessage, fullArgs, sendReply, sendReact }) => {
    const argumento = String(fullArgs || "").trim().toLowerCase();

    if (argumento && !["1", "dias", "vip", "planos"].includes(argumento)) {
      throw new InvalidParameterError(
        `Usa *${PREFIX}tabela* para ver a tabela principal.`,
      );
    }

    await sendReact("📋");
    await sendTabela({
      socket,
      remoteJid,
      quoted: webMessage,
      sendReply,
      id: "dias",
    });
  },
};
