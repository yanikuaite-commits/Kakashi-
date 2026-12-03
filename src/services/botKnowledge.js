/**
 * Conhecimento do bot para a IA do chat.
 *
 * Sem isto a IA respondia "não sei" (ou pior, inventava) a perguntas como "como
 * usar?" ou "que comando baixa do TikTok?". Aqui construímos um guia com os
 * comandos REAIS (lidos do mesmo loader que o despacho usa) e as regras de
 * acesso VIP.
 *
 * A construção é cacheada: o catálogo de comandos não muda durante a execução e
 * não vale a pena reimportar ~175 ficheiros a cada pergunta.
 *
 * @author Dev Yanik
 */
import { BOT_NAME, PREFIX } from "../config.js";
import { readCommandImports } from "../utils/index.js";

/** Tipos de comando que valem a pena anunciar à IA (owner/dev ficam de fora). */
const TIPOS_PUBLICOS = ["member", "admin"];

/**
 * Amostras de desenvolvedor: vivem na pasta `member`, mas servem para quem
 * escreve comandos (a categoria `dev` do menu é restrita ao dono). Anunciá-las a
 * um membro comum seria ruído e prometeria funções que ele não tem.
 */
const EXEMPLOS_DEV = /^(enviar-|exemplo|exemplos-|funcoes-|obter-|raw-message)/;

/** Uma linha por comando, "nome: descrição". */
function linhaDoComando(comando) {
  const nome = comando.commands[0];
  const descricao = String(comando.description || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);

  return descricao ? `${nome}: ${descricao}` : nome;
}

/**
 * Catálogo de comandos, agrupado por tipo, com o nome canónico de cada um.
 *
 * @returns {Promise<string>} bloco de texto
 */
export async function commandCatalogText() {
  const imports = await readCommandImports();
  const blocos = [];

  for (const tipo of TIPOS_PUBLICOS) {
    const linhas = (imports[tipo] || [])
      .filter((comando) => comando?.commands?.length)
      .filter((comando) => !EXEMPLOS_DEV.test(comando.commands[0]))
      .map(linhaDoComando);

    if (linhas.length) {
      blocos.push(`[${tipo}]\n${linhas.join("\n")}`);
    }
  }

  return blocos.join("\n\n");
}

/** Regras de acesso VIP, sem fluxo de pagamento. */
export function accessGuideText() {
  return [
    "COMO FUNCIONA O ACESSO:",
    "- O bot NÃO usa créditos. O acesso é por VIP/dias.",
    "- VIP privado: vale só na conversa privada do usuário com o bot.",
    "- VIP de grupo: o dono ativa o grupo por dias; todos os membros usam nesse grupo.",
    "- O VIP privado NUNCA autoriza grupos; o VIP de grupo NUNCA autoriza o privado.",
    "- O dono do bot tem acesso total em qualquer chat.",
    "- A ativação é manual: o dono define os dias.",
    "- Sem VIP, o usuário só tem menu, ajuda, conta e tabela.",
    "",
    `Estado do VIP: ${PREFIX}conta.`,
    `Tabela principal: ${PREFIX}tabela.`,
    `Para ativar um grupo, o dono usa ${PREFIX}ativar-grupo 30 dentro do grupo.`,
  ].join("\n");
}

/**
 * Bloco completo de conhecimento (catálogo + acesso VIP), em cache.
 *
 * A cache guarda a PROMESSA, não o resultado: duas perguntas simultâneas no
 * arranque não podem importar os ~175 ficheiros de comando duas vezes.
 *
 * @returns {Promise<string>}
 */
export function botKnowledgeText() {
  if (!cache) {
    cache = construirConhecimento().catch((error) => {
      // A cache não guarda uma falha: a próxima pergunta tenta de novo.
      cache = null;
      throw error;
    });
  }

  return cache;
}

async function construirConhecimento() {
  const catalogo = await commandCatalogText();

  return [
    `SOBRE O ${BOT_NAME.toUpperCase()}:`,
    `- bot de WhatsApp com prefixo "${PREFIX}" (nos grupos pode haver prefixo próprio).`,
    `- ${PREFIX}menu abre o menu; ${PREFIX}help mostra os comandos; ${PREFIX}suporte é o suporte técnico.`,
    "- funções de membro exigem VIP privado ou VIP do grupo; o dono do bot tem acesso total.",
    "",
    "COMANDOS DISPONÍVEIS (nome: o que faz):",
    catalogo,
    "",
    accessGuideText(),
  ].join("\n");
}

let cache = null;

/** Só para os testes: descarta a cache. */
export function resetBotKnowledgeCache() {
  cache = null;
}
