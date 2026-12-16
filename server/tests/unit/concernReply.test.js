const nodemailer = require("nodemailer");
const config = require("../../config/config");
const Mail = require("../../utils/mail");
const { replyConcern } = require("../../utils/concernValidation");

const reply = {
  email: "customer@example.com",
  subject: "Nexora Support – Delivery Issue",
  message: "Thank you for contacting us.",
};

test("normalizes a valid recipient and trims reply inputs", () => {
  const validated = replyConcern.validate({ email: " CUSTOMER@example.com ", subject: " Help ", message: "  Please contact us.\nThanks!  " });
  expect(validated.error).toBeUndefined();
  expect(validated.value).toEqual({ email: "customer@example.com", subject: "Help", message: "Please contact us.\nThanks!" });
});

test.each([
  { email: "invalid" }, { email: "\ncustomer@example.com" }, { email: "customer@example.com\r\nBcc: another@example.com" },
  { subject: "" }, { subject: "  " }, { subject: "x".repeat(151) }, { subject: "\rHelp" },
  { subject: "Help\r\nBcc: another@example.com" }, { subject: "Help\u2028Bcc" },
  { message: undefined }, { message: "" }, { message: "   \n" }, { message: "short" }, { message: "x".repeat(3001) },
])("rejects invalid reply fields %j", patch => {
  expect(replyConcern.validate({ ...reply, ...patch }).error).toBeDefined();
});

describe("concern reply mail", () => {
  const original = { ...config.Nodemailer };
  beforeEach(() => {
    Object.assign(config.Nodemailer, {
      EMAIL_host: "smtp.fixture.test", EMAIL_user: "fixture@example.com", EMAIL_password: "fixture-only",
      EMAIL_from: "Nexora Support <support@example.com>",
    });
  });
  afterEach(() => Object.assign(config.Nodemailer, original));

  test("uses the configured sender and sends plain text plus escaped HTML with line breaks", async () => {
    const sendMail = jest.fn().mockResolvedValue({ accepted: [reply.email] });
    const create = jest.spyOn(nodemailer, "createTransport").mockReturnValue({ sendMail });
    await Mail.sendConcernReply({
      ...reply, username: "<img src=x>", concernType: "Delivery & Returns",
      message: "Line one <script>alert(1)</script>\r\nLine two",
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: "Nexora Support <support@example.com>", to: reply.email, replyTo: "nexorastorekerala@gmail.com",
      subject: reply.subject,
      text: expect.stringContaining("Line one <script>alert(1)</script>\r\nLine two"),
      html: expect.stringContaining("&lt;script&gt;alert(1)&lt;/script&gt;<br>Line two"),
    }));
    const { html } = sendMail.mock.calls[0][0];
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("Delivery &amp; Returns");
  });

  test("reports SMTP rejection or absence of provider acceptance as unavailable", async () => {
    const sendMail = jest.fn().mockRejectedValueOnce(new Error("private SMTP response"))
      .mockResolvedValueOnce({ accepted: [] });
    jest.spyOn(nodemailer, "createTransport").mockReturnValue({ sendMail });
    for (let index = 0; index < 2; index++) {
      await expect(Mail.sendConcernReply({ ...reply, username: "Shopper", concernType: "Delivery Issue" }))
        .rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", provider: "SMTP" });
    }
  });

  test("fails closed if SMTP is not configured", async () => {
    config.Nodemailer.EMAIL_host = undefined;
    const transport = jest.spyOn(nodemailer, "createTransport");
    await expect(Mail.sendConcernReply({ ...reply, username: "Shopper", concernType: "Delivery Issue" }))
      .rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(transport).not.toHaveBeenCalled();
  });
});
