/**
 * Este script é responsável
 * por carregar os eventos
 * que serão escutados pelo
 * socket do WhatsApp.
 *
 * @author Dev Yanik
 */
import { onCall } from "./middlewares/onCall.js";
import { onMessagesUpsert } from "./middlewares/onMesssagesUpsert.js";
import { badMacHandler } from "./utils/badMacHandler.js";
import { errorLog } from "./utils/logger.js";

let processHandlersInstalled = false;

/**
 * `load` corre outra vez a cada reconexão. Registar os handlers de processo
 * dentro dele acumulava um par de listeners por reconexão (e o
 * `process.setMaxListeners(1500)` de `index.js` escondia o aviso). Basta um par
 * por processo: os handlers só registam, não dependem do socket.
 */
function installProcessHandlers() {
  if (processHandlersInstalled) return;
  processHandlersInstalled = true;

  process.on("uncaughtException", (error) => {
    if (badMacHandler.handleError(error, "uncaughtException")) {
      return;
    }
    errorLog(`Erro não capturado: ${error.message}`);
  });

  process.on("unhandledRejection", (reason) => {
    if (badMacHandler.handleError(reason, "unhandledRejection")) {
      return;
    }
    errorLog(`Promessa rejeitada não tratada: ${reason}`);
  });
}

export function load(socket) {
  installProcessHandlers();

  const safeEventHandler = async (callback, data, eventName) => {
    try {
      await callback(data);
    } catch (error) {
      if (badMacHandler.handleError(error, eventName)) {
        return;
      }
      errorLog(`Erro ao processar evento ${eventName}: ${error.message}`);
      if (error.stack) {
        errorLog(`Stack trace: ${error.stack}`);
      }
    }
  };

  socket.ev.on("messages.upsert", async (data) => {
    const startProcess = Date.now();
    safeEventHandler(
      () =>
        onMessagesUpsert({
          socket,
          messages: data.messages,
          startProcess,
        }),
      data,
      "messages.upsert",
    );
  });

  socket.ev.process((events) => {
    if (events?.call?.length) {
      safeEventHandler(
        () => onCall({ socket, calls: events.call }),
        events.call,
        "call",
      );
    }
  });
}
