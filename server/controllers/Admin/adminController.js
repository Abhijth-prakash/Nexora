const Admin = require("../../models/Admin");
const { versionFilter } = require("../../utils/jwt");
const Adminservice = require("../../services/Adminservice");
const { loginValidate, EmailValidation, resetPassValidation } = require('../../utils/validation');
const BaseController = require('../baseController');



class AdminController extends BaseController{

  static Session = BaseController.asyncHandler(async (req, res) => {
    return BaseController.sendSuccessResponse(res, "Admin session verified", {
      admin: req.admin.getPublicProfile(),
      expiresAt: req.adminExpiresAt,
    });
  });

  //login
    static Login = BaseController.asyncHandler(
        
        async(req,res)=>{
           const validatedData = BaseController.validateRequest(loginValidate,req.body)
           const result = await Adminservice.login(validatedData)

    res.set("Cache-Control", "private, no-store");
    res.cookie("adminToken", result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: result.expiresIn * 1000,
    });

    BaseController.logAction("ADMIN_LOGIN", result.admin);

    BaseController.sendSuccessResponse(
      res,
      "Login successful",
      {
        admin: result.admin,
        expiresIn: result.expiresIn,
      },
      200,
    );

        }
    )


    //forget password
static Forgetpassword = BaseController.asyncHandler(
  async (req, res) => {
    const Email = BaseController.validateRequest(
      EmailValidation,
      req.body
    );

    await Adminservice.Forgetpass(Email.email);

    BaseController.logAction(
      `Password reset email sent for ${Email.email}`
    );

    return BaseController.sendSuccessResponse(
      res,
      "Reset password email sent",
      null,
      200
    );
  }
);

static Resetpassword = BaseController.asyncHandler(
  async(req,res)=>{
    const data =  BaseController.validateRequest(resetPassValidation,req.body)
    await Adminservice.passwordReset(data)

     BaseController.logAction(
      `Password succesfully reset`
    );

    return BaseController.sendSuccessResponse(
      res,
      "Password succesfully reset",
      null,
      200
    );

  }
)

//logout


static Logout = BaseController.asyncHandler(
  async(req,res)=>{
     await Admin.updateOne({ _id: req.AdminId, tokenVersion: versionFilter(req.admin.tokenVersion) },
       { $inc: { tokenVersion: 1 } });
     res.clearCookie("adminToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    });

    BaseController.logAction(
      "admin logout successfully"
    );

    return this.sendSuccessResponse(
      res,
      "admin logout successfully",
      null,
      200
    );
  }
)

}


module.exports = AdminController