const schemas = require("../../utils/requestValidation");
const CategoryService = require("../../services/Categoryservice");
const { CategoryValidation, Idvalidation } = require("../../utils/validation");
const BaseController = require("../baseController");


class CategoryController extends BaseController{

    //addCategory
    static addCategory = BaseController.asyncHandler(
    async (req, res) => {

        const validatedData = BaseController.validateRequest(
            CategoryValidation,
            req.body
        );

        const result = await CategoryService.addCategory(validatedData, req.file);

        let message;

        if (result.type === "subcategory") {
            message = `Added new subcategory successfully ${result.name}`;
        } else {
            message = `Added new category successfully ${result.name}`;
        }

        BaseController.sendSuccessResponse(
            res,
            message,
            null,
            201
        );
    }
);

    static addSubcategory = BaseController.asyncHandler(async (req, res) => {
        const id = BaseController.validateRequest(Idvalidation, req.params.id);
        const { name } = BaseController.validateRequest(schemas.createSubcategoryBody, req.body);
        const subcategory = await CategoryService.addSubcategory(id, name);
        BaseController.sendSuccessResponse(res, "Subcategory added successfully", subcategory, 201);
    });

    static updateSubcategory = BaseController.asyncHandler(async (req, res) => {
        const { id, subId } = BaseController.validateRequest(schemas.subcategoryParams, req.params);
        const changes = BaseController.validateRequest(schemas.updateSubcategoryBody, req.body);
        const result = await CategoryService.updateSubcategory(id, subId, changes);
        BaseController.sendSuccessResponse(res, "Subcategory updated", result);
    });

    //get all category

    static getCategories = BaseController.asyncHandler(
        async(req,res)=>{

        const { page, search, filter } = BaseController.validateRequest(schemas.adminCategoriesQuery, req.query);
            const result =await CategoryService.getcategories(page,search,filter)

               BaseController.sendSuccessResponse(
            res,
            ` successfully get all categories`  ,
            result,
            200
        )
        }
    )


    //get category by id

    static getCategory = BaseController.asyncHandler(
        async(req,res)=>{
            const id = BaseController.validateRequest(Idvalidation, req.params.id);
            const result = await CategoryService.getCategory(id)



               BaseController.sendSuccessResponse(
            res,
            ` successfully get category`  ,
            result,
            200
        )
        }
    )
//delete category

static deleteCategory = BaseController.asyncHandler(
    async(req,res)=>{
        const id = BaseController.validateRequest(Idvalidation, req.params.id);

        const result = await CategoryService.deleteCategory(id)

          BaseController.sendSuccessResponse(
            res,
            ` successfully deleted category`  ,
            null,
            200
        )

    }
)

//edit category

static editCategory = BaseController.asyncHandler(
    async(req,res)=>{
        const id = BaseController.validateRequest(Idvalidation, req.params.id);
        const validateData = BaseController.validateRequest(CategoryValidation,req.body)

        const result = await CategoryService.UpdateCategory(validateData,id,req.file)

          BaseController.sendSuccessResponse(
            res,
            ` successfully updated category`  ,
            null,
            200
        )
    }
)

static Hidecategory  = BaseController.asyncHandler(
    async(req,res)=>{
        const id = BaseController.validateRequest(Idvalidation, req.params.id);
        await CategoryService.hideCategory(id)

         BaseController.sendSuccessResponse(
            res,
            ` successfully hide category`  ,
            null,
            200
        )
        
    }
)


static unHidecategory = BaseController.asyncHandler(
    async(req,res)=>{
        const id = BaseController.validateRequest(Idvalidation, req.params.id);
        await CategoryService.unHidecategory(id)

         BaseController.sendSuccessResponse(
            res,
            ` successfully unhide category`  ,
            null,
            200
        )
        
    }
)


//delete subCategory


static deleteSubcategory = BaseController.asyncHandler(
    async(req,res)=>{
        const { id, subId } = BaseController.validateRequest(schemas.subcategoryParams, req.params);

        await CategoryService.deleteSubcategory(id,subId)

        BaseController.sendSuccessResponse(
            res,
           "Successfully deleted Subcategory"  ,
            null,
            200
        )
    }
)


static getallCategories = BaseController.asyncHandler(
    async(req,res)=>{

         const result =await CategoryService.getallcategories()

               BaseController.sendSuccessResponse(
            res,
            ` successfully get all categories`  ,
            result,
            200
        )
        
    }
)


        
    
}


module.exports = CategoryController