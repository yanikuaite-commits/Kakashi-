/**
 * Direcionador
 * de comandos.
 *
 * @author Dev Yanik
 */
import { BOT_EMOJI, ONLY_GROUP_ID, PREFIX } from "../config.js";
import {
  DangerError,
  InvalidParameterError,
  WarningError,
} from "../errors/index.js";
import {
  moderationMessage,
  permissionMessage,
  usageMessage,
} from "./formatMessage.js";
import {
  checkPermission,
  hasTypeAndCommand,
  isAdmin,
  isBotOwner,
  isLink,
  isOwnerInPrivateChat,
  verifyPrefix,
} from "../middlewares/index.js";
import { processAutoSticker } from "../services/sticker.js";
import {
  accessDeniedMessage,
  commandRequiresAccess,
  resolveAccess,
} from "../services/access.js";
import { badMacHandler } from "./badMacHandler.js";
import { withDownloadNotifier } from "../services/downloadQueue.js";
import { withKakashiVoice } from "../services/kakashiVoice.js";
import { isBanned } from "../services/blacklist.js";
import {
  recordCommandUsage,
  recordEvent,
  recordEventThrottled,
} from "../services/activity.js";
import {
  checkRateLimit,
  isRateLimited,
  rateLimitMessage,
  registerCommandUse,
} from "../services/rateLimit.js";
import {
  getAutoResponderResponse,
  getPrefix,
  isBotEnabled,
  isCommandBlocked,
  isPrivateWhitelisted,
  isActiveAntiLinkGroup,
  isActiveAutoResponderGroup,
  isActiveAutoStickerGroup,
  isActiveGroup,
  isActiveOnlyAdmins,
  isPrefixlessEnabled,
} from "./database.js";
import { findCommandInMessage, onlyNumbers } from "./index.js";
import { errorLog } from "./logger.js";

/** Comandos que qualquer pessoa pode usar no privado, mesmo sem VIP. */
const PUBLIC_PRIVATE_COMMANDS = new Set([
  "menu",
  "help",
  "info",
  "ping",
  "meu-lid",
  "perfil",
  "suporte",
  "conta",
  "tabela",
  "vip",
  "plano",
  "assinatura",
]);

/** Comandos permitidos num grupo desativado (pedido/estado de ativação). */
const INACTIVE_GROUP_COMMANDS = new Set([
  "on",
  "pedir-ativacao",
  "grupo-status",
  "conta",
  "tabela",
  "menu",
  "help",
]);

/**
 * @param {CommandHandleProps} paramsHandler
 * @param {number} startProcess
 */
export async function dynamicCommand(paramsHandler, startProcess) {
  const {
    commandName,
    fullMessage,
    prefix,
    remoteJid,
    sendErrorReply,
    sendReact,
    sendReply,
    sendWarningReply,
    socket,
    userLid,
    webMessage,
  } = paramsHandler;

  const activeGroup = remoteJid.endsWith("@g.us") && isActiveGroup(remoteJid);
  const isPrivate = !remoteJid.endsWith("@g.us");
  // No chat privado não existe "participant", então o userLid vem vazio e o dono
  // é reconhecido também pelo próprio JID da conversa (ver OWNER_PRIVATE_ALL).
  const isOwner =
    isBotOwner({ userLid }) || (isPrivate && isOwnerInPrivateChat(webMessage));

  // Blacklist global: quem está banido não é atendido em lado nenhum. O dono
  // fica de fora para não se trancar fora do próprio bot (e para poder
  // desbanir quem banir por engano).
  if (!isOwner && isBanned(userLid || remoteJid)) {
    const alvo = userLid || remoteJid;
    recordEventThrottled({
      chave: `banido:${alvo}`,
      tipo: "acesso-negado",
      usuario: alvo,
      acao: "mensagem de usuário banido",
      resultado: "bloqueado",
    });
    return;
  }

  if (!isOwner && !isBotEnabled()) {
    return;
  }

  // O acesso é resolvido pelo chat: grupo usa o plano do grupo, privado usa o
  // VIP pessoal. O dono tem acesso total.
  const access = resolveAccess({
    chatId: remoteJid,
    userId: userLid || remoteJid,
    isGroup: !isPrivate,
    isOwner,
  });

  if (activeGroup && isActiveAntiLinkGroup(remoteJid) && isLink(fullMessage)) {
    if (!userLid) {
      return;
    }

    if (!(await isAdmin({ remoteJid, userLid, socket }))) {
      await socket.groupParticipantsUpdate(remoteJid, [userLid], "remove");

      await sendReply(
        moderationMessage({
          resumo: `🛡️ *@${onlyNumbers(userLid)}* foi removido do grupo.`,
          motivo: "enviou um link com o anti-link ativado",
        }),
        [userLid],
      );

      await socket.sendMessage(remoteJid, {
        delete: {
          remoteJid,
          fromMe: false,
          id: webMessage.key.id,
          participant: webMessage.key.participant,
        },
      });

      return;
    }
  }

  if (activeGroup && isActiveAutoStickerGroup(remoteJid)) {
    const processed = await processAutoSticker(paramsHandler);

    if (processed) {
      return;
    }
  }

  const groupPrefix = getPrefix(remoteJid);
  const prefixless = isPrivate || isPrefixlessEnabled(remoteJid);
  // O prefixo `!` é o "cantinho" dos clientes que não renderizam botões (iOS):
  // além de invocar o comando, pede a resposta em TEXTO. Sem ele, estes
  // utilizadores recebiam cards que não conseguem abrir.
  const textOnly = prefix === "!";
  const validPrefix =
    verifyPrefix(prefix, remoteJid) || textOnly || prefixless;

  // Quando o prefixless está ativo, se a mensagem não tinha o prefixo, ajustamos a forma de encontrar o comando simulando o prefixo do grupo
  let effectiveCommandName = commandName;
  let effectiveFullArgs = paramsHandler.fullArgs;
  let effectiveArgs = paramsHandler.args;

  if (prefixless && !verifyPrefix(prefix, remoteJid) && prefix !== "!" && fullMessage) {
    const resolvedPrefixless = await findCommandInMessage(fullMessage.startsWith(groupPrefix) ? fullMessage.slice(groupPrefix.length) : fullMessage, fullMessage);
    if (resolvedPrefixless && resolvedPrefixless.command) {
      effectiveCommandName = resolvedPrefixless.commandName;
      effectiveFullArgs = resolvedPrefixless.fullArgs;
      effectiveArgs = resolvedPrefixless.args;
    }
  }

  const resolved = validPrefix
    ? await findCommandInMessage(effectiveCommandName, effectiveFullArgs)
    : { type: "", command: null, commandName: effectiveCommandName, fullArgs: effectiveFullArgs, args: effectiveArgs };
  const { type, command } = resolved;
  const invocation = { ...paramsHandler, ...resolved, prefix: prefix || groupPrefix, textOnly };

  if (process.env.DEBUG_ACCESS) console.log("DBG", JSON.stringify({ isOwner, isPrivate, cmd: command?.name, type, remoteJid, access, wl: isPrivateWhitelisted(remoteJid) }));

  // No privado, quem não está no whitelist nem tem VIP só pode usar as portas
  // de entrada (menu, ajuda, conta e tabela). Sem isto, um cliente novo não
  // conseguia nem ver o estado do acesso.
  if (
    !isOwner &&
    isPrivate &&
    !isPrivateWhitelisted(remoteJid) &&
    !access.allowed &&
    !PUBLIC_PRIVATE_COMMANDS.has(command?.name)
  ) {
    return;
  }

  if (!isOwner && (isCommandBlocked(commandName) || command?.commands.some(isCommandBlocked))) {
    return;
  }

  if (ONLY_GROUP_ID && ONLY_GROUP_ID !== remoteJid && !(isOwner && isPrivate)) {
    return;
  }

  if (activeGroup) {
    if (
      !validPrefix ||
      !hasTypeAndCommand({ type, command })
    ) {
      if (isActiveAutoResponderGroup(remoteJid)) {
        const response = getAutoResponderResponse(fullMessage);

        if (response) {
          await sendReply(response);
        }
      }

      if (fullMessage.toLocaleLowerCase().includes("prefixo")) {
        await sendReact(BOT_EMOJI);
        const groupPrefix = getPrefix(remoteJid);
        await sendReply(
          `O padrão é: ${groupPrefix}\nUse ${groupPrefix}menu para ver os comandos disponíveis!`
        );
      }

      return;
    }

    if (!(await checkPermission({ type, ...invocation }))) {
      await sendErrorReply(
        permissionMessage("🚫 Você não tem permissão para executar este comando!")
      );
      return;
    }

    if (
      isActiveOnlyAdmins(remoteJid) &&
      !(await isAdmin({ remoteJid, userLid, socket }))
    ) {
      await sendWarningReply(permissionMessage());
      return;
    }
  }

  if (!isOwner && !activeGroup && remoteJid.endsWith("@g.us")) {
    if (
      validPrefix &&
      hasTypeAndCommand({ type, command })
    ) {
      if (!INACTIVE_GROUP_COMMANDS.has(command.name)) {
        await sendWarningReply(
          "Este grupo está desativado! Peça ao dono do bot ativar o VIP do grupo."
        );
        return;
      }

      if (!(await checkPermission({ type, ...invocation }))) {
        await sendErrorReply(
          permissionMessage("🚫 Você não tem permissão para executar este comando!")
        );
        return;
      }
    } else {
      return;
    }
  }

  if (!validPrefix) {
    return;
  }

  if (fullMessage === groupPrefix) {
    await sendReact(BOT_EMOJI);
    await sendReply(
      `Este é meu prefixo! Use ${groupPrefix}menu para ver os comandos disponíveis!`
    );

    return;
  }

  if (!hasTypeAndCommand({ type, command })) {
    if (!prefix && !prefixless) return;
    // No modo prefixless, ignora silenciosamente mensagens que não são comandos.
    // Só responde quando há prefixo explícito (erro normal) ou quando a mensagem
    // é claramente um comando que não existe.
    if (prefixless && !prefix && !fullMessage.startsWith(groupPrefix)) return;
    await sendWarningReply(
      `Comando não encontrado! Use ${groupPrefix}menu para ver os comandos disponíveis!`
    );
    return;
  }

  if (isPrivate && !isOwner && type !== "member") {
    await sendErrorReply(permissionMessage("🚫 Você não tem permissão para executar este comando!"));
    return;
  }

  const accountId = isOwner ? null : userLid || remoteJid;

  // Funções de membro exigem VIP privado (no privado) ou plano do grupo. O
  // dono nunca é bloqueado. Navegação, ajuda e moderação continuam livres.
  if (type === "member" && !isOwner && commandRequiresAccess(command) && !access.allowed) {
    await sendReply(accessDeniedMessage({ access, prefix: groupPrefix }));
    return;
  }

  // Anti-flood: só para os comandos que gastam recursos caros. Continua a ser
  // a proteção contra spam; o VIP não remove o anti-flood.
  if (accountId && isRateLimited(command)) {
    const travado = checkRateLimit(accountId, { isOwner });

    if (!travado.ok) {
      await sendReply(
        rateLimitMessage({
          commandName: command.name,
          reason: travado.reason,
          retryInSeconds: travado.retryInSeconds,
          count: travado.count,
          limit: travado.limit,
        }),
      );

      return;
    }
  }

  // Só conta para o anti-flood o que foi efetivamente autorizado.
  if (accountId && isRateLimited(command)) {
    registerCommandUse(accountId);
  }

  // Estatísticas do painel: também só o que foi autorizado. Registar antes das
  // verificações encheria o top de comandos com tentativas recusadas.
  recordCommandUsage({
    comando: command.name,
    usuario: accountId || "dono",
    nome: webMessage?.pushName || "",
    grupo: activeGroup ? remoteJid : "",
  });

  try {
    await withDownloadNotifier(
      sendReply,
      () =>
        withKakashiVoice(
          paramsHandler.sendAudioFromFile,
          () =>
            command.handle({
              ...invocation,
              type,
              startProcess,
              isOwner,
            }),
        ),
      // O dono tem prioridade na fila: um ajuste urgente não fica atrás de
      // downloads de membros.
      { priority: isOwner },
    );
  } catch (error) {
    recordEvent({
      tipo: "erro",
      usuario: accountId || "dono",
      acao: `comando ${command.name}: ${error.message}`,
      resultado: "erro",
    });

    if (badMacHandler.handleError(error, `command:${command?.name}`)) {
      await sendWarningReply(
        "Erro temporário de sincronização. Tente novamente em alguns segundos."
      );
      return;
    }

    if (badMacHandler.isSessionError(error)) {
      errorLog(
        `Erro de sessão durante execução de comando ${command?.name}: ${error.message}`
      );
      await sendWarningReply(
        "Erro de comunicação. Tente executar o comando novamente."
      );
      return;
    }

    if (error instanceof InvalidParameterError) {
      const usage = command?.usage?.split("\n")[0];
      const prettyUsage =
        usage && usage.startsWith(PREFIX)
          ? `${groupPrefix}${usage.slice(PREFIX.length)}`
          : usage;

      await sendWarningReply(
        usageMessage({ usage: prettyUsage, detalhe: error.message }),
      );
    } else if (error instanceof WarningError) {
      await sendWarningReply(error.message);
    } else if (error instanceof DangerError) {
      await sendErrorReply(error.message);
    } else if (error.isAxiosError) {
      const messageText = error.response?.data?.message || error.message;
      const url = error.config?.url || "URL não disponível";

      const isSpiderAPIError = url.includes("api.spiderx.com.br");

      await sendErrorReply(
        `Chamada remota falhou (${isSpiderAPIError ? "Spider X API" : url}) no comando ${command.name}: ${messageText}`,
      );
    } else {
      errorLog("Erro ao executar comando", error);
      await sendErrorReply(`No comando ${command.name}: ${error.message}`);
    }
  }
}
