const { Types } = require("mongoose");
const Wallet = require("../../models/Wallet");
const WalletService = require("../../services/Walletservice");
require("../../models/User");
const { mongoFixture } = require("../setup/mongo");

mongoFixture();

test("wallet summary separates refunds and order debits across transaction pages", async () => {
  const user = new Types.ObjectId();
  await Wallet.create({ user, balance: 449, transactions: [
    { type: "credit", reason: "refund", amount: 549, order: new Types.ObjectId() },
    { type: "debit", reason: "order_payment", amount: 100, order: new Types.ObjectId() },
  ] });
  const result = await WalletService.getWallet(user, { page: 1, limit: 1 });
  expect(result).toMatchObject({ balance: 449, totalRefunded: 549, totalOrderPayments: 100,
    pagination: { total: 2, hasMore: true },
  });
  expect(result.transactions).toHaveLength(1);
  expect((await Wallet.findOne({ user }).lean()).transactions).toHaveLength(2);
});
