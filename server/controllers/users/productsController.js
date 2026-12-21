const { cachedProductList, cachedProductDetail } = require("../../src/redis");
const schemas = require("../../utils/requestValidation");
const UserproductService = require("../../services/UserproductService");
const {
  Idvalidation, ReviewValidation, ReviewEligibilityValidation, GetReviewsValidation, UpdateReviewValidation,
} = require("../../utils/validation");
const BaseController = require("../baseController")

class ProductsController extends BaseController{


    //get products
    static getProducts = BaseController.asyncHandler(
        async(req,res)=>{

            const query = BaseController.validateRequest(schemas.productsQuery, req.query);
            const { limit, slug, page, subCategory, category, minprice, maxprice, sort, freeOnly, brand: brands } = query;
            const brand = brands ? brands.split(",") : [];

            const result = await cachedProductList(query, () =>
                UserproductService.getProducts(limit, slug, page, subCategory, category, brand, minprice, maxprice, sort, freeOnly, query.q)
            );

            return this.sendSuccessResponse(
      res,
      "products  fetched successfully",
      result,
      200
    );
        }
    )

    static getCatalogFacets = BaseController.asyncHandler(async (req, res) => {
      const query = BaseController.validateRequest(schemas.catalogFacetsQuery, req.query);
      const facets = await cachedProductList({ ...query, scope: "facets" }, () =>
        UserproductService.getCatalogFacets(query.slug, query.subCategory, query.category)
      );
      return this.sendSuccessResponse(res, "Catalog filters fetched successfully", facets, 200);
    });

    //getproductByid
    static GetProductbyid = BaseController.asyncHandler(
      async (req, res) => {
        const { id } = BaseController.validateRequest(schemas.idQuery, req.query);
    
        const result = await cachedProductDetail(id, () => UserproductService.getProductByid(id));
    
        BaseController.sendSuccessResponse(
          res,
          "Product fetched successfully by id for userside",
          result,
          200
        );
      }
    );



    static getCategories = BaseController.asyncHandler(
        async(req,res)=>{

                const { limit } = BaseController.validateRequest(schemas.categoriesQuery, req.query);
               const result = await UserproductService.getCategories(limit)


                return this.sendSuccessResponse(
      res,
      "categories  fetched successfully",
      result,
      200
    );


        }
    )



    //getcategoryTree
    static getCategoryTree = BaseController.asyncHandler(
    async (req, res) => {
        const result = await UserproductService.getCategoryTree()
        return this.sendSuccessResponse(res, "category tree fetched successfully", result, 200)
    }
)



//creatingReview
static createReview = BaseController.asyncHandler(async (req, res) => {
  const userId = req.userId;

   const data = BaseController.validateRequest(ReviewValidation, req.body);

  const newReview = await UserproductService.createReview(userId, data);

  BaseController.logAction(
    `Review ${newReview._id} created by user ${userId} for product ${data.productId}`
  );

  return this.sendSuccessResponse(
    res,
    "Review added successfully",
    newReview,
    201
  );
});


// updatingReview
static updateReview = BaseController.asyncHandler(async (req, res) => {
  const userId = req.userId;
  const reviewId = BaseController.validateRequest(Idvalidation, req.params.reviewId);
  const data = BaseController.validateRequest(UpdateReviewValidation, req.body);

  const updatedReview = await UserproductService.updateReview(
    userId,
    reviewId,
    data
  );

  BaseController.logAction(
    `Review ${reviewId} updated by user ${userId}`
  );

  return this.sendSuccessResponse(
    res,
    "Review updated successfully",
    null,
    200
  );
});


//getReviews
static getReviews = BaseController.asyncHandler(async (req, res) => {
  const { productId, variantId, page, limit } = BaseController.validateRequest(
    GetReviewsValidation,
    req.query
  );
  

  console.log(productId)
  const result = await UserproductService.getReviews(productId, {
    variantId: variantId || null,
    page,
    limit,
  });


  BaseController.logAction(
    `Fetched reviews for product ${productId} (page ${page})`
  );
   
  return this.sendSuccessResponse(
    res,
    "Reviews fetched successfully",
    result,
    200
  );
});

static checkEligible = BaseController.asyncHandler(async (req, res) => {
  const { productId, variantId } = BaseController.validateRequest(
    ReviewEligibilityValidation,
    { productId: req.params.productId, variantId: req.query.variantId }
  );
  const userId = req.userId;

  const result = await UserproductService.checkReviewEligibility(
    userId,
    productId,
    variantId
  );

  BaseController.logAction(
    `Review eligibility checked for user ${userId} and product ${productId}`
  );

  return this.sendSuccessResponse(
    res,
    "Review eligibility checked successfully",
    result,
    200
  );
});

}


module.exports = ProductsController