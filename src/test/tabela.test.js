/**
 * Testes do comando `tabela`: mantém só a tabela principal, vazia.
 *
 * @author Dev Yanik
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { OWNER_LID } from "../config.js";
import { __setMessageThemeForTests } from "../utils/formatMessage.js";

__setMessageThemeForTests(false);
import command from "../commands/member/tabela.js";

const chatId = "tabela-test@g.us";

function fakeSocket({ falharRich = false } = {}) {
  const ricos = [];
  return {
    ricos,
    sendMessage: async () => ({ key: { id: "msg" } }),
    relayMessage: async (_remoteJid, message) => {
      if (falharRich) throw new Error("relay indisponível");
      ricos.push(message);
      return {};
    },
  };
}

async function abrirTabela(socket, fullArgs = "") {
  await command.handle({
    socket,
    remoteJid: chatId,
    userLid: OWNER_LID,
    webMessage: { key: { remoteJid: chatId }, pushName: "Pessoa" },
    fullArgs,
    sendReply: async () => {},
    sendReact: async () => {},
    prefix: ".",
  });
  return socket;
}

test("o comando tabela envia a tabela principal sem planos", async () => {
  const socket = await abrirTabela(fakeSocket());
  const texto = JSON.stringify(socket.ricos[0]);
  assert.ok(texto.includes("Dias") && texto.includes("Preço"));
  assert.equal(texto.includes("20 MT"), false);
  assert.equal(texto.includes("7 dias"), false);
});

test(".tabela 1, .tabela dias e .tabela vip enviam a mesma tabela", async () => {
  for (const argumento of ["1", "dias", "vip"]) {
    const socket = await abrirTabela(fakeSocket(), argumento);
    assert.equal(socket.ricos.length, 1, argumento);
  }
});

test(".tabela com valor inválido avisa em vez de enviar", async () => {
  await assert.rejects(
    abrirTabela(fakeSocket(), "99"),
    /tabela principal/,
  );
});

test("quando o rich response falha, a tabela cai no texto", async () => {
  const enviados = [];
  const socket = {
    sendMessage: async (_chatId, content) => {
      enviados.push(content);
      return { key: { id: "x" } };
    },
    relayMessage: async () => {
      throw new Error("relay indisponível");
    },
  };

  await command.handle({
    socket,
    remoteJid: chatId,
    webMessage: { key: { remoteJid: chatId } },
    sendReply: async (texto) => enviados.push(texto),
    sendReact: async () => {},
  });

  const texto = enviados.map((item) => JSON.stringify(item)).join("\n");
  assert.ok(texto.includes("Dias"), "o fallback mantém o cabeçalho");
  assert.equal(texto.includes("20 MT"), false, "não deve haver preços");
});
