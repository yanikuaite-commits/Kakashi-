import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  AUTH_DIR,
  BACKUP_DIR,
  BACKUP_RETENTION,
  DATABASE_DIR,
} from "../config.js";

const execFileAsync = promisify(execFile);
const projectRoot = path.resolve(new URL("../..", import.meta.url).pathname);
const backupDir = path.resolve(BACKUP_DIR);

/**
 * Candidatos a backup, com o que exigem.
 *
 * `database/` é o estado do bot (VIP, planos de grupo, avisos,
 * prefixos, silenciados, restrições). O `.env` traz os segredos.
 *
 * `assets/auth/baileys` é a SESSÃO do WhatsApp: as chaves privadas de
 * pareamento. Quem tiver esse ficheiro fala pelo número do bot, por isso ele
 * NÃO entra no backup sem pedido explícito do dono.
 *
 * `entry` é o nome canónico DENTRO do arquivo (é o que o restore espera);
 * `source` é onde o ficheiro vive nesta instalação. Separá-los é o que permite
 * `DATABASE_DIR`/`AUTH_DIR` apontarem para um volume: sem isto, o backup de um
 * volume montado fora do projeto arquivava a pasta vazia do repositório.
 */
const CANDIDATES = [
  { entry: "database", source: DATABASE_DIR, requiresAuth: false },
  { entry: ".env", source: path.join(projectRoot, ".env"), requiresAuth: false },
  { entry: "assets/auth/baileys", source: AUTH_DIR, requiresAuth: true },
];

function destinationFor(entry, targetRoot) {
  if (targetRoot) return path.join(targetRoot, entry);
  if (entry === "database") return DATABASE_DIR;
  if (entry === "assets/auth/baileys") return AUTH_DIR;
  return path.join(projectRoot, entry);
}

/**
 * Decide quais caminhos entram no arquivo. Exportado para os testes poderem
 * exercitar a regra da sessão sem criar um backup real.
 *
 * @param {{includeAuth?: boolean}} [options]
 * @returns {Promise<string[]>}
 */
export async function backupEntries({ includeAuth = false } = {}) {
  const entries = [];
  for (const { entry, source, requiresAuth } of CANDIDATES) {
    if (requiresAuth && !includeAuth) continue;
    try {
      await fs.access(source);
      entries.push(entry);
    } catch {
      // O arquivo pode não existir em uma instalação nova.
    }
  }
  return entries;
}

async function createArchive({ includeAuth = false } = {}) {
  const archivePath = path.join(os.tmpdir(), `kakashi-backup-${Date.now()}.tar.gz`);
  const entries = await backupEntries({ includeAuth });
  if (!entries.length) throw new Error("Não há dados disponíveis para criar o backup.");

  // Copia para uma pasta de preparação com os nomes canónicos antes de
  // arquivar: assim o arquivo tem sempre a mesma estrutura, mesmo que a origem
  // seja um volume montado em `/data`.
  const stageDir = path.join(
    os.tmpdir(),
    `kakashi-backup-stage-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  try {
    for (const entry of entries) {
      const { source } = CANDIDATES.find((candidate) => candidate.entry === entry);
      const staged = path.join(stageDir, entry);
      await fs.mkdir(path.dirname(staged), { recursive: true });
      await fs.cp(source, staged, { recursive: true, force: true });
    }
    await execFileAsync("tar", ["-czf", archivePath, "-C", stageDir, ...entries]);
  } finally {
    await fs.rm(stageDir, { recursive: true, force: true });
  }
  return { archivePath, entries };
}

function archiveName(includesSession) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const sufixo = includesSession ? "-sessao" : "";
  const aleatorio = Math.random().toString(36).slice(2, 8);
  return `kakashi-backup-${stamp}${sufixo}-${aleatorio}.tar.gz`;
}

async function saveLocalArchive(tempPath, includesSession) {
  await fs.mkdir(backupDir, { recursive: true });
  const finalPath = path.join(backupDir, archiveName(includesSession));

  try {
    await fs.rename(tempPath, finalPath);
  } catch {
    // `/tmp` e a pasta do bot podem estar em sistemas de ficheiros diferentes.
    await fs.copyFile(tempPath, finalPath);
    await fs.rm(tempPath, { force: true });
  }

  return finalPath;
}

/**
 * Lista os backups locais, do mais recente para o mais antigo.
 *
 * O `id` é a posição na lista (1 = mais recente), para o `.restore <id>` e o
 * `.delete-backup <id>` não terem de copiar nomes de ficheiro compridos.
 *
 * @returns {Promise<Array<{id: number, name: string, path: string, createdAt: string, size: number, includesSession: boolean}>>}
 */
export async function listLocalBackups() {
  let nomes;
  try {
    nomes = await fs.readdir(backupDir);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }

  const backups = [];
  for (const nome of nomes) {
    if (!nome.startsWith("kakashi-backup-") || !nome.endsWith(".tar.gz")) continue;
    const arquivo = path.join(backupDir, nome);
    const info = await fs.stat(arquivo).catch(() => null);
    if (!info?.isFile()) continue;
    backups.push({
      name: nome,
      path: arquivo,
      createdAt: info.mtime.toISOString(),
      size: info.size,
      includesSession: nome.includes("-sessao"),
    });
  }

  backups.sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name),
  );

  return backups.map((backup, index) => ({ id: index + 1, ...backup }));
}

async function pruneLocalBackups() {
  const backups = await listLocalBackups();
  const excedentes = backups.slice(BACKUP_RETENTION);

  for (const backup of excedentes) {
    await fs.rm(backup.path, { force: true });
  }

  return excedentes.length;
}

/**
 * Cria o backup dos dados do bot na pasta local `backups/`.
 *
 * A sessão do Baileys só entra com `includeAuth: true`, que o comando
 * `.backup sessao` traduz. Sem isso, o arquivo leva só o `database/` e o `.env`.
 *
 * @param {{includeAuth?: boolean}} [options]
 * @returns {Promise<{archivePath: string, local: boolean, destination: string, includesSession: boolean, pruned: number}>}
 */
export async function createBackup({ includeAuth = false } = {}) {
  const { archivePath, entries } = await createArchive({ includeAuth });
  const includesSession = entries.includes("assets/auth/baileys");

  let destino;
  try {
    destino = await saveLocalArchive(archivePath, includesSession);
    const pruned = await pruneLocalBackups();
    return {
      archivePath: destino,
      local: true,
      destination: destino,
      includesSession,
      pruned,
    };
  } catch (error) {
    error.archivePath = destino || archivePath;
    throw error;
  }
}

/** Descrição legível do destino de um backup, para as respostas. */
export function destinationLabel(resultado) {
  return `localmente (${resultado.archivePath})`;
}

/**
 * Restaura os dados a partir de um backup local.
 *
 * A sessão do WhatsApp que o arquivo trouxer é DESCARTADA, a não ser que o dono
 * a autorize com `restoreBackup({ includeAuth: true })`. Restaurar a sessão de
 * um backup substitui as chaves privadas do número por outras: se o arquivo for
 * antigo ou de outra instalação, o bot deixa de conseguir falar e fica ligado a
 * uma sessão que já não é a sua. Os dados (`database/`) e o `.env` são
 * restaurados sempre.
 *
 * @param {{id?: number, includeAuth?: boolean}} [options]
 * @returns {Promise<{destination: string, includesSession: boolean, createdAt: string}>}
 */
export async function restoreBackup({ id = 0, includeAuth = false } = {}) {
  const backups = await listLocalBackups();
  const escolhido = id
    ? backups.find((backup) => backup.id === id)
    : backups[0];

  if (!escolhido) {
    throw new Error(
      id
        ? `Não existe backup local #${id}. Use ${".restore listar"} para ver os disponíveis.`
        : "Não há backups locais para restaurar. Use .backup primeiro.",
    );
  }

  const { includesSession } = await applyArchive(escolhido.path, { includeAuth });

  return {
    destination: escolhido.path,
    includesSession,
    createdAt: escolhido.createdAt,
  };
}

/**
 * Aplica um arquivo de backup sobre a raiz do projeto.
 *
 * Extrai primeiro para um diretório temporário, para poder filtrar o que entra:
 * assim a sessão do WhatsApp é descartada antes de tocar no projeto, e o
 * conteúdo do arquivo nunca escreve diretamente na raiz.
 *
 * Exportado para os testes exercitarem o restauro real sem criar um backup.
 *
 * @param {string} archivePath
 * @param {{includeAuth?: boolean, targetRoot?: string}} [options]
 * @returns {Promise<{includesSession: boolean}>}
 */
export async function applyArchive(archivePath, { includeAuth = false, targetRoot = null } = {}) {
  const stageDir = path.join(os.tmpdir(), `kakashi-restore-stage-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  try {
    await fs.mkdir(stageDir, { recursive: true });
    await execFileAsync("tar", ["-xzf", archivePath, "-C", stageDir]);

    const includesSession = await pathExists(path.join(stageDir, "assets", "auth", "baileys"));
    if (includesSession && !includeAuth) {
      await fs.rm(path.join(stageDir, "assets"), { recursive: true, force: true });
    }

    for (const entry of await fs.readdir(stageDir)) {
      const destination = destinationFor(entry, targetRoot);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.cp(path.join(stageDir, entry), destination, {
        recursive: true,
        force: true,
      });
    }

    return { includesSession: includesSession && includeAuth };
  } finally {
    await fs.rm(stageDir, { recursive: true, force: true });
  }
}

async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * Apaga backups locais.
 *
 * Com `id`, apaga só aquele; sem `id`, apaga todos. Devolve quantos foram
 * apagados.
 *
 * @param {{id?: number}} [options]
 * @returns {Promise<number>}
 */
export async function deleteLocalBackups({ id = 0 } = {}) {
  const backups = await listLocalBackups();
  const alvos = id ? backups.filter((backup) => backup.id === id) : backups;

  if (id && !alvos.length) {
    throw new Error(`Não existe backup local #${id}.`);
  }

  for (const backup of alvos) {
    await fs.rm(backup.path, { force: true });
  }

  return alvos.length;
}
