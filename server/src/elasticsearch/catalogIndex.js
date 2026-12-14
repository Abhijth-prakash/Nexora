const { CatalogIndexError } = require("./errors");
const { randomUUID } = require("node:crypto");
const { models, captureCatalogResumeToken } = require("./catalogChanges");

const ALIAS = "nexora-catalog";
const KEYWORD = { type: "keyword" };
const mappings = {
  dynamic: "strict",
  properties: {
    kind: KEYWORD, groupId: KEYWORD, entityId: KEYWORD, variantId: KEYWORD,
    categoryId: KEYWORD, subCategoryId: KEYWORD,
    sku: KEYWORD,
    name: { type: "text" },
    autocomplete: { type: "search_as_you_type" },
    thumbnail: { type: "keyword", index: false, doc_values: false },
  },
};

const groupIdFor = (kind, id) => `${kind}:${id}`;

function documentsFor(kind, doc) {
  if (!doc || (kind === "product" ? doc.visible !== true : doc.isVisible !== true)) return [];
  const id = String(doc._id);
  const groupId = groupIdFor(kind, id);
  const base = { kind, groupId, entityId: id, name: doc.name, autocomplete: doc.name };

  if (kind !== "product") {
    return [{
      id: groupId,
      source: {
        ...base,
        ...(kind === "subcategory" && { categoryId: String(doc.category), subCategoryId: id }),
        ...(doc.image?.url && { thumbnail: doc.image.url }),
      },
    }];
  }

  return [null, ...(doc.variants ?? [])].map(variant => {
    const variantId = variant ? String(variant._id) : null;
    const sku = (variant ? variant.sku : doc.sku)?.toLowerCase();
    return {
      id: `${groupId}:${variantId ?? "base"}`,
      source: {
        ...base, variantId, ...(sku && { sku }),
        categoryId: String(doc.category), subCategoryId: String(doc.subCategory),
        autocomplete: [doc.name, doc.brand, variant?.color ?? doc.color, ...(variant?.size ?? doc.size ?? [])]
          .filter(Boolean).join(" "),
        thumbnail: variant?.images?.[0] ?? doc.images?.[0] ?? null,
      },
    };
  });
}

async function writeDocuments(client, index, documents, refresh = false) {
  if (!documents.length) return;
  const operations = documents.flatMap(({ id, source }) => [{ index: { _id: id } }, source]);
  const result = await client.bulk({ index, operations, refresh });
  if (result.errors) {
    const failed = result.items?.find(item => item.index?.error)?.index;
    const errorType = failed?.error?.type;
    throw new CatalogIndexError("Elasticsearch rejected a catalog document", {
      itemStatus: Number.isInteger(failed?.status) ? failed.status : undefined,
      itemErrorType: typeof errorType === "string" && /^[a-z_]{1,80}$/.test(errorType) ? errorType : undefined,
    });
  }
}

async function syncEntity(client, index, kind, id) {
  const doc = await models[kind].findById(id).lean();
  const documents = documentsFor(kind, doc);
  await writeDocuments(client, index, documents, "wait_for");
  const result = await client.deleteByQuery({
    index, refresh: true, conflicts: "abort",
    query: { bool: {
      filter: [{ term: { groupId: groupIdFor(kind, id) } }],
      must_not: documents.length ? [{ ids: { values: documents.map(entry => entry.id) } }] : [],
    } },
  });
  if (result.timed_out || result.failures?.length || result.version_conflicts) {
    throw new CatalogIndexError("Catalog index cleanup failed");
  }
}

async function activeIndices(client) {
  try {
    return Object.keys(await client.indices.getAlias({ name: ALIAS }));
  } catch (error) {
    if (error.meta?.statusCode === 404) return [];
    throw error;
  }
}

async function rebuildCatalog(client, db) {
  const resumeToken = await captureCatalogResumeToken(db);

  const index = `${ALIAS}-v1-${Date.now()}-${randomUUID().slice(0, 8)}`;
  await client.indices.create({ index, mappings });
  for (const [kind, model] of Object.entries(models)) {
    let batch = [];
    for await (const doc of model.find().lean().cursor()) {
      for (const entry of documentsFor(kind, doc)) {
        batch.push(entry);
        if (batch.length === 400) {
          await writeDocuments(client, index, batch);
          batch = [];
        }
      }
    }
    await writeDocuments(client, index, batch);
  }

  await client.indices.refresh({ index });
  await db.collection("catalog_search_checkpoints").updateOne(
    { _id: index }, { $set: { resumeToken } }, { upsert: true }
  );
  const previous = await activeIndices(client);
  await client.indices.updateAliases({ actions: [
    ...previous.map(old => ({ remove: { index: old, alias: ALIAS } })),
    { add: { index, alias: ALIAS } },
  ] });
  return index;
}

module.exports = { ALIAS, mappings, documentsFor, syncEntity, activeIndices, rebuildCatalog };
