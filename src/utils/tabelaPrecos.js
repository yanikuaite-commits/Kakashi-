/**
 * Tabela principal de planos (sem valores definidos).
 *
 * Este módulo é só dados e formatação: não fala com o WhatsApp nem com o
 * Baileys, para poder ser testado isoladamente. O envio fica em
 * `src/utils/richTable.js`.
 */

const DIAS = {
  id: "dias",
  titulo: "Tabela de planos",
  cabecalho: ["Dias", "Preço"],
  linhas: [],
  valores: [],
  comando: "tabela",
  resumo: "",
};

export const TABELAS = { dias: DIAS };

/** Ids na ordem em que a lista interativa os apresenta. */
export const TABELA_IDS = ["dias"];

/**
 * Tabela pelo id.
 *
 * @param {string} id "dias"
 * @returns {{id: string, titulo: string, cabecalho: string[], linhas: string[][], comando: string, resumo: string}|null}
 */
export function getTabela(id) {
  return TABELAS[String(id || "").trim().toLowerCase()] || null;
}

/**
 * Opções da lista interativa, na ordem de apresentação.
 *
 * @returns {Array<{numero: string, id: string, titulo: string, descricao: string, comando: string}>}
 */
export function tabelaOpcoes() {
  return TABELA_IDS.map((id, index) => {
    const tabela = TABELAS[id];
    return {
      numero: String(index + 1),
      id,
      titulo: `Tabela ${index + 1} — ${tabela.titulo.replace("Tabela de ", "")}`,
      descricao: tabela.resumo,
      comando: tabela.comando,
    };
  });
}

/**
 * Converte "1", "dias" ou "vip" no id da tabela.
 *
 * @param {string} valor
 * @returns {string|null}
 */
export function tabelaIdDoArgumento(valor) {
  const bruto = String(valor || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!bruto) return null;

  const numero = Number(bruto);
  if (Number.isInteger(numero) && numero >= 1 && numero <= TABELA_IDS.length) {
    return TABELA_IDS[numero - 1];
  }

  return getTabela(bruto)?.id || null;
}

/**
 * Tabela em texto alinhado, para o fallback quando o rich response não passa.
 *
 * @param {string} id
 * @returns {string}
 */
export function formatTabelaTexto(id) {
  const tabela = getTabela(id);
  if (!tabela) return "";

  const colunas = [tabela.cabecalho, ...tabela.linhas];
  const larguras = tabela.cabecalho.map((_, coluna) =>
    Math.max(...colunas.map((linha) => String(linha[coluna] ?? "").length)));

  return colunas
    .map((linha) =>
      linha
        .map((celula, coluna) =>
          coluna === linha.length - 1
            ? String(celula ?? "")
            : String(celula ?? "").padEnd(larguras[coluna]))
        .join("   ")
        .trimEnd())
    .join("\n");
}
