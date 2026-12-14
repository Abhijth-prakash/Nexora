const BaseController = require("../baseController");
const { catalogSuggestionsQuery } = require("../../utils/requestValidation");
const CatalogSearchService = require("../../services/CatalogSearchService");

const suggest = BaseController.asyncHandler(async (req, res) => {
  const query = BaseController.validateRequest(catalogSuggestionsQuery, req.query);
  const suggestions = await CatalogSearchService.suggest(query);
  res.set("Cache-Control", "no-store");
  BaseController.sendSuccessResponse(res, "Catalog suggestions fetched", suggestions);
});

module.exports = { suggest };
