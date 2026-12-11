const schemas = require("../../utils/requestValidation");
const { Idvalidation } = require("../../utils/validation");
const CartService = require("../../services/cartService");
const BaseController = require("../baseController");

class CartController extends BaseController {

//add to cart
  static addtoCart = BaseController.asyncHandler(async (req, res) => {
    const { productId, variantId, size, quantity } = BaseController.validateRequest(schemas.cartItem, req.body);

    const cart = await CartService.addToCart(req.userId, {
      productId,
      variantId,
      size,
      quantity,
    });

    return this.sendSuccessResponse(
      res,
      "Item added to cart successfully",
      cart,
      200
    );
  });


//get cart
  static getCart = BaseController.asyncHandler(async (req, res) => {

    const user = req.userId
    const cart = await CartService.getCart(req.userId,);

    BaseController.logAction(`cart fetched for user ${user}`)

    return this.sendSuccessResponse(
      res,
      `cart successfully fetched for user ${user}`,
      cart,
      200
    );
  });



//qunatity increase or decrese 
static updateCartItem = BaseController.asyncHandler(async (req, res) => {
  const cart = await CartService.updateCartItem(
    req.userId,
    BaseController.validateRequest(Idvalidation, req.params.itemId),
    BaseController.validateRequest(schemas.cartQuantity, req.body).quantity
  );
  return this.sendSuccessResponse(res, "Cart updated successfully", cart, 200);
});


//merging guest cart

static mergeGuestCart = BaseController.asyncHandler(
  async (req, res) => {
    const { items } = BaseController.validateRequest(schemas.cartMerge, req.body);

    
    const skippedItems  =
      await CartService.mergeGuestCart(req.userId, items);

    return this.sendSuccessResponse(
      res,
      "Guest cart merged successfully",
        skippedItems,
      200
    );
  }
);


//deleteCart
static DeleteCart = BaseController.asyncHandler(
  async (req, res) => {
   const userId = req.userId
    
    const result  =
      await CartService.deleteCart(req.userId);

    return this.sendSuccessResponse(
      res,
      " cart deleted successfully",
        null,
      200
    );
  }
);



}

module.exports = CartController;