const User = require("../../models/User");

module.exports = id => User.create({
  _id: id, name: "Fixture Customer", email: id + "@example.com", verified: true,
});
