class CatalogIndexError extends Error {
  constructor(message, diagnostics = {}) {
    super(message);
    this.name = "CatalogIndexError";
    this.diagnostics = diagnostics;
  }
}

module.exports = { CatalogIndexError };
