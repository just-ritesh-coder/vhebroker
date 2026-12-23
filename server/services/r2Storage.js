const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');

let client;
function configuration() {
  const names = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'R2_ENDPOINT'];
  const missing = names.filter((name) => !String(process.env[name] || '').trim());
  if (missing.length) throw Object.assign(new Error('POD storage is not configured.'), { code: 'R2_NOT_CONFIGURED' });
  const endpoint = String(process.env.R2_ENDPOINT).trim();
  if (!/^https:\/\//i.test(endpoint)) throw Object.assign(new Error('POD storage endpoint is invalid.'), { code: 'R2_NOT_CONFIGURED' });
  const bucket = String(process.env.R2_BUCKET_NAME).trim();
  if (bucket !== 'vhe-pod') throw Object.assign(new Error('POD storage bucket is not configured correctly.'), { code: 'R2_NOT_CONFIGURED' });
  return { endpoint, bucket };
}
function getClient() {
  if (!client) {
    const { endpoint } = configuration();
    client = new S3Client({ region: 'auto', endpoint, forcePathStyle: true,
      credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY } });
  }
  return client;
}
async function putObject(key, body, contentType) {
  const { bucket } = configuration();
  await getClient().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
}
async function getObject(key) {
  const { bucket } = configuration();
  const response = await getClient().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const chunks = [];
  for await (const chunk of response.Body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}
async function deleteObject(key) {
  const { bucket } = configuration();
  await getClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
module.exports = { configuration, putObject, getObject, deleteObject };
