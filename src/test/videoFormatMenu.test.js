import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mock, test } from "node:test";
import {
  VIDEO_FORMAT_TTL_MS,
  handleVideoFormatReply,
  startVideoFormatMenu,
} from "../utils/videoFormatMenu.js";

async function makeTempVideo() {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "video-format-"));
  const filePath = path.join(tempDir, "video.mp4");
  await fs.writeFile(filePath, "video");
  return { tempDir, filePath };
}

test("menu de vídeo respeita o autor, abre a lista e baixa na qualidade escolhida", async () => {
  const { tempDir, filePath } = await makeTempVideo();

  const messages = [];
  const replies = [];
  const videos = [];
  const socket = {
    sendMessage: async (chatId, content) => {
      messages.push({ chatId, content });
    },
  };
  const common = {
    chatId: "grupo@g.us",
    socket,
    sendReply: async (text) => replies.push(text),
    sendVideoFromFile: async (file, caption) => videos.push({ file, caption }),
  };

  try {
    assert.equal(VIDEO_FORMAT_TTL_MS, 120_000);
    assert.equal(
      await startVideoFormatMenu({
        socket,
        chatId: common.chatId,
        ownerLid: "utilizador-a",
        ownerName: "Pessoa A",
        sendReply: common.sendReply,
        source: "https://www.youtube.com/watch?v=exemplo",
        title: "Vídeo / teste",
        artist: "Canal",
        duration: "3:45",
        url: "https://www.youtube.com/watch?v=exemplo",
      }),
      true,
    );

    assert.match(messages[0].content.text, /👤 \*Solicitante:\* @Pessoa A/);
    assert.match(messages[0].content.text, /📌 \*Título:\* Vídeo \/ teste/);
    assert.match(messages[0].content.text, /💬 \*Canal\/Autor:\* Canal/);
    assert.match(messages[0].content.text, /⏳ \*Duração:\* 3:45/);
    assert.match(messages[0].content.text, /🌐 \*Fonte:\* YouTube/);
    // A LISTA de qualidade vai direto (quick_reply é proibido): a mensagem é
    // uma listMessage com as 5 qualidades.
    assert.equal(messages[0].content.sections[0].rows.length, 5);
    assert.deepEqual(
      messages[0].content.sections[0].rows.map((row) => row.rowId),
      ["vfmt:360", "vfmt:480", "vfmt:720", "vfmt:1080", "vfmt:best"],
    );

    // Outro membro não abre a lista nem consome a pendência do autor.
    assert.equal(
      await handleVideoFormatReply({
        ...common,
        senderLid: "utilizador-b",
        senderName: "Pessoa B",
        text: "vfmt:menu",
      }),
      true,
    );
    assert.match(replies[0], /só quem pediu/i);
    assert.equal(messages.length, 1);

    // O autor abre a lista single-select com as 5 qualidades.
    assert.equal(
      await handleVideoFormatReply({
        ...common,
        senderLid: "utilizador-a",
        text: "vfmt:menu",
      }),
      true,
    );
    assert.deepEqual(
      messages[1].content.sections[0].rows.map((row) => row.rowId),
      ["vfmt:360", "vfmt:480", "vfmt:720", "vfmt:1080", "vfmt:best"],
    );

    // A escolha baixa no height certo, envia e apaga o temporário.
    const downloads = [];
    assert.equal(
      await handleVideoFormatReply({
        ...common,
        senderLid: "utilizador-a",
        jid: "utilizador-a",
        text: "3",
        download: async (source, height) => {
          downloads.push({ source, height });
          return { filePath };
        },
      }),
      true,
    );
    assert.deepEqual(
      downloads,
      [
        { source: "https://www.youtube.com/watch?v=exemplo", height: 720 },
      ],
    );
    assert.equal(videos.length, 1);
    assert.equal(videos[0].file, filePath);
    // Legenda com os metadados + a qualidade escolhida.
    assert.match(videos[0].caption, /📺 \*Qualidade:\* 720p/);
    assert.match(videos[0].caption, /🎬 \*Título:\* Vídeo/);
    await assert.rejects(fs.access(filePath));
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("modo texto: lista de qualidade sai numerada, sem card, e o número baixa", async () => {
  const { tempDir, filePath } = await makeTempVideo();

  const cards = [];
  const replies = [];
  const videos = [];
  const socket = {
    sendMessage: async (_chatId, content) => {
      cards.push(content);
    },
  };
  const common = {
    chatId: "grupo-texto@g.us",
    socket,
    sendReply: async (text) => replies.push(text),
    sendVideoFromFile: async (file, caption) => videos.push({ file, caption }),
  };

  try {
    assert.equal(
      await startVideoFormatMenu({
        socket,
        chatId: common.chatId,
        ownerLid: "utilizador-a",
        ownerName: "Pessoa A",
        sendReply: common.sendReply,
        source: "https://www.youtube.com/watch?v=exemplo",
        title: "Vídeo / teste",
        textOnly: true,
      }),
      true,
    );

    // O card NÃO foi tentado: o texto numerado foi direto.
    assert.deepEqual(cards, [], "modo texto não gasta a mensagem do card");
    assert.equal(replies.length, 1);
    assert.match(replies[0], /1\. 📱 360p/);
    assert.match(replies[0], /3\. 🎬 720p/);
    assert.match(replies[0], /5\. 🏆 Best/);
    assert.doesNotMatch(replies[0], /Não consegui abrir o menu interativo/);

    // O reenvio da lista (vfmt:menu) continua em texto.
    assert.equal(
      await handleVideoFormatReply({
        ...common,
        senderLid: "utilizador-a",
        text: "vfmt:menu",
      }),
      true,
    );
    assert.deepEqual(cards, [], "o reenvio também não usa o card");
    assert.equal(replies.length, 2);
    assert.match(replies[1], /3\. 🎬 720p/);

    // Número 3 = 720p: baixa na altura certa e envia.
    const downloads = [];
    assert.equal(
      await handleVideoFormatReply({
        ...common,
        senderLid: "utilizador-a",
        jid: "utilizador-a",
        text: "3",
        download: async (source, height) => {
          downloads.push({ source, height });
          return { filePath };
        },
      }),
      true,
    );
    assert.deepEqual(downloads, [
      { source: "https://www.youtube.com/watch?v=exemplo", height: 720 },
    ]);
    assert.equal(videos.length, 1);
    assert.match(videos[0].caption, /📺 \*Qualidade:\* 720p/);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("em conversa privada o próprio chat é o autor; sem remetente não há menu", async () => {
  const chatId = "5511999999999@s.whatsapp.net";
  const replies = [];
  const sent = [];
  const socket = {
    sendMessage: async (_chat, content) => sent.push(content),
  };

  assert.equal(
    await startVideoFormatMenu({
      socket,
      chatId,
      sendReply: async (text) => replies.push(text),
      source: "https://youtu.be/exemplo",
    }),
    true,
  );
  assert.equal(sent.length, 1);

  const downloads = [];
  assert.equal(
    await handleVideoFormatReply({
      chatId,
      text: "1",
      socket,
      sendReply: async (text) => replies.push(text),
      sendVideoFromFile: async () => {},
      download: async (_source, height) => {
        downloads.push(height);
        return {};
      },
    }),
    true,
  );
  assert.deepEqual(downloads, [360]);

  // Num grupo sem LID do remetente não dá para confirmar o autor.
  assert.equal(
    await startVideoFormatMenu({
      socket,
      chatId: "grupo-sem-lid@g.us",
      sendReply: async (text) => replies.push(text),
      source: "https://youtu.be/exemplo",
    }),
    false,
  );
  assert.match(replies.at(-1), /Não consegui confirmar quem fez o pedido/);
});

test("falha no envio apaga o vídeo e a pendência expira em 2 minutos", async (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());

  const { tempDir, filePath } = await makeTempVideo();
  const chatId = "grupo-ttl@g.us";
  const replies = [];
  const errors = [];
  const socket = { sendMessage: async () => {} };
  const sendReply = async (text) => replies.push(text);

  try {
    await startVideoFormatMenu({
      socket,
      chatId,
      ownerLid: "utilizador-a",
      sendReply,
      source: "https://www.youtube.com/watch?v=exemplo",
    });

    assert.equal(
      await handleVideoFormatReply({
        chatId,
        senderLid: "utilizador-a",
        text: "vfmt:best",
        socket,
        sendReply,
        sendErrorReply: async (text) => errors.push(text),
        sendVideoFromFile: async () => {
          throw new Error("Falha no envio");
        },
        download: async () => ({ filePath }),
      }),
      true,
    );
    assert.match(errors.at(-1), /Falha no envio/);
    await assert.rejects(fs.access(filePath));

    // Novo pedido: sem escolha, a pendência expira e nada é baixado.
    await startVideoFormatMenu({
      socket,
      chatId,
      ownerLid: "utilizador-a",
      sendReply,
      source: "https://www.youtube.com/watch?v=exemplo",
    });

    mock.timers.tick(VIDEO_FORMAT_TTL_MS);
    assert.match(replies.at(-1), /Tempo esgotado/);

    assert.equal(
      await handleVideoFormatReply({
        chatId,
        senderLid: "utilizador-a",
        text: "2",
        socket,
        sendReply,
        sendVideoFromFile: async () => {
          throw new Error("não deveria enviar");
        },
      }),
      false,
    );

    // Sem pendência em nenhum chat, o fluxo normal dos comandos segue.
    assert.equal(
      await handleVideoFormatReply({
        chatId: "sem-pendencia@g.us",
        senderLid: "utilizador-a",
        text: "3",
        socket,
        sendReply,
        sendVideoFromFile: async () => {},
      }),
      false,
    );
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
