const schemas = require("../../utils/requestValidation");
const { Idvalidation } = require("../../utils/validation");
const Address = require('../../models/Address');
const BaseController = require('../baseController');
const Addressservice = require('../../services/Addressservice');
const { AddressValidation } = require('../../utils/validation');
const AuthService = require('../../services/Authservice');


class AddressController extends BaseController{


    //get address
    static getAddress = BaseController.asyncHandler(
        async(req,res)=>{
            const id = req.userId

            const result =  await Addressservice.getAddress(id)

             BaseController.logAction(
                  `address fetched for user ${id}`
                )

        return this.sendSuccessResponse(
      res,
      "address fetched for user",
      { address: result },
      200
    )

        }
    )


    //add address

    static addAddress = BaseController.asyncHandler(
        async(req,res)=>{   
            const id = req.userId
            const validateData = BaseController.validateRequest(AddressValidation,req.body)

             await Addressservice.addAddress(id,validateData)

             return this.sendSuccessResponse(
      res,
      "address added  for user",
      null,
      201
    )

        }
    )

    //edit address

static updateAddress = BaseController.asyncHandler(
  async (req, res) => {
    const userId = req.userId
    const id = BaseController.validateRequest(Idvalidation, req.params.id);

    const validateData = BaseController.validateRequest(
      AddressValidation,
      req.body
    )

    await Addressservice.updateAddress(
      userId,
      id,
      validateData
    )

    return this.sendSuccessResponse(
      res,
      "address updated for user",
      null,
      200
    )
  }
)

    //delete address


    static deleteAddress = BaseController.asyncHandler(
        async(req,res)=>{
            const { id } = BaseController.validateRequest(schemas.idBody, req.body);
            const user = req.userId

         await Addressservice.deleteAddress(id,user)   

      return this.sendSuccessResponse(
      res,
      "Address deleted successfully",
      null,
      200
    )
        }

        
    )
    

}

module.exports = AddressController