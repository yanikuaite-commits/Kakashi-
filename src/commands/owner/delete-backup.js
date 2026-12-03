import { PREFIX } from "../../config.js";
import { InvalidParameterError } from "../../errors/index.js";
import { deleteLocalBackups, listLocalBackups } from "../../services/backup.js";

export default {
  name: "delete-backup",
  description: "Apaga os backups locais guardados na pasta backups/.",
  commands: ["delete-backup", "apagar-backup"],
  usage: `${PREFIX}delete-backup [tudo|<id>]`,
  handle: async ({ args, sendWaitReply, sendSuccessReply }) => {
    const alvo = String(args[0] || "").toLowerCase();
    const id = /^\d+$/.test(alvo) ? Number(alvo) : 0;

    if (alvo && alvo !== "tudo" && !id) {
      throw new InvalidParameterError("Use `.delete-backup` para apagar todos ou `.delete-backup <id>` para apagar um.");
    }

    const backups = await listLocalBackups();

    if (!backups.length) {
      await sendSuccessReply("Não há backups locais para apagar.");
      return;
    }

    if (id) {
      const escolhido = backups.find((backup) => backup.id === id);
      if (!escolhido) {
        await sendSuccessReply(`Não existe backup local #${id}.`);
        return;
      }

      await sendWaitReply(`Apagando o backup local #${id}...`);
      const apagados = await deleteLocalBackups({ id });
      await sendSuccessReply(`${apagados} backup(s) apagado(s) de backups/.`);
      return;
    }

    await sendWaitReply("Apagando todos os backups locais...");
    const apagados = await deleteLocalBackups();
    await sendSuccessReply(
      `${apagados} backup(s) apagado(s) de backups/.\n\n` +
        "⚠️ Isto apaga o HISTÓRICO de backups, não os dados atuais.",
    );
  },
};
