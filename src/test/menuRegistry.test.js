import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CATEGORIES,
  FUNCTIONS,
  getFunction,
  listFunctions,
} from "../interactive/menuRegistry.js";
import { MENU_CATEGORIES } from "../menu.js";
import { readCommandImports } from "../utils/index.js";

/**
 * Todos os nomes de comando publicados pelos ficheiros de `src/commands`.
 *
 * Usa o mesmo carregador do bot em vez de analisar o texto dos ficheiros: os
 * comandos de chave de API são construídos por uma fábrica, pelo que não têm um
 * `commands: [...]` literal para uma expressão regular encontrar.
 */
async function comandosDisponiveis() {
  const disponiveis = new Set();
  const importados = await readCommandImports();

  for (const comandos of Object.values(importados)) {
    for (const comando of comandos) {
      if (!comando) continue;
      if (comando.name) disponiveis.add(comando.name.toLowerCase());
      for (const alias of comando.commands || []) {
        disponiveis.add(String(alias).toLowerCase());
      }
    }
  }

  return disponiveis;
}

test("toda entrada do menu aponta para um comando que existe", async () => {
  const disponiveis = await comandosDisponiveis();

  for (const funcao of FUNCTIONS) {
    assert.ok(
      disponiveis.has(funcao.comando.toLowerCase()),
      `${funcao.categoria}/${funcao.id}: comando "${funcao.comando}" não existe`,
    );
  }
});

test("toda função declara o que espera e uma descrição", () => {
  const tipos = new Set(["link", "texto", "midia", "nenhum"]);

  for (const funcao of FUNCTIONS) {
    assert.ok(
      tipos.has(funcao.aceita),
      `${funcao.categoria}/${funcao.id}: aceita inválido "${funcao.aceita}"`,
    );
    assert.ok(funcao.titulo, `${funcao.categoria}/${funcao.id}: sem título`);
    assert.ok(funcao.descricao, `${funcao.categoria}/${funcao.id}: sem descrição`);
    assert.ok(funcao.guia, `${funcao.categoria}/${funcao.id}: sem guia`);
  }
});

test("nenhuma categoria do menu abre vazia", () => {
  for (const categoria of CATEGORIES) {
    assert.ok(
      listFunctions(categoria.id).length > 0,
      `categoria "${categoria.id}" (${categoria.titulo}) está vazia`,
    );
  }
});

test("a categoria cinema oferece o megacine", () => {
  const funcoes = listFunctions("cinema").map((funcao) => funcao.comando);
  assert.ok(funcoes.includes("megacine"));
});

test("a categoria dev é restrita ao dono e cobre os exemplos de envio", () => {
  const dev = CATEGORIES.find((categoria) => categoria.id === "dev");
  assert.ok(dev, "categoria dev existe");
  assert.equal(dev.restrita, "owner");

  const funcoes = listFunctions("dev").map((funcao) => funcao.comando);
  for (const esperado of ["enviar-texto", "enviar-botoes", "raw-message"]) {
    assert.ok(funcoes.includes(esperado), `dev sem "${esperado}"`);
  }
});

test("a categoria dev acompanha o catálogo de texto", () => {
  const chaves = MENU_CATEGORIES.map((categoria) => categoria.key);
  assert.ok(chaves.includes("dev"));
});

test("as entradas de moderação exigem uma marcação com @", () => {
  const ban = getFunction("admin", "ban");
  assert.ok(ban.validador);
  assert.equal(ban.validador("@5511999999999"), true);
  assert.equal(ban.validador("5511999999999"), false);
  assert.equal(ban.validador("@abc"), false);
});

test("a whitelist privada exige um LID válido", () => {
  const whitelist = getFunction("dono", "private-whitelist");
  assert.equal(whitelist.args, "add");
  assert.equal(whitelist.validador("275381038891241@lid"), true);
  assert.equal(whitelist.validador("275381038891241:12@lid"), true);
  assert.equal(whitelist.validador("275381038891241"), true);
  assert.equal(whitelist.validador("123"), false);
});

/**
 * Comandos que de propósito não entram no menu, com a razão.
 *
 * `menu` é o próprio menu: listá-lo seria listar o menu dentro do menu.
 * Qualquer outra exceção aqui é um comando que ficou sem porta de entrada, e
 * o teste abaixo falha até ser adicionado ao registo — que é o objetivo.
 */
const SEM_MENU = new Set(["menu"]);

test("todo comando carregado tem entrada no menu guiado", async () => {
  const disponiveis = new Set();
  const importados = await readCommandImports();

  for (const comandos of Object.values(importados)) {
    for (const comando of comandos) {
      if (!comando) continue;
      const nomes = [
        comando.name,
        ...(comando.commands || []),
      ].filter(Boolean).map((n) => String(n).toLowerCase());
      if (nomes.length) disponiveis.add(nomes);
    }
  }

  const noMenu = new Set(
    FUNCTIONS.map((funcao) => String(funcao.comando).toLowerCase()),
  );

  const fora = [];
  for (const nomes of disponiveis) {
    const lista = [...nomes];
    if (lista.some((nome) => SEM_MENU.has(nome))) continue;
    if (!lista.some((nome) => noMenu.has(nome))) fora.push(lista[0]);
  }

  assert.deepEqual(
    fora.sort(),
    [],
    `comandos sem entrada no menu guiado: ${fora.sort().join(", ")}`,
  );
});

test("cada função fica uma única vez, só na sua categoria", () => {
  // Menu guiado: nada de entradas repetidas nem comando em duas categorias.
  const ids = new Set();
  const porComando = new Map();

  for (const funcao of FUNCTIONS) {
    const chave = `${funcao.categoria}:${funcao.id}`;
    assert.ok(!ids.has(chave), `função repetida no menu guiado: ${chave}`);
    ids.add(chave);

    if (!porComando.has(funcao.comando)) {
      porComando.set(funcao.comando, new Set());
    }
    porComando.get(funcao.comando).add(funcao.categoria);
  }

  for (const [comando, categorias] of porComando) {
    assert.equal(
      categorias.size,
      1,
      `comando "${comando}" em mais de uma categoria no guiado: ${[...categorias].join(", ")}`,
    );
  }

  // Menu de texto: o mesmo comando também não pode estar em duas categorias
  // (era o caso de `exemplos-de-mensagens`, em Geral e em Dev).
  const noTexto = new Map();

  for (const categoria of MENU_CATEGORIES) {
    for (const [usage] of categoria.commands) {
      const comando = usage.split(" ")[0];
      if (!noTexto.has(comando)) noTexto.set(comando, new Set());
      noTexto.get(comando).add(categoria.key);
    }
  }

  for (const [comando, categorias] of noTexto) {
    assert.equal(
      categorias.size,
      1,
      `comando "${comando}" em mais de uma categoria no texto: ${[...categorias].join(", ")}`,
    );
  }

  // E onde os dois catálogos listam o mesmo comando, é a mesma categoria.
  for (const funcao of FUNCTIONS) {
    const categoriasTexto = noTexto.get(funcao.comando);
    if (!categoriasTexto) continue;
    assert.ok(
      categoriasTexto.has(funcao.categoria),
      `"${funcao.comando}": texto=[${[...categoriasTexto].join(", ")}] guiado=${funcao.categoria}`,
    );
  }
});

test("toda categoria tem descrição própria (sem cair no genérico)", () => {
  for (const categoria of CATEGORIES) {
    assert.notEqual(
      categoria.descricao,
      "Funções do bot.",
      `categoria "${categoria.id}" sem descrição própria`,
    );
  }
});

test("toda categoria do menu de texto existe no fluxo guiado", () => {
  const ids = new Set(CATEGORIES.map((categoria) => categoria.id));
  for (const categoria of MENU_CATEGORIES) {
    assert.ok(ids.has(categoria.key), `categoria "${categoria.key}" fora do guiado`);
  }
});
