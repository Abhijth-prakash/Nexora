const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const UserSchema = new mongoose.Schema(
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
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        "Please provide a valid email",
      ],
    },

    password: {
      select: false,
      type: String,
      minlength: [8, "Password must be at least 8 characters long"],
    },

    otpAttempts: { type: Number, default: 0, select: false },
    pendingEmail: { type: new mongoose.Schema({
      email: String, hash: String, expiresAt: Date, attempts: Number, session: String,
    }, { _id: false }), select: false },
    googleReauth: { type: new mongoose.Schema({ session: String, expiresAt: Date }, { _id: false }), select: false },
    otp: {
      select: false,
      type: String,
      default: null,
    },

    otpExpiry: {
      select: false,
      type: Date,
      default: null,
    },

    verified: {
      type: Boolean,
      default: false,
    },
    googleId: {
      select: false,
      type: String,
      unique: true,
      sparse: true,
    },
    resetToken: {
      select: false,
      type:String,
      default:null
    },
    resetTokenExpiry: {
      select: false,
      type: Date,
      default: null,
    },
    nexusCancellationEpoch: { type: String, select: false },
    banned:{
      type:Boolean,
      default:false
    }
  },
  
  {
    timestamps: true,
    toJSON: { transform: doc => doc.getProfile() },
  }
);


// INDEXES

UserSchema.index({ createdAt: -1 });


// PASSWORD HASHING

UserSchema.pre("save", async function () {
  if (!this.isModified("password") || !this.password) return;

  try {
    const hashedPassword = await bcrypt.hash(this.password, 12);

    this.password = hashedPassword;
  } catch (error) {
    throw error;
  }
});


// COMPARE PASSWORD

UserSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) return false;

  return await bcrypt.compare(candidatePassword, this.password);
};


// PUBLIC PROFILE

UserSchema.methods.getProfile = function () {
  const { _id, name, email, verified, banned, createdAt, updatedAt } = this;
  return { _id, name, email, verified, banned, createdAt, updatedAt,
    ...(this.isSelected("password") && { hasPassword: Boolean(this.password) }),
    ...(this.isSelected("googleId") && { googleLinked: Boolean(this.googleId) }),
  };
};


// FIND USER BY EMAIL

UserSchema.statics.findByEmail = function (email, projection) {
  return this.findOne({
    email: email.toLowerCase(),
  }, projection);
};


module.exports = mongoose.model("User", UserSchema);