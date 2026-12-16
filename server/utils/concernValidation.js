const Joi = require("joi");
const { concernTypes, concernStatuses } = require("../models/CustomerConcern");
const { Idvalidation } = require("./validation");

module.exports = {
  submitConcern: Joi.object({
    username: Joi.string().trim().min(1).max(100).required(),
    email: Joi.string().trim().lowercase().email().max(254).required(),
    concernType: Joi.string().valid(...concernTypes).required(),
    message: Joi.string().trim().min(10).max(1000).required(),
  }).required(),
  listConcerns: Joi.object({
    page: Joi.number().integer().min(1).max(10000).default(1),
    limit: Joi.number().integer().min(1).max(50).default(10),
    search: Joi.string().trim().max(120).allow("").default(""),
    concernType: Joi.string().valid(...concernTypes),
    status: Joi.string().valid(...concernStatuses),
    read: Joi.string().valid("read", "unread"),
    sort: Joi.string().valid("newest", "oldest").default("newest"),
  }),
  concernId: Joi.object({ id: Idvalidation }).required(),
  updateStatus: Joi.object({ status: Joi.string().valid(...concernStatuses).required() }).required(),
};
