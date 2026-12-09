const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

const DEFAULT_EXPIRES = 900;

function presignExpiresSeconds() {
  const raw = process.env.PRESIGN_EXPIRES_SECONDS;
  if (!raw) return DEFAULT_EXPIRES;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 60 || n > 3600) return DEFAULT_EXPIRES;
  return n;
}

function s3Client() {
  return new S3Client({});
}

const HTTP_METHOD = {
  put: "PUT",
  get: "GET",
  delete: "DELETE",
};

async function createPresignedUrl({
  action,
  bucket,
  objectKey,
  contentType,
  contentLength,
  responseContentDisposition,
  responseContentType,
}) {
  const expiresIn = presignExpiresSeconds();
  let command;
  if (action === "put") {
    command = new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: contentType,
      ContentLength: contentLength,
    });
  } else if (action === "get") {
    command = new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ...(responseContentDisposition ? { ResponseContentDisposition: responseContentDisposition } : {}),
      ...(responseContentType ? { ResponseContentType: responseContentType } : {}),
    });
  } else {
    command = new DeleteObjectCommand({ Bucket: bucket, Key: objectKey });
  }

  const url = await getSignedUrl(s3Client(), command, { expiresIn });
  return {
    url,
    expiresInSeconds: expiresIn,
    method: HTTP_METHOD[action],
  };
}

module.exports = { createPresignedUrl, presignExpiresSeconds };