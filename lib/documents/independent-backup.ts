import { createHash, createHmac } from "crypto";

export type BackupProviderName = "r2" | "s3" | "b2";

export interface IndependentBackupConfig {
  configured: boolean;
  provider: BackupProviderName;
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function getIndependentBackupConfig(): IndependentBackupConfig {
  const providerRaw = (process.env.BACKUP_S3_PROVIDER || "r2").toLowerCase();
  const provider: BackupProviderName =
    providerRaw === "s3" || providerRaw === "b2" ? providerRaw : "r2";
  const endpoint = (process.env.BACKUP_S3_ENDPOINT || "").replace(/\/+$/, "");
  const bucket = (process.env.BACKUP_S3_BUCKET || "").trim();
  const region = (process.env.BACKUP_S3_REGION || "auto").trim();
  const accessKeyId = (process.env.BACKUP_S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.BACKUP_S3_SECRET_ACCESS_KEY || "").trim();

  const configured = Boolean(endpoint && bucket && accessKeyId && secretAccessKey);
  return {
    configured,
    provider,
    endpoint,
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
  };
}

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function signS3Request(params: {
  cfg: IndependentBackupConfig;
  method: "PUT" | "HEAD" | "GET" | "DELETE";
  objectKey: string;
  payloadHash: string;
  contentType?: string;
}): { url: string; headers: Record<string, string> } {
  const { cfg, method, objectKey, payloadHash, contentType } = params;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);

  const cleanKey = objectKey.replace(/^\/+/, "");
  const fullUrl = `${cfg.endpoint}/${cfg.bucket}/${cleanKey}`;
  const parsed = new URL(fullUrl);
  const host = parsed.host;
  const canonicalUri = parsed.pathname
    .split("/")
    .map((seg) => encodeURIComponent(decodeURIComponent(seg)))
    .join("/");

  const headersToSign: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) {
    headersToSign["content-type"] = contentType;
  }

  const sortedKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headersToSign[k]}\n`).join("");
  const signedHeaders = sortedKeys.join(";");

  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: fullUrl,
    headers: {
      ...headersToSign,
      Authorization: authorization,
    },
  };
}

export async function uploadToIndependentBackup(params: {
  objectKey: string;
  buffer: Buffer;
  contentType: string;
  expectedSha256: string;
}): Promise<{
  ok: boolean;
  configured: boolean;
  verified: boolean;
  etag?: string;
  error?: string;
}> {
  const cfg = getIndependentBackupConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      configured: false,
      verified: false,
      error: "Backup independente (BACKUP_S3_*) não configurado no servidor",
    };
  }

  const payloadHash = sha256Hex(params.buffer);
  if (payloadHash !== params.expectedSha256) {
    return {
      ok: false,
      configured: true,
      verified: false,
      error: "Checksum SHA-256 divergente antes do envio ao backup",
    };
  }

  try {
    const putReq = signS3Request({
      cfg,
      method: "PUT",
      objectKey: params.objectKey,
      payloadHash,
      contentType: params.contentType,
    });

    const putRes = await fetch(putReq.url, {
      method: "PUT",
      headers: putReq.headers,
      body: new Uint8Array(params.buffer),
    });

    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => "");
      return {
        ok: false,
        configured: true,
        verified: false,
        error: `Falha HTTP ${putRes.status} no upload de backup: ${errText.slice(0, 140)}`,
      };
    }

    // Verificação obrigatória pós-upload (HEAD) confirmando existência e tamanho exato
    const headReq = signS3Request({
      cfg,
      method: "HEAD",
      objectKey: params.objectKey,
      payloadHash: sha256Hex(""),
    });

    const headRes = await fetch(headReq.url, {
      method: "HEAD",
      headers: headReq.headers,
    });

    if (!headRes.ok) {
      return {
        ok: false,
        configured: true,
        verified: false,
        error: `Upload enviado mas HEAD de confirmação falhou (${headRes.status})`,
      };
    }

    const remoteLen = Number(headRes.headers.get("content-length") || "0");
    if (remoteLen > 0 && remoteLen !== params.buffer.length) {
      return {
        ok: false,
        configured: true,
        verified: false,
        error: `Tamanho divergente no backup (${remoteLen} != ${params.buffer.length})`,
      };
    }

    const etag = (headRes.headers.get("etag") || putRes.headers.get("etag") || "").replace(/"/g, "");
    return {
      ok: true,
      configured: true,
      verified: true,
      etag: etag || undefined,
    };
  } catch (err: any) {
    return {
      ok: false,
      configured: true,
      verified: false,
      error: err?.message || "Erro de rede ao enviar backup independente",
    };
  }
}

export async function downloadFromIndependentBackup(params: {
  objectKey: string;
  expectedSha256?: string;
}): Promise<{ ok: boolean; buffer?: Buffer; error?: string }> {
  const cfg = getIndependentBackupConfig();
  if (!cfg.configured) {
    return { ok: false, error: "Backup independente não configurado" };
  }

  try {
    const getReq = signS3Request({
      cfg,
      method: "GET",
      objectKey: params.objectKey,
      payloadHash: sha256Hex(""),
    });

    const res = await fetch(getReq.url, {
      method: "GET",
      headers: getReq.headers,
    });

    if (!res.ok) {
      return { ok: false, error: `Arquivo não encontrado no backup (${res.status})` };
    }

    const arr = await res.arrayBuffer();
    const buffer = Buffer.from(arr);

    if (params.expectedSha256) {
      const actual = sha256Hex(buffer);
      if (actual !== params.expectedSha256) {
        return {
          ok: false,
          error: `Integridade violada na restauração (SHA-256 ${actual} != ${params.expectedSha256})`,
        };
      }
    }

    return { ok: true, buffer };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro ao baixar do backup independente" };
  }
}
