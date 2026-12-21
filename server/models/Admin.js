const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const AdminSchema = new mongoose.Schema(
  {
    tokenVersion: { type: Number, default: 0, select: false },
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters long"],
      maxlength: [50, "Name cannot exceed 50 characters"],
    },
    email: {
      type: String,
      required: [true, "Name is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
        "Please provide a valid email",
      ],
    },
    password: {
      select: false,
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters long"],
    },
    loginAttempts: {
      select: false,
      type: Number,
      default: 0,
    },
    lockUntil: {
      select: false,
      type: Date,
      default: null,
    },
    resetToken: {
      select: false,
      type: String,
      default: null,
    },
    resetTokenExpiry: {
      select: false,
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { transform: doc => doc.getPublicProfile() },
  },
);

AdminSchema.index({ lastLogin: -1 });

AdminSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  try {
    const hashedPassword = await bcrypt.hash(this.password, 12);
    this.password = hashedPassword;
  } catch (error) {
    throw error;
  }
});

AdminSchema.methods.getPublicProfile = function () {
  const { _id, name, email, createdAt, updatedAt } = this;
  return { _id, name, email, createdAt, updatedAt };
};

AdminSchema.methods.comparePassword = async function (password) {
  return await bcrypt.compare(password, this.password);
};

AdminSchema.statics.findByEmail = function (email) {
  return this.findOne({ email: email.toLowerCase() });
};

module.exports = mongoose.model("Admin", AdminSchema);