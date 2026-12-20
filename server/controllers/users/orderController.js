const ReportingService = require("../../services/ReportingService");
const schemas = require("../../utils/requestValidation");
const { Idvalidation } = require("../../utils/validation");
const OrderService = require("../../services/Orderservice");
const BaseController = require("../baseController");
const config = require('../../config/config');
const PaymentService = require("../../services/Paymentservice");


class OrderController extends BaseController{


    //stockvalidation
    static StockValidation = BaseController.asyncHandler(async (req, res) => {
    const { buyNowItem } = BaseController.validateRequest(schemas.stockValidation, req.body);
    const result = await OrderService.StockValidation(
        req.userId,
        buyNowItem
    );

    return this.sendSuccessResponse(
        res,
        "Stock validated successfully",
        result,
        200
    );
});


//orderSummary
static orderSummary = BaseController.asyncHandler(async (req, res) => {
  const query = BaseController.validateRequest(schemas.checkoutSummaryQuery, req.query);
  const body = BaseController.validateRequest(schemas.checkoutSummaryBody, req.body);
  const couponId = query.couponId || body.couponId;
  const isBuyNow = query.isBuyNow || body.isBuyNow;
  const { productId, variantId, quantity, size } = query;
  const buyNowItem = isBuyNow
    ? BaseController.validateRequest(schemas.cartItem, body.buyNowItem || { productId, variantId, quantity, size })
    : null;

  const summary = await OrderService.orderSummary(
    req.userId,
    couponId,
    buyNowItem
  );
  return this.sendSuccessResponse(
    res,
    "Order summary fetched successfully",
    summary,
    200
  );
});

//orderVerification
static GenerateOrder = BaseController.asyncHandler(
  async (req, res) => {

      const user = req.userId

    const result = await OrderService.GenerateOrder(
      user,
      BaseController.validateRequest(schemas.generateOrder, req.body)
    );

     BaseController.logAction(
           `Checkout verified: stock reserved and order ${result.orderId} created for user ${user}`
        );
  
    return this.sendSuccessResponse(
      res,
      `checkout verified , stock reserved, order created orderId=${result.orderId} for user ${result.user}  `,
      {
        reservationId: result.reservationId,
        expiresAt: result.expiresAt,
        address: result.address,
        summary: result.summary,
        orderId:result.orderId
      },
      200
    );
  }
);

//razorpay payment handler
static razorPaymentController = BaseController.asyncHandler(
  async (req,res)=>{
    const { orderId } = BaseController.validateRequest(schemas.orderIdBody, req.body);
    const user = req.userId
    const result = await PaymentService.razorpayService(orderId, user)

    if (result.isPaid) {
      return this.sendSuccessResponse(
        res,
        "Order is already paid",
        result,
        200
      );
    }

    BaseController.logAction(
      `Razorpay order ready | Razorpay Order ID: ${result.razorpayOrderId} | Time: ${new Date().toISOString()}`
    );

    return this.sendSuccessResponse(
      res,
      `paymentOrder successfully ready ${result.orderId}`,
      { 
        razorpayOrderId:result.razorpayOrderId,
        amount: result.amount,
        currency: result.currency,
        keyId: config.RazorPay.api_key,
        orderId:result.orderId,
        expiresAt: result.expiresAt,
      },
      201
    )
  }
)



//verify payment
static verifyPayment = BaseController.asyncHandler(
  async (req,res)=>{
    const user = req.userId
    const data = BaseController.validateRequest(schemas.razorpayVerification, req.body);
    const result = await PaymentService.verifyPayment(user, data);

BaseController.logAction(
  `Payment verified successfully | Order ID: ${result._id} | Razorpay Order ID: ${data.razorpay_order_id} | Payment ID: ${data.razorpay_payment_id} | Time: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`
);

     return this.sendSuccessResponse(
      res,
      `payment verified successfully`  ,
      result,
      201
    )
  }
)

//record payment failure
static recordPaymentFailure = BaseController.asyncHandler(
  async (req, res) => {
    const user = req.userId;
    const data = BaseController.validateRequest(schemas.paymentFailure, req.body);
    const result = await PaymentService.recordPaymentFailure(user, data);

    BaseController.logAction(
      `Payment failure recorded for order ${result.orderId || data.orderId} | User: ${user}`
    );

    return this.sendSuccessResponse(
      res,
      "Payment failure status recorded",
      result,
      200
    );
  }
);

//get payment status
static getPaymentStatus = BaseController.asyncHandler(
  async (req, res) => {
    const user = req.userId;
    const orderId = BaseController.validateRequest(Idvalidation, req.params.orderId);
    const result = await PaymentService.getPaymentStatus(user, orderId);

    return this.sendSuccessResponse(
      res,
      "Payment status fetched successfully",
      result,
      200
    );
  }
);



//cod verify otp
static SendCodOtp = BaseController.asyncHandler(
  async (req, res) => {

    const userId = req.userId;
    const { orderId } = BaseController.validateRequest(schemas.orderIdBody, req.body);


    const email = await PaymentService.SendCodOtp(userId, orderId);

    BaseController.logAction(
      `COD otp has been sent to ${email}`
    );

    return this.sendSuccessResponse(
      res,
      "OTP has been sent successfully",
      null,
      200
    );
  }
);

//verifycodOtp
static verifyCodOtp = BaseController.asyncHandler(
  async (req, res) => {
    const userId = req.userId;
    const data = BaseController.validateRequest(schemas.codOtp, req.body);
    const { orderId } = data;
    const verifiedOrder = await PaymentService.verifyCodOtp(userId, data);

    BaseController.logAction(
      `COD OTP verified successfully | Order ID: ${orderId}`
    );

    return this.sendSuccessResponse(
      res,
      "COD OTP verified successfully",
      verifiedOrder,
      200
    );
  }
);


//getorders
static getOrders = BaseController.asyncHandler(
  async (req, res) => {
    const userId = req.userId;
    const { page, search } = BaseController.validateRequest(schemas.orderSearch, req.query);

    const orders = await OrderService.getOrders(
      userId,
      Number(page),
      search
    );

    BaseController.logAction(
      `fetched orders for user ${userId}`
    );
    return this.sendSuccessResponse(
      res,
      `fetched orders for user ${userId}`,
      orders,
      200
    );
  }
);


//getOrders for admin
static report = BaseController.asyncHandler(async (req, res) => {
  const query = BaseController.validateRequest(schemas.adminReport, req.query);
  const report = await ReportingService.report(query);
  BaseController.logAction("ADMIN_REPORT", req.admin, { view: query.view });
  return BaseController.sendSuccessResponse(res, "Report generated", report);
});

static getOrdersAdmin = BaseController.asyncHandler(
  async (req, res) => {

    const query = BaseController.validateRequest(schemas.adminOrdersQuery, req.query);
    const orders = await OrderService.getOrdersAdmin(query);

    BaseController.logAction(
      `fetched orders for admin `
    );

    return this.sendSuccessResponse(
      res,
      `fetched orders for admin `,
      orders,
      200
    );
  }
);



static confirmCodCollection = BaseController.asyncHandler(async (req, res) => {
  const id = BaseController.validateRequest(Idvalidation, req.params.id);
  BaseController.validateRequest(schemas.codCollection, req.body);
  await OrderService.confirmCodCollection(id, req.admin._id);
  return this.sendSuccessResponse(res, "COD collection confirmed", null, 200);
});

static updateOrderStatus = BaseController.asyncHandler(
  async (req, res) => {
    const id = BaseController.validateRequest(Idvalidation, req.params.id);
    const { status } = BaseController.validateRequest(schemas.orderStatus, req.body);

    
    const order = await OrderService.updateOrderStatus(id, status);

    BaseController.logAction(`updated order ${id} to ${status}`);

    return this.sendSuccessResponse(res, "order status updated", null, 200);
  }
);


//cancel order
static cancelOrder = BaseController.asyncHandler(
  async (req, res) => {
    const id = BaseController.validateRequest(Idvalidation, req.params.id);
    const { cancelReason } = BaseController.validateRequest(schemas.cancellation, req.body);
    const user = req.userId;

    const order = await OrderService.cancelOrder(user, {
      orderId: id,
      cancelReason,
    });

    BaseController.logAction(`cancelled order ${id}`);

    return this.sendSuccessResponse(res, "order cancelled successfully", null, 200);
  }
);


//cancel single item
static cancelOrderItem = BaseController.asyncHandler(
  async (req, res) => {
    const { orderId, itemId } = BaseController.validateRequest(schemas.orderItemParams, req.params);
    const { cancelReason } = BaseController.validateRequest(schemas.cancellation, req.body);
    const user = req.userId;

    const result = await OrderService.cancelOrderItem(user, {
      orderId,
      itemId,
      cancelReason,
    });

    BaseController.logAction(`cancelled item ${itemId} of order ${orderId}`);

    return this.sendSuccessResponse(
      res,
      result.orderCancelled
        ? "Last item cancelled, order cancelled successfully"
        : "Item cancelled successfully",
      null,
      200
    );
  }
);



//paybywallet 
static payByWallet = BaseController.asyncHandler(
  async (req, res) => {
    const id = BaseController.validateRequest(Idvalidation, req.params.id);
    const user = req.userId;

    const order = await PaymentService.PayByWallet(user, {
      orderId: id,
    });

    BaseController.logAction(`paid order ${id} by wallet for user ${user}`);

    return this.sendSuccessResponse(
      res,
      "order paid successfully",
      order,
      200
    );
  }
);


}



module.exports = OrderController