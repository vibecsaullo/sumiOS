import http from "http";
import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import assert from "assert";

const root = process.cwd();

// 1. Verificar SQL de versionamento, lixeira e backups
const sql = fs.readFileSync(path.join(root, "supabase/migrations/004_documents_versioning_backup.sql"), "utf8");
assert(/create table if not exists public\.document_versions/i.test(sql), "document_versions ausente");
assert(/create table if not exists public\.document_backups/i.test(sql), "document_backups ausente");
assert(/deleted_at timestamptz/i.test(sql), "Lixeira segura (deleted_at) ausente");
assert(/enable row level security/i.test(sql), "RLS ausente");

// 2. Verificar fila resiliente no document-storage.ts
const storage = fs.readFileSync(path.join(root, "lib/document-storage.ts"), "utf8");
assert(/upload_queue/.test(storage), "Fila resiliente upload_queue ausente");
assert(/processDocumentUploadQueue/.test(storage), "Processador de fila ausente");
assert(/window\.addEventListener\("online"/.test(storage), "Retomada ao reconectar (online) ausente");
assert(/backoffMs/.test(storage), "Retry com backoff exponencial ausente");

// 3. Testar fluxo real de backup independente (PUT -> HEAD verificação -> GET restauração + SHA-256)
// Usando servidor S3-compatível local temporário para validar SigV4, HEAD e restauração
const storedObjects = new Map();
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    const auth = req.headers["authorization"] || "";
    if (!auth.startsWith("AWS4-HMAC-SHA256 ")) {
      res.writeHead(403);
      res.end("Missing SigV4");
      return;
    }
    const key = req.url || "/";
    if (req.method === "PUT") {
      const etag = createHash("md5").update(body).digest("hex");
      storedObjects.set(key, { body, etag });
      res.writeHead(200, { ETag: `"${etag}"` });
      res.end();
      return;
    }
    if (req.method === "HEAD") {
      const obj = storedObjects.get(key);
      if (!obj) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, {
        "Content-Length": String(obj.body.length),
        ETag: `"${obj.etag}"`,
      });
      res.end();
      return;
    }
    if (req.method === "GET") {
      const obj = storedObjects.get(key);
      if (!obj) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "Content-Length": String(obj.body.length) });
      res.end(obj.body);
      return;
    }
    res.writeHead(405);
    res.end();
  });
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const addr = server.address();
const port = typeof addr === "object" && addr ? addr.port : 0;

try {
  // Simula SigV4 + upload + HEAD + restauração usando as mesmas credenciais de teste
  const payload = Buffer.from("SUMIOS_DOC_V1_CONTEUDO_TESTE_INTEGRIDADE", "utf8");
  const expectedSha = createHash("sha256").update(payload).digest("hex");

  process.env.BACKUP_S3_PROVIDER = "r2";
  process.env.BACKUP_S3_ENDPOINT = `http://127.0.0.1:${port}`;
  process.env.BACKUP_S3_BUCKET = "sumios-backups-test";
  process.env.BACKUP_S3_REGION = "auto";
  process.env.BACKUP_S3_ACCESS_KEY_ID = "test-access-key";
  process.env.BACKUP_S3_SECRET_ACCESS_KEY = "test-secret-key";

  // Transpila independent-backup.ts em memória via TypeScript para testar exatamente o código de produção
  const ts = await import("typescript");
  const src = fs.readFileSync(path.join(root, "lib/documents/independent-backup.ts"), "utf8");
  const js = ts.default.transpileModule(src, {
    compilerOptions: { module: ts.default.ModuleKind.CommonJS, target: ts.default.ScriptTarget.ES2020 },
  }).outputText;

  const mod = { exports: {} };
  const fn = new Function("exports", "require", "module", js);
  const { createRequire } = await import("module");
  fn(mod.exports, createRequire(import.meta.url), mod);

  const upRes = await mod.exports.uploadToIndependentBackup({
    objectKey: "org-123/doc-1/v1",
    buffer: payload,
    contentType: "text/plain",
    expectedSha256: expectedSha,
  });
  assert.strictEqual(upRes.ok, true, "Upload independente deveria ter sucesso");
  assert.strictEqual(upRes.verified, true, "HEAD de verificação deveria confirmar");

  const dlRes = await mod.exports.downloadFromIndependentBackup({
    objectKey: "org-123/doc-1/v1",
    expectedSha256: expectedSha,
  });
  assert.strictEqual(dlRes.ok, true, "Restauração do backup deveria ter sucesso");
  assert.strictEqual(dlRes.buffer.toString("utf8"), payload.toString("utf8"), "Conteúdo restaurado deve ser idêntico");

  console.log("DOCUMENTS_BACKUP_AND_VERSIONING_TESTS_PASSED");
} finally {
  server.close();
}
