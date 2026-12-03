import { PREFIX } from "../../config.js";
import { createBackup, destinationLabel } from "../../services/backup.js";
import { saveBackupState } from "../../utils/database.js";

export default {
  name: "backup",
  description: "Salva os dados do bot na pasta local backups/.",
  commands: ["backup"],
  usage: `${PREFIX}backup [sessao]`,
  handle: async ({ args, sendWaitReply, sendSuccessReply }) => {
    // A sessão do Baileys (chaves privadas do pareamento) só sai daqui com
    // pedido explícito: quem tiver o ficheiro fala pelo número do bot.
    const includeAuth = args[0]?.toLowerCase() === "sessao";

    await sendWaitReply(
      includeAuth
        ? "Criando backup dos dados E da sessão do WhatsApp..."
        : "Criando backup dos dados...",
    );

    try {
      const result = await createBackup({ includeAuth });
      const destino = destinationLabel(result);
      saveBackupState({
        lastBackupAt: new Date().toISOString(),
        lastBackupOk: true,
        lastBackupError: "",
        lastDestination: result.destination || result.archivePath || "",
      });
      const poda = result.pruned
        ? `\n🗑️ ${result.pruned} backup(s) antigo(s) apagado(s) pela retenção.`
        : "";
      const sessao = result.includesSession
        ? "\n⚠️ Este backup inclui a SESSÃO do WhatsApp (chaves privadas): quem tiver o ficheiro fala pelo número do bot."
        : "\nA sessão do WhatsApp não foi incluída. Para a incluir, use o comando com `sessao` no fim.";

      await sendSuccessReply(`Backup salvo ${destino}.${poda}${sessao}`);
    } catch (error) {
      try {
        saveBackupState({
          lastBackupAt: new Date().toISOString(),
          lastBackupOk: false,
          lastBackupError: String(error.message || error).slice(0, 200),
          lastDestination: error.archivePath || "",
        });
      } catch {
        // O painel é secundário: uma falha ao gravar o estado não pode esconder
        // o erro real do backup.
      }

      // A gravação local pode falhar depois de o arquivo temporário existir
      // (disco cheio, permissão). Sem esta nota o dono pensava que não tinha
      // backup nenhum.
      if (error.archivePath) {
        throw new Error(
          `${error.message} O backup local ficou em ${error.archivePath}.`,
        );
      }
      throw error;
    }
  },
};
