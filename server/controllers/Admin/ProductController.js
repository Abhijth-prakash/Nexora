const schemas = require("../../utils/requestValidation");
const {ProductValidation,Idvalidation, UpdateProductValidation, VariantValidation} = require("../../utils/validation");
const BaseController = require("../baseController");
const ProductService = require('../../services/ProductService')

const { ValidationError } = require("../../utils/errors");

function parseProductForm(body = {}) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return body;
    const { size, ...fields } = body;
    if (size === "" || size === "undefined" || size === undefined) return fields;
    if (typeof size !== "string") return { ...fields, size };

    try {
        if (size.length > 15000) throw new Error("Size field is too long");
        return { ...fields, size: JSON.parse(size) };
    } catch {
        throw new ValidationError("Validation failed", [
            { field: "size", message: "Size must be a JSON array" },
        ]);
    }
}

class ProductController extends BaseController{

    //adding product
static addProduct = BaseController.asyncHandler(
    async (req, res) => {
        const validatedData = BaseController.validateRequest(
            ProductValidation,
            parseProductForm(req.body)
        );

        const result = await ProductService.addProduct(
            validatedData,
            req.files
        );

        BaseController.sendSuccessResponse(
            res,
            'Successfully added product',
            null,
            201
        );
    }
);

    //visible toggling

static visibleToggle = BaseController.asyncHandler(
    async (req, res) => {

        const { id } = BaseController.validateRequest(schemas.idQuery, req.query);

        const result = await ProductService.visibleToggle(id);

        BaseController.sendSuccessResponse(
            res,
            'Product visibility toggled successfully',
            null,
            200
        );
    }
);

//delete product
static DeleteProduct = BaseController.asyncHandler(
    async (req, res) => {
        const id = BaseController.validateRequest(
            Idvalidation,
            req.params.id
        );

        const result = await ProductService.Delete(id);

        BaseController.sendSuccessResponse(
            res,
            'Product deleted successfully',
            null,
            200
        );
    }
);

//update product

static UpdateProduct = BaseController.asyncHandler(
    async (req,res)=>{
        const id = BaseController.validateRequest(Idvalidation, req.params.id);
         const data = BaseController.validateRequest(
            UpdateProductValidation, parseProductForm(req.body)
        );

        await ProductService.updateProduct(id,data,req.files)
         BaseController.sendSuccessResponse(
            res,
            'Product updated successfully',
            null,
            200
        );

    }
)

//get all products

static GetProducts = BaseController.asyncHandler(
  async (req, res) => {

      const { page, search, sort, filter } = BaseController.validateRequest(schemas.adminProductsQuery, req.query);
    const result = await ProductService.getProducts(page,search,sort,filter);

    BaseController.sendSuccessResponse(
      res,
      "Products fetched successfully",
      result,
      200
    );
  }
);

//get productby id
static GetProductbyid = BaseController.asyncHandler(
  async (req, res) => {
    const id = BaseController.validateRequest(Idvalidation, req.params.id);

    const result = await ProductService.getProductByid(id);

    BaseController.sendSuccessResponse(
      res,
      "Product fetched successfully",
      result,
      200
    );
  }
);

//add variants

static addVariant = BaseController.asyncHandler(
    async (req,res)=>{
        const id = BaseController.validateRequest(Idvalidation, req.params.id);

        const validatedData = BaseController.validateRequest(VariantValidation, parseProductForm(req.body))

        const result = await ProductService.addVariant(id,validatedData,req.files)

         BaseController.sendSuccessResponse(
      res,
      "add variant successfully",
      null,
      201
    );

    }
)

//delete variant

static deleteVariant = BaseController.asyncHandler(
    async (req,res)=>{
        const { id, variantId } = BaseController.validateRequest(schemas.variantParams, req.params);

        await ProductService.deleteVariant(id,variantId)

          BaseController.sendSuccessResponse(
      res,
      "delete variant successfully",
      null,
      200
    );
    }
)

}

module.exports = ProductController