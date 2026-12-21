const { randomUUID } = require("node:crypto");
const Users = require("../models/User");
const logger = require("../utils/logger");
const bcrypt = require("bcrypt");
const Mail = require('../utils/mail')
const {
  ConflictError,
  AuthenticationError,
  NotFoundError,
  AuthorizationError,
  ValidationError,
  OTPError,
} = require("../utils/errors");
const { generateUserToken, versionFilter } = require("../utils/jwt");
const { otp: policy } = require("../config/config");
const activeAccount = claims => ({
  _id: claims.id, tokenVersion: versionFilter(claims.tokenVersion), verified: true, banned: { $ne: true },
});

function revokeSessions(user) {
  user.$inc("tokenVersion", 1);
  user.nexusCancellationEpoch = randomUUID();
  user.pendingEmail = undefined;
  user.googleReauth = undefined;
  user.markModified("pendingEmail");
  user.markModified("googleReauth");
  user.resetToken = null;
  user.resetTokenExpiry = null;
}

class AuthService {
  static async revokeNexusCancellation(userId, version) {
    await Users.updateOne({ _id: userId, tokenVersion: versionFilter(version) }, {
      $inc: { tokenVersion: 1 }, $set: { nexusCancellationEpoch: randomUUID() },
      $unset: { pendingEmail: 1, googleReauth: 1 },
    }, { timestamps: false });
  }

  static async register(userData) {
    try {
      const existingUser = await Users.findOne({
        email: userData.email,
      });

      if (existingUser) {
        throw new ConflictError("email already exists");
      }

      const otp = Mail.generateOTP()
      const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);


     const user = new Users({
        ...userData,
        otp: Mail.otpHash("register:" + userData.email, otp),
        otpExpiry,
        verified: false,
      });
      await user.save();

      try {
        await Mail.sendOTP(user.email, otp, user.name);
      } catch (error) {
        // Only undo this registration, never a verified account or a newer resend.
        await Users.deleteOne({ _id: user._id, verified: false, otp: user.otp, otpExpiry, googleId: null });
        throw error;
      }

      logger.info("Customer registration OTP sent");

      return {
        user: user.getProfile(),
      };
      
    } catch (error) {
      logger.debug("Customer registration failed");
      throw error;
    }
  }


  static async verifyOTP(email, otp) {
    const hash = Mail.otpHash("register:" + email, otp);
    const filter = {
      email, verified: false, banned: { $ne: true }, otpExpiry: { $gt: new Date() },
      otpAttempts: { $lt: policy.attempts },
    };
    const user = await Users.findOneAndUpdate({ ...filter, otp: hash }, {
      $set: { verified: true, otpAttempts: 0 }, $unset: { otp: 1, otpExpiry: 1 },
    }, { returnDocument: "after", select: "+tokenVersion" });
    if (!user) {
      await Users.updateOne({ ...filter, otp: { $ne: hash, $regex: /^[a-f0-9]{64}$/ } },
        { $inc: { otpAttempts: 1 } });
      throw new OTPError("Invalid or expired OTP. Request another code when eligible.");
    }
    return {
      user: user.getProfile(),
      token: generateUserToken({ id: user.id, tokenVersion: user.tokenVersion }),
    };
  }

static async login(userData) {
  try {
    const user = await Users.findOne({ email: userData.email }, "+password +googleId +tokenVersion");

    if (!user?.password || user.banned) {
      throw new AuthenticationError("Invalid email or password");
    }

    const checkpass = await bcrypt.compare(
      userData.password,
      user.password
    );

    if (!checkpass) {
      throw new AuthenticationError("Invalid email or password");
    }

    if (!user.verified) {
      const error = new AuthorizationError("Verify your email before signing in.");
      error.code = "EMAIL_VERIFICATION_REQUIRED";
      throw error;
    }

    logger.info("Customer credentials accepted");

    const token = generateUserToken({
      id: user._id, tokenVersion: user.tokenVersion,
      email: user.email,
      verified: user.verified,
      banned: user.banned,
    });

    return {
      user: user.getProfile(),
      token,
    };
  } catch (error) {
    logger.debug("Customer sign-in failed");
    throw error;
  }
}

static async UserProfile(id) {
  try {
    const user = await Users.findById(id, "+googleId +password");

    if (!user) {
      throw new NotFoundError("User not found");
    }


    return {
      user: user.getProfile(),
    };

  } catch (error) {
    logger.error("Something went wrong while getting user profile");
    throw error;
  }
}

static async Forgetpassword(email) {
  try {
    const user = await Users.findOne({ email });

    if (!user) {
      throw new NotFoundError("Email not registered");
    }

    const token = Mail.generateResetToken();

    const resetTokenExpiry = new Date(
      Date.now() + 10 * 60 * 1000
    );

    await Mail.sendResetPasswordEmail(user.email, token, user.name);
    user.$where = { email: user.email };
    user.resetToken = token;
    user.resetTokenExpiry = resetTokenExpiry;
    await user.save();

    return true;

  } catch (error) {
    logger.error("Failed to send reset password email");

    throw error;
  }
}


//reset password

static async resetPassword(data){
  try{

     const user = await Users.findOne({
        resetToken: data.token,
        resetTokenExpiry: { $gt: new Date() },
      }, "+password +resetToken +resetTokenExpiry");

        if (!user) {
        throw new NotFoundError("Invalid or expired token");
      }

        if (user.password) {
        const prevPassword = await  bcrypt.compare(data.password,user.password)
        if (prevPassword) {
          throw new ConflictError(
            "Please choose a different password. You cannot reuse your current password.",
          );
        }
      }

      user.password = data.password;
      user.$where = { resetToken: data.token, resetTokenExpiry: { $gt: new Date() } };
      revokeSessions(user);
      await user.save();

      logger.info("Customer password reset completed");
      return true;


  }catch(error){
    logger.error('failed to reset password')
    throw error
  }
}

static async resendOtp(email) {
  const user = await Users.findOne({ email, verified: false, banned: { $ne: true } },
    "+otp +otpExpiry +otpAttempts");
  if (!user) return;
  const active = user.otpExpiry > new Date();
  if (active && user.otpAttempts >= policy.attempts) throw new OTPError("Wait for the code to expire.");
  const otp = Mail.generateOTP("register:" + email, user.otp);
  await Mail.sendOTP(email, otp, user.name);
  const saved = await Users.updateOne({
    _id: user._id, verified: false, banned: { $ne: true }, otp: user.otp,
    ...(active && user.otp?.length === 64 ? { otpAttempts: { $lt: policy.attempts } } : { otpExpiry: user.otpExpiry }),
  }, { $set: {
    otp: Mail.otpHash("register:" + email, otp), otpExpiry: new Date(Date.now() + 600000),
    ...((!active || user.otp?.length !== 64) && { otpAttempts: 0 }),
  } });
  if (!saved.matchedCount) throw new ConflictError("Verification changed. Try again.");
}

//change password

static async changePassword(data, id) {
  try {
    const user = await Users.findById(id, "+password")

    if (!user?.password) {
      throw new AuthorizationError("Password authentication unavailable")
    }

    const checkpass = await bcrypt.compare(
      data.currentpassword,
      user.password
    )

    if (!checkpass) {
      throw new AuthenticationError("Invalid email or password")
    }

    const prevPassword = await bcrypt.compare(
      data.newpassword,
      user.password
    )

    if (prevPassword) {
      throw new ConflictError(
        "Please choose a different password. You cannot reuse your current password."
      )
    }

    user.$where = { password: user.password };
    revokeSessions(user);
    user.password = data.newpassword

    await user.save()

    logger.info(`successfully changed password for ${user.name}`)

    return true

  } catch (error) {
    logger.error("Unable to change password")
    throw error
  }
}

static async requestEmailChange(claims, { email, currentpassword }) {
  const filter = activeAccount(claims);
  const user = await Users.findOne(filter, "+password +googleId +googleReauth +pendingEmail");
  if (!user) throw new AuthenticationError("Session expired");
  if (user.password) {
    if (!currentpassword || !await bcrypt.compare(currentpassword, user.password))
      throw new AuthorizationError("Current password required");
  } else {
    if (!user.googleId || user.googleReauth?.session !== claims.jti || !(user.googleReauth.expiresAt > new Date()))
      throw new AuthorizationError("Confirm your Google account first");
    filter["googleReauth.session"] = claims.jti;
    filter["googleReauth.expiresAt"] = { $gt: new Date() };
  }
  if (await Users.exists({ email })) throw new ConflictError("Email unavailable");
  const previous = user.pendingEmail;
  const attempts = previous?.expiresAt > new Date() ? previous.attempts : 0;
  if (attempts >= policy.attempts) throw new OTPError("Wait for the code to expire.");
  const scope = "email:" + user.id + ":" + email;
  const otp = Mail.generateOTP(scope, previous?.hash);
  await Mail.sendEmailChange(email, otp);
  const result = await Users.updateOne({
    ...filter, "pendingEmail.hash": previous?.hash ?? null,
    "pendingEmail.attempts": previous?.attempts ?? null,
  }, {
    $set: { pendingEmail: { email, hash: Mail.otpHash(scope, otp), session: claims.jti,
      attempts, expiresAt: new Date(Date.now() + 600000) } },
    $unset: { googleReauth: 1 },
  });
  if (!result.matchedCount) throw new ConflictError("Verification changed. Try again.");
}

static async verifyEmailChange(claims, { email, otp }) {
  const filter = {
    ...activeAccount(claims), "pendingEmail.email": email, "pendingEmail.session": claims.jti,
    "pendingEmail.expiresAt": { $gt: new Date() }, "pendingEmail.attempts": { $lt: policy.attempts },
  };
  const hash = Mail.otpHash("email:" + claims.id + ":" + email, otp);
  let previous;
  try {
    previous = await Users.findOneAndUpdate({ ...filter, "pendingEmail.hash": hash }, {
      $set: { email, nexusCancellationEpoch: randomUUID() }, $inc: { tokenVersion: 1 },
      $unset: { pendingEmail: 1, googleReauth: 1, resetToken: 1, resetTokenExpiry: 1 },
    }, { returnDocument: "before", runValidators: true });
  } catch (error) {
    if (error.code === 11000) throw new ConflictError("Email unavailable");
    throw error;
  }
  if (!previous) {
    await Users.updateOne({ ...filter, "pendingEmail.hash": { $ne: hash } },
      { $inc: { "pendingEmail.attempts": 1 } });
    throw new OTPError("Invalid or expired code");
  }
  try {
    await Mail.sendEmailChange(previous.email);
    return { notificationSent: true };
  } catch {
    logger.error("Previous email notification failed");
    return { notificationSent: false };
  }
}

static async updateProfile(data, id) {
  try {
    const user = await Users.findById(id)

    if (!user) {
      throw new NotFoundError("user not found")
    }

    if (data.email !== undefined) throw new ValidationError("Use email verification to change email");

    user.name = data.name

    await user.save()

    logger.info(`successfully updated profile for ${user.name}`)

    return true

  } catch (error) {
    logger.error("Unable to update profile")
    throw error
  }
}

}

module.exports = AuthService;