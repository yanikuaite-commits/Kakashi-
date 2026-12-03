/**
 * Testes da tabela principal de planos (dados e formatação).
 *
 * A tabela existe, mas fica em branco: os valores são definidos pelo dono
 * fora do bot. Não deve haver preços nem planos fixos no código.
 *
 * @author Dev Yanik
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTableRows } from "../utils/richTable.js";
import {
  TABELA_IDS,
  TABELAS,
  formatTabelaTexto,
  getTabela,
  tabelaIdDoArgumento,
  tabelaOpcoes,
} from "../utils/tabelaPrecos.js";

test("a tabela principal existe e está em branco", () => {
  assert.deepEqual(TABELAS.dias.linhas, []);
  assert.deepEqual(TABELAS.dias.cabecalho, ["Dias", "Preço"]);
  assert.deepEqual(TABELAS.dias.valores, []);
});

test("só existe uma tabela, a principal", () => {
  assert.deepEqual(TABELA_IDS, ["dias"]);
  assert.deepEqual(Object.keys(TABELAS), ["dias"]);
  assert.equal(TABELAS.creditos, undefined);
});

test("tabelaOpcoes numera a única tabela", () => {
  const opcoes = tabelaOpcoes();
  assert.deepEqual(opcoes.map(({ numero }) => numero), ["1"]);
  assert.deepEqual(opcoes.map(({ id }) => id), ["dias"]);
  assert.equal(opcoes[0].comando, "tabela");
});

test("tabelaIdDoArgumento aceita número e nome, e recusa o resto", () => {
  assert.equal(tabelaIdDoArgumento("1"), "dias");
  assert.equal(tabelaIdDoArgumento("dias"), "dias");
  assert.equal(tabelaIdDoArgumento("2"), null);
  assert.equal(tabelaIdDoArgumento("creditos"), null);
  assert.equal(tabelaIdDoArgumento("3"), null);
  assert.equal(tabelaIdDoArgumento(""), null);
});

test("getTabela devolve null para id desconhecido", () => {
  assert.equal(getTabela("dias")?.titulo, "Tabela de planos");
  assert.equal(getTabela("creditos"), null);
  assert.equal(getTabela("inexistente"), null);
});

test("formatTabelaTexto mostra só o cabeçalho quando não há linhas", () => {
  assert.equal(formatTabelaTexto("dias"), "Dias   Preço");
  assert.equal(formatTabelaTexto("inexistente"), "");
});

test("buildTableRows marca só a primeira linha como cabeçalho", () => {
  const rows = buildTableRows([["A", "B"], ["1", "2"], ["3", "4"]]);
  assert.deepEqual(rows.map(({ isHeading }) => isHeading), [true, false, false]);
  assert.deepEqual(rows[0].items, ["A", "B"]);
  assert.deepEqual(rows[2].items, ["3", "4"]);
});
