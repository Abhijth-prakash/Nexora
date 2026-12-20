const mongoose = require("mongoose");

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },

    slug: {
      type: String,
      lowercase: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
      trim: true,
    },
    image: {
      url: { type: String, default: "" },
      public_id: { type: String, default: "" },
    },
    isVisible: {
      type: Boolean,
      default: true,
    },
   productCount: {
  type: Number,
  default: 0,
}
  },
  {
    timestamps: true,
  }
);


categorySchema.pre("save", function () {
    this.$locals.createDefaultSubcategory = this.isNew;
    if (this.isModified("name")) {
        this.slug = this.name
            .toLowerCase()
            .trim()
            .replace(/\s+/g, "-");
    }
});


categorySchema.post("save", async function (doc) {
  if (!doc.$locals.createDefaultSubcategory) return;
  doc.$locals.createDefaultSubcategory = false;
  const exists = await mongoose.model("Subcategory").exists({ category: doc._id });
  if (!exists) {
    await mongoose.model("Subcategory").create({ name: "General", category: doc._id });
  }
});






const subcategorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },

    isVisible: {
      type: Boolean,
      default: true,
    },
     slug: {
      type: String,
      lowercase: true,
      trim: true,
    },
     productCount: {
  type: Number,
  default: 0,
},
  },
  {
    timestamps: true,
  }
);

subcategorySchema.pre("save", function () {
  if (this.isModified("name")) {
    this.slug = this.name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, "-");
  }

});

subcategorySchema.index(
  { category: 1, name: 1 },
  { unique: true, name: "unique_parent_child_name_ci", collation: { locale: "en", strength: 2 } }
);

module.exports = {
  Category: mongoose.model("Category", categorySchema),
  Subcategory: mongoose.model("Subcategory", subcategorySchema),
};