const schemas = require("../../utils/requestValidation");
const OrderService = require("../../services/Orderservice");
const CouponService = require("../../services/CouponService");
const { Idvalidation, couponValidation, updateCouponValidation } = require("../../utils/validation");
const BaseController = require("../baseController");


class CouponController extends BaseController{

    //addCoupon
    static addCoupon = BaseController.asyncHandler(
        async(req,res)=>{
            const validatedData = BaseController.validateRequest(couponValidation,req.body)

            
            const result = await CouponService.addCoupon(validatedData) 


 BaseController.sendSuccessResponse(
            res,
            `succefully added coupon ${validatedData.code}`,
            null,
            201
        );
        }
    )

    //getcoupns
    static getCoupons = BaseController.asyncHandler(
    async (req, res) => {
        const {
            page = 1,
            limit = 10,
            search = "",
            filter = "",
        } = BaseController.validateRequest(schemas.couponQuery, req.query);

        const result = await CouponService.getAllCoupons(
            page,
            limit,
            search,
            filter
        );

        BaseController.sendSuccessResponse(
            res,
            "Successfully fetched coupons",
            result,
            200
        );
    }
);


//activeToggle
static activeToggle = BaseController.asyncHandler(
    async (req, res) => {
        const id = BaseController.validateRequest(Idvalidation, req.params.id);

        const result = await CouponService.activeToggle(id);

        BaseController.sendSuccessResponse(
            res,
            `Successfully ${result.isActive ? "activated" : "deactivated"} coupon ${result.code}`,
            result,
            200
        );
    }
);

//delete coupon
static delete = BaseController.asyncHandler(async (req, res) => {
  const id = BaseController.validateRequest(Idvalidation, req.params.id);

  await CouponService.delete(id);

  BaseController.sendSuccessResponse(
    res,
    "Coupon deleted successfully",
    null,
    200
  );
});

//update coupon
static update = BaseController.asyncHandler(async (req, res) => {
  const id = BaseController.validateRequest(Idvalidation, req.params.id);
  const data = BaseController.validateRequest(updateCouponValidation, req.body);

  const result = await CouponService.update(id, data);
  BaseController.sendSuccessResponse(
    res,
    "Coupon updated successfully",
    null,
    200
  );
});

static usage = BaseController.asyncHandler(async (req, res) => {
  const id = BaseController.validateRequest(Idvalidation, req.params.id);
  const query = BaseController.validateRequest(schemas.couponUsageQuery, req.query);
  const result = await CouponService.usage(id, query);
  BaseController.sendSuccessResponse(res, "Coupon usage fetched", result);
});

//getByid 
static getByid = BaseController.asyncHandler(async (req, res) => {
  const id = BaseController.validateRequest(Idvalidation, req.params.id);

  const result = await CouponService.getByid(id);

  BaseController.sendSuccessResponse(
    res,
    "Coupon fetched successfully",
    result,
    200
  );
});


//getCoupnsForuser
static getCouponsForUser = BaseController.asyncHandler(async (req, res) => {
  const user = req.userId
  const result = await CouponService.getCouponsForUser(user);
  
  BaseController.sendSuccessResponse(
    res,
    "Coupons fetched successfully",
    result,
    200
  );
});


//validateCOupon
static validateCoupon = BaseController.asyncHandler(async (req, res) => {
  const { couponID, code, buyNowItem } = BaseController.validateRequest(schemas.couponPreview, req.body);
  const selection = couponID ?? { code };
  const result = buyNowItem
    ? await OrderService.orderSummary(req.userId, selection, buyNowItem)
    : await CouponService.validateCoupon(req.userId, selection);

  BaseController.sendSuccessResponse(
    res,
    "Coupon validated successfully",
    result,
    200
  );
});

}


module.exports = CouponController