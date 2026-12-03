import assert from "node:assert";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { BACKUP_RETENTION } from "../config.js";
import { backupEntries } from "../services/backup.js";

const execFileAsync = promisify(execFile);
const backupModule = new URL("../services/backup.js", import.meta.url).href;

async function dirTemporario(prefixo) {
  return fs.mkdtemp(path.join(os.tmpdir(), prefixo));
}

async function rodarBackup(script, backupDir) {
  const { stdout } = await execFileAsync(
    process.execPath,
    ["--input-type=module", "-e", script],
    { env: { ...process.env, BACKUP_DIR: backupDir } },
  );
  const linha = stdout.trim().split("\n").pop();
  return JSON.parse(linha.replace(/^RESULT=/, ""));
}

test("backup sem pedido explícito NÃO leva a sessão do WhatsApp", async () => {
  const entries = await backupEntries({ includeAuth: false });
  assert.ok(
    !entries.includes("assets/auth/baileys"),
    "a sessão do Baileys é a chave privada do número: só sai com autorização",
  );
  assert.ok(entries.includes("database"), "os dados entram sempre");
});

test("backup com pedido explícito leva a sessão do WhatsApp", async () => {
  const entries = await backupEntries({ includeAuth: true });
  assert.ok(entries.includes("assets/auth/baileys"));
});

test("o arquivo de dados leva o VIP", async () => {
  const entries = await backupEntries({ includeAuth: false });
  assert.ok(entries.includes("database"));

  const database = await import("../utils/database.js");
  assert.equal(typeof database.readVip, "function");
  assert.equal(typeof database.isBotEnabled, "function");
});

test("o backup é criado na pasta local e não leva a sessão por padrão", async () => {
  const backupDir = await dirTemporario("kakashi-local-backup-");
  try {
    const result = await rodarBackup(
      `const { createBackup } = await import(${JSON.stringify(backupModule)});
       const result = await createBackup();
       console.log("RESULT=" + JSON.stringify(result));`,
      backupDir,
    );

    assert.equal(result.local, true);
    assert.ok(result.destination.startsWith(backupDir), "o arquivo fica em BACKUP_DIR");
    assert.ok(path.basename(result.destination).startsWith("kakashi-backup-"));
    assert.equal(result.includesSession, false);

    const info = await fs.stat(result.destination);
    assert.ok(info.isFile() && info.size > 0);

    const { stdout } = await execFileAsync("tar", ["-tzf", result.destination]);
    assert.ok(stdout.includes("database/"), "o arquivo leva os dados");
    assert.ok(!stdout.includes("assets/auth/baileys"), "não leva a sessão");
  } finally {
    await fs.rm(backupDir, { recursive: true, force: true });
  }
});

test("lista e apaga backups locais", async () => {
  const backupDir = await dirTemporario("kakashi-local-backup-list-");
  try {
    await rodarBackup(
      `const { createBackup } = await import(${JSON.stringify(backupModule)});
       await createBackup();
       const { listLocalBackups } = await import(${JSON.stringify(backupModule)});
       const backups = await listLocalBackups();
       console.log("RESULT=" + JSON.stringify(backups));`,
      backupDir,
    ).then((backups) => {
      assert.equal(backups.length, 1);
      assert.equal(backups[0].id, 1);
      assert.equal(backups[0].includesSession, false);
      assert.ok(backups[0].createdAt);
      assert.ok(backups[0].size > 0);
    });

    const apagados = await rodarBackup(
      `const { deleteLocalBackups } = await import(${JSON.stringify(backupModule)});
       const apagados = await deleteLocalBackups();
       console.log("RESULT=" + JSON.stringify(apagados));`,
      backupDir,
    );

    assert.equal(apagados, 1);
    assert.deepEqual(await fs.readdir(backupDir), []);
  } finally {
    await fs.rm(backupDir, { recursive: true, force: true });
  }
});

/**
 * Constrói um arquivo de backup falso (com sessão e dados) e restaura-o sobre
 * um diretório temporário, exercitando `applyArchive` a sério.
 */
async function arquivoFalso({ comSessao }) {
  const src = await dirTemporario("fake-src-");
  await fs.mkdir(path.join(src, "database"), { recursive: true });
  await fs.writeFile(path.join(src, "database", "vip.json"), '{"users":{}}');
  if (comSessao) {
    await fs.mkdir(path.join(src, "assets", "auth", "baileys"), { recursive: true });
    await fs.writeFile(path.join(src, "assets", "auth", "baileys", "creds.json"), '{"privada":true}');
  }
  const archivePath = path.join(await dirTemporario("fake-archive-"), "fake.tar.gz");
  await execFileAsync("tar", ["-czf", archivePath, "-C", src, ...(comSessao ? ["database", "assets"] : ["database"])]);
  await fs.rm(src, { recursive: true, force: true });
  return archivePath;
}

test("restauro sem autorização restaura os dados e IGNORA a sessão do arquivo", async () => {
  const { applyArchive } = await import("../services/backup.js");
  const archivePath = await arquivoFalso({ comSessao: true });
  const target = await dirTemporario("restore-target-");
  try {
    const result = await applyArchive(archivePath, { includeAuth: false, targetRoot: target });

    assert.equal(result.includesSession, false);
    assert.ok(
      await fs.stat(path.join(target, "database", "vip.json")),
      "os dados têm de ser restaurados",
    );
    await assert.rejects(
      fs.access(path.join(target, "assets", "auth", "baileys", "creds.json")),
      "a sessão do arquivo NÃO pode ser restaurada sem autorização",
    );
  } finally {
    await fs.rm(path.dirname(archivePath), { recursive: true, force: true });
    await fs.rm(target, { recursive: true, force: true });
  }
});

test("restauro com autorização restaura também a sessão do arquivo", async () => {
  const { applyArchive } = await import("../services/backup.js");
  const archivePath = await arquivoFalso({ comSessao: true });
  const target = await dirTemporario("restore-target-");
  try {
    const result = await applyArchive(archivePath, { includeAuth: true, targetRoot: target });

    assert.equal(result.includesSession, true);
    assert.ok(await fs.stat(path.join(target, "assets", "auth", "baileys", "creds.json")));
  } finally {
    await fs.rm(path.dirname(archivePath), { recursive: true, force: true });
    await fs.rm(target, { recursive: true, force: true });
  }
});

test("restauro sobre um projeto com sessão já instalada não a apaga", async () => {
  const { applyArchive } = await import("../services/backup.js");
  const archivePath = await arquivoFalso({ comSessao: true });
  const target = await dirTemporario("restore-target-");
  try {
    await fs.mkdir(path.join(target, "assets", "auth", "baileys"), { recursive: true });
    await fs.writeFile(path.join(target, "assets", "auth", "baileys", "creds.json"), '{"local":true}');

    await applyArchive(archivePath, { includeAuth: false, targetRoot: target });

    const creds = await fs.readFile(path.join(target, "assets", "auth", "baileys", "creds.json"), "utf8");
    assert.match(creds, /local/, "a sessão local do bot não pode ser tocada");
  } finally {
    await fs.rm(path.dirname(archivePath), { recursive: true, force: true });
    await fs.rm(target, { recursive: true, force: true });
  }
});

test("o comando .backup documenta a opção da sessão", async () => {
  const comando = (await import("../commands/owner/backup.js")).default;
  assert.match(comando.usage, /sessao/);
});

test("o comando .restore documenta listar e sessão", async () => {
  const comando = (await import("../commands/owner/restore.js")).default;
  assert.match(comando.usage, /listar/);
  assert.match(comando.usage, /sessao/);
});

test("o comando .delete-backup apaga backups locais", async () => {
  const comando = (await import("../commands/owner/delete-backup.js")).default;
  assert.match(comando.usage, /tudo/);
  assert.match(comando.description, /locais/);
});

test("a retenção padrão guarda 24 backups locais", () => {
  assert.equal(BACKUP_RETENTION, 24);
});

test("não existe mais destino remoto no backup", async () => {
  const backup = await import("../services/backup.js");
  assert.equal(backup.publicDestinationError, undefined);
  assert.equal(backup.deleteRemoteBackup, undefined);
  assert.equal(backup.listTursoBackupHistory, undefined);
});
