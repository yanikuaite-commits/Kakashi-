import assert from "node:assert/strict";
import { test } from "node:test";
import { generateWAMessageContent } from "baileys";
import {
  clearInteractiveMenu,
  copyButton,
  createInteractiveActionId,
  handleInteractiveMenuReply,
  INTERACTIVE_MENU_TTL_MS,
  numberedFallback,
  ownerButton,
  ownerWhatsAppUrl,
  sendInteractiveWithFallback,
  singleSelectButton,
  singleSelectList,
  textOnlyBody,
  urlButton,
} from "../utils/interactive.js";
import { RODAPE, withFooter } from "../utils/formatMessage.js";

import { __setMessageThemeForTests } from "../utils/formatMessage.js";

// Este ficheiro assegura o tema "galaxy" (o padrão do bot é "plain").
__setMessageThemeForTests(false);

test("interactive builders preserve IDs and produce Baileys payloads", () => {
  // Nesta base só single_select e cta_url renderizam: quick_reply é proibido.
  const listaBtn = singleSelectButton("Abrir", [
    { title: "Opções", rows: [{ id: "menu:open", title: "Abrir" }] },
  ]);
  assert.equal(listaBtn.name, "single_select");
  const listaParams = JSON.parse(listaBtn.buttonParamsJson);
  assert.equal(listaParams.sections[0].rows[0].id, "menu:open");
  assert.equal(urlButton("Canal", "https://example.com").name, "cta_url");
  assert.equal(urlButton("Canal", "javascript:alert(1)"), null);
  assert.equal(copyButton("Copiar", "https://example.com").name, "cta_copy");
  assert.equal(urlButton("Canal", "http://example.com"), null);
  assert.equal(singleSelectList({ text: "Escolhe", title: "Menu", sections: [] }).buttonText, "Selecionar");
});

test("botão do dono abre o privado com o número normalizado", () => {
  // Só os dígitos entram no wa.me; a formatação humana é aceita.
  assert.equal(ownerWhatsAppUrl("+258 (84) 123-4567"), "https://wa.me/258841234567");
  assert.equal(ownerWhatsAppUrl("258834788141"), "https://wa.me/258834788141");

  // Sem número (ou sem dígitos) o botão é escondido.
  assert.equal(ownerWhatsAppUrl(""), "");
  assert.equal(ownerWhatsAppUrl("   "), "");
  assert.equal(ownerWhatsAppUrl("sem-numeros"), "");
  assert.equal(ownerButton({ numero: "" }), null);

  const botao = ownerButton({ numero: "258834788141" });
  assert.equal(botao.name, "cta_url");
  assert.deepEqual(JSON.parse(botao.buttonParamsJson), {
    display_text: "👑 Dono",
    url: "https://wa.me/258834788141",
  });

  // O label pode ser trocado sem mudar o destino.
  const comLabel = ownerButton({ numero: "258834788141", label: "📢 Canal (dono)" });
  assert.equal(JSON.parse(comLabel.buttonParamsJson).display_text, "📢 Canal (dono)");
  assert.equal(JSON.parse(comLabel.buttonParamsJson).url, "https://wa.me/258834788141");
});

test("botão do dono usa o número configurado por padrão", () => {
  // MAIN_MENU_OWNER_NUMBER está definido no config (dono do bot).
  const botao = ownerButton();
  assert.ok(botao);
  assert.equal(JSON.parse(botao.buttonParamsJson).url, ownerWhatsAppUrl());
  assert.match(ownerWhatsAppUrl(), /^https:\/\/wa\.me\/\d+$/);
});

test("simple and native buttons include required native-flow metadata", async () => {
  const contents = await Promise.all([
    generateWAMessageContent(
      {
        text: "Teste",
        buttons: [{ buttonId: "kmenu:test", buttonText: { displayText: "Abrir" } }],
      },
      {},
    ),
    generateWAMessageContent(
      {
        text: "Teste",
        interactiveButtons: [
          singleSelectButton("Abrir", [
            { title: "Opções", rows: [{ id: "kmenu:test", title: "Abrir" }] },
          ]),
        ],
      },
      {},
    ),
  ]);

  for (const content of contents) {
    const flow = content.viewOnceMessage.message.interactiveMessage.nativeFlowMessage;
    assert.equal(flow.messageVersion, 1);
    assert.equal(flow.messageParamsJson, "{}");
    assert.match(flow.buttons[0].buttonParamsJson, /kmenu:test/);
  }
});

test("envio interativo usa fallback numerado quando o envio falha", async () => {
  let fallback;
  const sent = await sendInteractiveWithFallback({
    socket: { sendMessage: async () => { throw new Error("sem suporte"); } },
    chatId: "grupo@g.us",
    content: { text: "menu" },
    fallbackText: numberedFallback([
      { number: "1", title: "Áudio" },
      { number: "2", title: "Documento" },
    ]),
    sendReply: async (text) => { fallback = text; },
  });

  assert.equal(sent, true);
  assert.match(fallback, /1\. Áudio/);
  assert.match(fallback, /2\. Documento/);
  assert.match(fallback, /Responde apenas com o número/);
});

test("envio interativo propaga falha quando o fallback também falha", async () => {
  await assert.rejects(sendInteractiveWithFallback({
    socket: { sendMessage: async () => { throw new Error("sem suporte"); } },
    chatId: "grupo@g.us",
    content: { text: "menu" },
    fallbackText: "Escolhe 1",
    sendReply: async () => { throw new Error("sem conexão"); },
  }), /Falha no menu interativo e no fallback: sem suporte/);
});

test("fallback tenta envio direto se sendReply falhar", async () => {
  const sentMessages = [];
  const sent = await sendInteractiveWithFallback({
    socket: {
      sendMessage: async (_chatId, content) => {
        if (content.text !== "menu") sentMessages.push(content);
        else throw new Error("sem suporte interativo");
      },
    },
    chatId: "grupo-fallback-direto@g.us",
    content: { text: "menu" },
    fallbackText: "1. Opção",
    sendReply: async () => { throw new Error("presença indisponível"); },
  });

  assert.equal(sent, true);
  assert.equal(sentMessages.length, 1);
  assert.ok(sentMessages[0].text.endsWith(RODAPE));
  assert.match(sentMessages[0].text, /1\. Opção/);
});

test("rodapé fica no fim e dentro do limite máximo do WhatsApp", () => {
  const formatted = withFooter("x".repeat(5000));
  assert.ok(formatted.endsWith(RODAPE));
  assert.ok(formatted.length <= 4096);
  assert.equal(withFooter(`mensagem\n\n${RODAPE}`), `mensagem\n\n${RODAPE}`);
});

test("menus interativos só aceitam o autor e fallback numérico preserva o ID", async () => {
  const replies = [];
  const sendReply = async (text) => replies.push(text);
  const menuText = "!exemplo-gatilho opcao1";

  assert.equal(INTERACTIVE_MENU_TTL_MS, 120_000);
  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => {} },
    chatId: "menu-owner-test@g.us",
    ownerId: "autor",
    content: { buttons: [{ buttonId: menuText }] },
    sendReply,
  });

  const unauthorized = await handleInteractiveMenuReply({
    chatId: "menu-owner-test@g.us",
    senderId: "outra-pessoa",
    text: menuText,
    sendReply,
  });
  assert.deepEqual(unauthorized, { handled: true });
  assert.match(replies.at(-1), /só essa pessoa pode escolher/i);

  const ownerSelection = await handleInteractiveMenuReply({
    chatId: "menu-owner-test@g.us",
    senderId: "autor",
    text: menuText,
    sendReply,
  });
  assert.deepEqual(ownerSelection, { handled: false });

  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => {} },
    chatId: "menu-owner-test@g.us",
    ownerId: "segundo-autor",
    content: { buttons: [{ buttonId: menuText }] },
    sendReply,
  });
  const secondOwnerSelection = await handleInteractiveMenuReply({
    chatId: "menu-owner-test@g.us",
    senderId: "segundo-autor",
    text: menuText,
    sendReply,
  });
  assert.deepEqual(secondOwnerSelection, { handled: false });

  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => { throw new Error("fallback"); } },
    chatId: "menu-number-owner-test@g.us",
    ownerId: "autor",
    content: { buttons: [{ buttonId: menuText }] },
    fallbackText: "1. Opção 1",
    fallbackActions: [{ number: "1", id: menuText }],
    sendReply,
  });
  const respostasAntes = replies.length;
  const unauthorizedNumber = await handleInteractiveMenuReply({
    chatId: "menu-number-owner-test@g.us",
    senderId: "outra-pessoa",
    text: "1",
    sendReply,
  });
  // Um "1" de terceiros é conversa comum: não executa nada e não responde.
  assert.equal(unauthorizedNumber, null);
  assert.equal(replies.length, respostasAntes);

  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => { throw new Error("fallback"); } },
    chatId: "menu-number-test@g.us",
    ownerId: "autor",
    content: { buttons: [{ buttonId: menuText }] },
    fallbackText: "1. Opção 1",
    fallbackActions: [{ number: "1", id: menuText }],
    sendReply,
  });

  const numberedSelection = await handleInteractiveMenuReply({
    chatId: "menu-number-test@g.us",
    senderId: "autor",
    text: "1",
    sendReply,
  });
  assert.deepEqual(numberedSelection, {
    handled: false,
    selectedId: menuText,
  });
});

test("card enviado com sucesso também regista o fallback numérico", async () => {
  const replies = [];
  const menuText = "!exemplo-card-opcao";

  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => ({ key: { id: "ok" } }) },
    chatId: "menu-card-number@g.us",
    ownerId: "autor",
    content: { buttons: [{ buttonId: menuText }] },
    fallbackText: "1. Opção 1",
    fallbackActions: [{ number: "1", id: menuText }],
    sendReply: async (text) => replies.push(text),
  });

  // O card abriu, mas o utilizador preferiu responder "1": o número tem de
  // funcionar na mesma. Antes só era registado quando o card falhava.
  const selection = await handleInteractiveMenuReply({
    chatId: "menu-card-number@g.us",
    senderId: "autor",
    text: "1",
    sendReply: async (text) => replies.push(text),
  });

  assert.deepEqual(selection, { handled: false, selectedId: menuText });
});

test("número de outro membro não faz o bot responder no grupo", async () => {
  const chatId = "menu-terceiro@g.us";
  const replies = [];

  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => ({ key: { id: "ok" } }) },
    chatId,
    ownerId: "autor",
    content: { buttons: [{ buttonId: "!exemplo" }] },
    fallbackText: "1. Opção 1",
    fallbackActions: [{ number: "1", id: "!exemplo" }],
    sendReply: async (text) => replies.push(text),
  });

  const selection = await handleInteractiveMenuReply({
    chatId,
    senderId: "outro-membro",
    text: "1",
    sendReply: async (text) => replies.push(text),
  });

  assert.equal(selection, null, "conversa comum é ignorada em silêncio");
  assert.deepEqual(replies, [], "o bot não comenta o '1' de terceiros");
});

test("menu curto não apaga um menu de prazo longo no mesmo chat", async () => {
  const chatId = "menu-pagamento@s.whatsapp.net";
  const ownerId = "dono";
  const longToken = "!confirmar-pagamento";

  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => ({ key: { id: "ok" } }) },
    chatId,
    ownerId,
    content: { buttons: [{ buttonId: longToken }] },
    fallbackText: "1. Confirmar",
    fallbackActions: [{ number: "1", id: longToken }],
    ttlMs: 10 * 60 * 60 * 1000,
    sendReply: async () => {},
  });

  // Abrir o menu principal no mesmo chat não pode matar a confirmação de
  // pagamento, que vale 10 horas.
  clearInteractiveMenu(chatId, ownerId);

  const selection = await handleInteractiveMenuReply({
    chatId,
    senderId: ownerId,
    text: "1",
    sendReply: async () => {},
  });

  assert.deepEqual(selection, { handled: false, selectedId: longToken });
});

test("modo texto (prefixo !) envia o texto sem tentar o card", async () => {
  const tentativas = [];
  const replies = [];

  const sent = await sendInteractiveWithFallback({
    socket: {
      sendMessage: async (_chatId, content) => {
        tentativas.push(content);
      },
    },
    chatId: "texto-only@g.us",
    ownerId: "autor",
    content: {
      text: "card",
      interactiveButtons: [singleSelectButton("Abrir", [
        { title: "Opções", rows: [{ id: "kmenu:1", title: "Um" }] },
      ])],
    },
    fallbackText: numberedFallback([
      { number: "1", title: "Um" },
      { number: "2", title: "Dois" },
    ]),
    fallbackActions: [
      { number: "1", id: "kmenu:1" },
      { number: "2", id: "kmenu:2" },
    ],
    sendReply: async (text) => replies.push(text),
    textOnly: true,
  });

  assert.equal(sent, true);
  assert.deepEqual(tentativas, [], "não gasta uma mensagem num card que o cliente não abre");
  assert.equal(replies.length, 1);
  // O aviso de falha do card não faz sentido quando o texto foi pedido.
  assert.doesNotMatch(replies[0], /Não consegui abrir o menu interativo/);
  assert.match(replies[0], /1\. Um/);
  assert.match(replies[0], /2\. Dois/);
  assert.match(replies[0], /Responde apenas com o número/);

  // A escolha por número funciona tal como no fallback.
  const escolha = await handleInteractiveMenuReply({
    chatId: "texto-only@g.us",
    senderId: "autor",
    text: "1",
    sendReply: async (text) => replies.push(text),
  });
  assert.deepEqual(escolha, { handled: false, selectedId: "kmenu:1" });
});

test("modo texto sem ownerId ainda entrega a lista numerada", async () => {
  const replies = [];
  const sent = await sendInteractiveWithFallback({
    socket: { sendMessage: async () => {} },
    chatId: "texto-sem-dono@g.us",
    content: { text: "card" },
    fallbackText: numberedFallback([{ number: "1", title: "Único" }]),
    sendReply: async (text) => replies.push(text),
    textOnly: true,
  });

  assert.equal(sent, true);
  assert.equal(replies.length, 1);
  assert.match(replies[0], /1\. Único/);
  assert.doesNotMatch(replies[0], /Não consegui abrir o menu interativo/);
});

test("textOnlyBody só remove o aviso do card", () => {
  assert.equal(textOnlyBody("1. Um\n\nEscolhe 👇"), "1. Um\n\nEscolhe 👇");
  assert.equal(
    textOnlyBody("Não consegui abrir o menu interativo 😕\n\n1. Um\n\nEscolhe 👇"),
    "1. Um\n\nEscolhe 👇",
  );
  assert.equal(textOnlyBody(""), "");
  assert.equal(textOnlyBody(undefined), "");
});

test("token consumido não pode ser reutilizado depois do menu", async () => {
  const replies = [];
  const token = createInteractiveActionId();
  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => {} },
    chatId: "menu-expiry-test@g.us",
    ownerId: "autor",
    content: { buttons: [{ buttonId: token, buttonText: { displayText: "Abrir" } }] },
    responseMappings: [{ id: token, target: ".exemplo-gatilho opcao1" }],
    sendReply: async (text) => replies.push(text),
  });

  const firstClick = await handleInteractiveMenuReply({
    chatId: "menu-expiry-test@g.us",
    senderId: "autor",
    text: token,
    sendReply: async (text) => replies.push(text),
  });
  assert.deepEqual(firstClick, {
    handled: false,
    selectedId: ".exemplo-gatilho opcao1",
  });

  const staleClick = await handleInteractiveMenuReply({
    chatId: "menu-expiry-test@g.us",
    senderId: "autor",
    text: token,
    sendReply: async (text) => replies.push(text),
  });
  assert.deepEqual(staleClick, { handled: true });
  assert.match(replies.at(-1), /expirou/i);
});

test("menu curto no mesmo chat não encurta o prazo de um menu longo", async () => {
  const chatId = "menu-prazo-combinado@g.us";
  const tokenPagamento = createInteractiveActionId();
  const tokenPainel = createInteractiveActionId();
  const replies = [];

  // Confirmação de pagamento: prazo longo (o real são 10 horas).
  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => {} },
    chatId,
    ownerId: "dono",
    content: { buttons: [{ buttonId: tokenPagamento }] },
    responseMappings: [{ id: tokenPagamento, target: ".recarga-confirmar abc" }],
    sendReply: async (text) => replies.push(text),
    ttlMs: 10_000,
  });

  // Menu curto no MESMO chat/dono: não pode matar o prazo do anterior.
  await sendInteractiveWithFallback({
    socket: { sendMessage: async () => {} },
    chatId,
    ownerId: "dono",
    content: { buttons: [{ buttonId: tokenPainel }] },
    responseMappings: [{ id: tokenPainel, target: ".painel" }],
    sendReply: async (text) => replies.push(text),
    ttlMs: 50,
  });

  await new Promise((resolve) => setTimeout(resolve, 120));

  const escolha = await handleInteractiveMenuReply({
    chatId,
    senderId: "dono",
    text: tokenPagamento,
    sendReply: async (text) => replies.push(text),
  });

  assert.deepEqual(escolha, {
    handled: false,
    selectedId: ".recarga-confirmar abc",
  });
  assert.equal(replies.length, 0);
});
