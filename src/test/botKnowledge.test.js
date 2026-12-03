/**
 * Testes do conhecimento do bot injetado na IA (comandos + acesso VIP).
 *
 * @author Dev Yanik
 */
import assert from "node:assert";
import { describe, it } from "node:test";
import {
  botKnowledgeText,
  commandCatalogText,
  accessGuideText,
  resetBotKnowledgeCache,
} from "../services/botKnowledge.js";
import { PREFIX } from "../config.js";

describe("catálogo de comandos", () => {
  it("lista comandos reais de membro e de admin", async () => {
    const catalogo = await commandCatalogText();

    assert.match(catalogo, /\[member\]/);
    assert.match(catalogo, /\[admin\]/);
    // Comandos que existem mesmo no projeto.
    assert.match(catalogo, /^anime: /m);
    assert.match(catalogo, /^tabela: /m);
    assert.ok(!/^pagamento: /m.test(catalogo));
    assert.match(catalogo, /^ban: /m);
  });

  it("não anuncia as amostras de desenvolvedor ao membro comum", async () => {
    const catalogo = await commandCatalogText();

    assert.ok(!/enviar-texto:/.test(catalogo));
    assert.ok(!/enviar-imagem-de-url:/.test(catalogo));
    assert.ok(!/raw-message:/.test(catalogo));
  });

  it("não vaza comandos de dono (só o fluxo público)", async () => {
    const catalogo = await commandCatalogText();

    assert.ok(!/backup:/.test(catalogo));
    assert.ok(!/set-github-token:/.test(catalogo));
    assert.ok(!/private-whitelist:/.test(catalogo));
  });
});

describe("guia de acesso VIP", () => {
  it("explica o acesso VIP sem fluxo de pagamento", () => {
    const guia = accessGuideText();

    assert.match(guia, /COMO FUNCIONA O ACESSO/);
    assert.match(guia, /ativação é manual/i);
    assert.match(guia, new RegExp(`${PREFIX}tabela`));
    assert.ok(!guia.includes(`${PREFIX}pagamento`));
    assert.ok(!/MT|SMS|comprovativo/i.test(guia));
  });
});

describe("botKnowledgeText", () => {
  it("junta o contexto do bot, o catálogo e o acesso VIP", async () => {
    const texto = await botKnowledgeText();

    assert.match(texto, /SOBRE O KAKASHI BOT/);
    assert.match(texto, /COMANDOS DISPONÍVEIS/);
    assert.match(texto, /COMO FUNCIONA O ACESSO/);
  });

  it("cacheia o resultado entre chamadas", async () => {
    resetBotKnowledgeCache();
    const primeiro = await botKnowledgeText();
    const segundo = await botKnowledgeText();

    assert.strictEqual(primeiro, segundo);
  });
});
