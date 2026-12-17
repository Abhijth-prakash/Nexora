const { CatalogIndexError } = require("./errors");
const { readFileSync } = require("node:fs");
const { Client } = require("@elastic/elasticsearch");
const { elasticsearch } = require("../../config/config");

let client;

function getClient() {
  if (!elasticsearch.url) return null;
  if (client) return client;

  const node = new URL(elasticsearch.url);
  if (node.username || node.password) throw new CatalogIndexError("Configure Elasticsearch authentication separately");
  if (node.protocol !== "https:" &&
      !(node.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(node.hostname))) {
    throw new CatalogIndexError("Elasticsearch requires HTTPS outside loopback");
  }

  const { apiKey, username, password, caPath } = elasticsearch;
  if (Boolean(username) !== Boolean(password) || (apiKey && username)) {
    throw new CatalogIndexError("Configure one complete Elasticsearch authentication method");
  }
  client = new Client({
    node: node.href,
    auth: apiKey ? { apiKey } : username ? { username, password } : undefined,
    tls: { rejectUnauthorized: true, ...(caPath && { ca: readFileSync(caPath) }) },
    maxRetries: 0,
    requestTimeout: 5000,
  });
  return client;
}

async function closeClient() {
  if (!client) return false;
  await client.close();
  client = undefined;
  return true;
}

module.exports = { getClient, closeClient };
