const config = require("../config/config");
const logger = require("./logger");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const { ServiceUnavailableError } = require("./errors");
const { concernReply, supportEmail } = require("./templates/concernReply");

class Mail {

  static getTransporter() {
    if (
      config.Nodemailer.EMAIL_host?.trim() &&
      config.Nodemailer.EMAIL_user?.trim() &&
      config.Nodemailer.EMAIL_password?.trim()
    ) {
      return nodemailer.createTransport({
        host: config.Nodemailer.EMAIL_host,
        port: config.Nodemailer.EMAIL_port || 587,
        secure:
          config.Nodemailer.EMAIL_secure === true ||
          config.Nodemailer.EMAIL_secure === "true",
        auth: {
          user: config.Nodemailer.EMAIL_user,
          pass: config.Nodemailer.EMAIL_password,
        },
      });
    }

    return null;
  }

  static async deliver(content) {
    try {
      const transporter = this.getTransporter();
      const receipt = await transporter?.sendMail(content);
      if (receipt?.accepted?.length) return;
    } catch {
      // Provider errors can include the envelope, credentials or full message.
      logger.error("SMTP transport failed");
      throw ServiceUnavailableError.fromProvider("SMTP");
    }
    logger.error("SMTP unconfigured or message not accepted");
    throw ServiceUnavailableError.fromProvider("SMTP");
  }

  static async sendConcernReply({ email, username, subject, message, concernType }) {
    const content = concernReply({ username, message, concernType });
    await this.deliver({
      from: config.Nodemailer.EMAIL_from || config.Nodemailer.EMAIL_user,
      to: email,
      replyTo: supportEmail,
      subject,
      ...content,
    });
  }

  static generateOTP(scope, previous) {
    let code;
    do {
      code = String(crypto.randomInt(100000, 1000000));
    } while (previous && (previous === code || this.otpHash(scope, code) === previous));
    return code;
  }

  static otpHash(scope, value) {
    return crypto.createHmac("sha256", config.otp.secret).update(JSON.stringify([scope, value])).digest("hex");
  }

  static async sendEmailChange(email, otp) {
    await this.deliver({
      from: config.Nodemailer.EMAIL_from || config.Nodemailer.EMAIL_user, to: email,
      subject: otp ? "Verify your new Nexora email" : "Your Nexora email changed",
      text: otp ? `Your email change code is ${otp}. It expires in 10 minutes. Do not share it.`
        : "Your Nexora account email was changed. Contact support immediately if you did not request this.",
    });
  }

  static generateResetToken() {
    return crypto.randomBytes(32).toString("hex");
  }

  static async sendOTP(email, otp, name = "User") {
    const emailContent = {
      from: config.Nodemailer.EMAIL_from || config.Nodemailer.EMAIL_user,

      to: email,

      subject: "Verify Your Email - Nexora",

      html: `
          <div style="
            font-family: Arial, sans-serif;
            max-width: 600px;
            margin: 0 auto;
          ">

            <h2 style="color: #333;">
              Welcome to Nexora, ${name}!
            </h2>

            <p>
              Thank you for registering.
              Please verify your email address
              using the OTP below:
            </p>

            <div style="
              background-color: #f4f4f4;
              padding: 20px;
              text-align: center;
              margin: 20px 0;
            ">

              <h1 style="
                color: #007bff;
                font-size: 32px;
                margin: 0;
              ">
                ${otp}
              </h1>

            </div>

            <p>
              This OTP is valid for 10 minutes.
            </p>

            <p>
              If you didn't create an account,
              please ignore this email.
            </p>

            <hr style="
              border: none;
              border-top: 1px solid #eee;
              margin: 20px 0;
            ">

            <p style="
              color: #666;
              font-size: 12px;
            ">
              © ${new Date().getFullYear()} Nexora.
              All rights reserved.
            </p>

          </div>
        `,

      text: `
Welcome to Nexora, ${name}!

Your OTP is: ${otp}

This OTP is valid for 10 minutes.

If you didn't create an account, please ignore this email.
        `,
    };
    await this.deliver(emailContent);
  }

  static async sendResetPasswordEmail(
    email,
    resetToken,
    name
  ) {

    const resetUrl = `${config.FRONTEND_URL}/auth/resetpass?token=${resetToken}`;

    const emailContent = {
      from: config.Nodemailer.EMAIL_from || config.Nodemailer.EMAIL_user,

      to: email,

      subject: "Reset Your Nexora Password",

      html: `
          <div style="
            font-family: Arial, sans-serif;
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
            color: #333;
          ">

            <h2 style="
              color: #222;
              margin-bottom: 10px;
            ">
              Reset Your Nexora Password
            </h2>

            <p>
              Hi ${name},
            </p>

            <p>
              We received a request to reset the
              password for your Nexora account.
            </p>

            <p>
              Click the button below to create
              a new password:
            </p>

            <div style="
              text-align: center;
              margin: 30px 0;
            ">

              <a
                href="${resetUrl}"
                style="
                  display: inline-block;
                  background-color: #007bff;
                  color: #ffffff;
                  text-decoration: none;
                  padding: 14px 28px;
                  border-radius: 6px;
                  font-size: 16px;
                  font-weight: bold;
                "
              >
                Reset My Password
              </a>

            </div>

            <p>
              This password reset link is valid
              for <strong>10 minutes</strong>.
            </p>

            <p>
              If you didn't request a password reset,
              you can safely ignore this email.
              Your password will remain unchanged.
            </p>

            <hr style="
              border: none;
              border-top: 1px solid #eee;
              margin: 30px 0;
            ">

            <p style="
              color: #666;
              font-size: 12px;
              line-height: 1.5;
            ">
              If the button doesn't work, copy and
              paste the following link into your browser:
            </p>

            <p style="
              color: #007bff;
              font-size: 12px;
              word-break: break-all;
            ">
              ${resetUrl}
            </p>

            <p style="
              color: #666;
              font-size: 12px;
              margin-top: 30px;
            ">
              © ${new Date().getFullYear()} Nexora.
              All rights reserved.
            </p>

          </div>
        `,

      text: `
Hi ${name},

We received a request to reset the password
for your Nexora account.

Reset your password using the link below:

${resetUrl}

This password reset link is valid for 10 minutes.

If you didn't request a password reset,
you can safely ignore this email.
Your password will remain unchanged.

© ${new Date().getFullYear()} Nexora.
All rights reserved.
        `,
    };
    await this.deliver(emailContent);
  }

  static async AdminPasswordResetEmail(
    email,
    resetToken,
    name
  ) {

    const resetUrl = `${config.ADMIN_URL}/resetpassword?token=${resetToken}`;

    const emailContent = {
      from: config.Nodemailer.EMAIL_from || config.Nodemailer.EMAIL_user,

      to: email,

      subject: "Reset Your Nexora Password",

      html: `
          <div style="
            font-family: Arial, sans-serif;
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
            color: #333;
          ">

            <h2 style="
              color: #222;
              margin-bottom: 10px;
            ">
              Reset Your Nexora Password
            </h2>

            <p>
              Hi ${name},
            </p>

            <p>
              We received a request to reset the
              password for your Nexora account.
            </p>

            <p>
              Click the button below to create
              a new password:
            </p>

            <div style="
              text-align: center;
              margin: 30px 0;
            ">

              <a
                href="${resetUrl}"
                style="
                  display: inline-block;
                  background-color: #007bff;
                  color: #ffffff;
                  text-decoration: none;
                  padding: 14px 28px;
                  border-radius: 6px;
                  font-size: 16px;
                  font-weight: bold;
                "
              >
                Reset My Password
              </a>

            </div>

            <p>
              This password reset link is valid
              for <strong>10 minutes</strong>.
            </p>

            <p>
              If you didn't request a password reset,
              you can safely ignore this email.
              Your password will remain unchanged.
            </p>

            <hr style="
              border: none;
              border-top: 1px solid #eee;
              margin: 30px 0;
            ">

            <p style="
              color: #666;
              font-size: 12px;
              line-height: 1.5;
            ">
              If the button doesn't work, copy and
              paste the following link into your browser:
            </p>

            <p style="
              color: #007bff;
              font-size: 12px;
              word-break: break-all;
            ">
              ${resetUrl}
            </p>

            <p style="
              color: #666;
              font-size: 12px;
              margin-top: 30px;
            ">
              © ${new Date().getFullYear()} Nexora.
              All rights reserved.
            </p>

          </div>
        `,

      text: `
Hi ${name},

We received a request to reset the password
for your Nexora account.

Reset your password using the link below:

${resetUrl}

This password reset link is valid for 10 minutes.

If you didn't request a password reset,
you can safely ignore this email.
Your password will remain unchanged.

© ${new Date().getFullYear()} Nexora.
All rights reserved.
        `,
    };
    await this.deliver(emailContent);
  }

  static async sendCodConfirmationOtpEmail(
    email,
    otp,
    name,
    orderId
  ) {

    const emailContent = {
      from: config.Nodemailer.EMAIL_from || config.Nodemailer.EMAIL_user,

      to: email,

      subject: "Confirm Your Nexora Cash on Delivery Order",

      html: `
          <div style="
            font-family: Arial, sans-serif;
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
            color: #333;
          ">

            <h2 style="
              color: #222;
              margin-bottom: 10px;
            ">
              Confirm Your Cash on Delivery Order
            </h2>

            <p>
              Hi ${name},
            </p>

            <p>
              Thanks for shopping with Nexora.
              To confirm your Cash on Delivery
              order${orderId ? ` <strong>#${orderId}</strong>` : ""},
              please use the OTP below:
            </p>

            <div style="
              text-align: center;
              margin: 30px 0;
            ">

              <span style="
                display: inline-block;
                background-color: #f4f6f8;
                color: #007bff;
                font-size: 32px;
                font-weight: bold;
                letter-spacing: 8px;
                padding: 16px 32px;
                border-radius: 6px;
                border: 1px dashed #007bff;
              ">
                ${otp}
              </span>

            </div>

            <p>
              This OTP is valid for
              <strong>5 minutes</strong>.
            </p>

            <p>
              <strong>Do not share this OTP</strong>
              with anyone. Nexora will never ask
              for your OTP over a call or message.
            </p>

            <p>
              If you didn't place this order,
              you can safely ignore this email.
              No order will be confirmed without
              this OTP.
            </p>

            <hr style="
              border: none;
              border-top: 1px solid #eee;
              margin: 30px 0;
            ">

            <p style="
              color: #666;
              font-size: 12px;
              margin-top: 30px;
            ">
              © ${new Date().getFullYear()} Nexora.
              All rights reserved.
            </p>

          </div>
        `,

      text: `
Hi ${name},

Thanks for shopping with Nexora.

To confirm your Cash on Delivery order${orderId ? ` #${orderId}` : ""},
use the OTP below:

${otp}

This OTP is valid for 5 minutes.

Do not share this OTP with anyone. Nexora will never
ask for your OTP over a call or message.

If you didn't place this order, you can safely
ignore this email. No order will be confirmed
without this OTP.

© ${new Date().getFullYear()} Nexora.
All rights reserved.
        `,
    };
    await this.deliver(emailContent);
  }
}

module.exports = Mail;
