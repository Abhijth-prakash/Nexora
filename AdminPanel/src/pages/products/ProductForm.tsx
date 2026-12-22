import NexoraLogo from "../../components/NexoraLogo"
import { DetailSkeleton } from "../../loading/skeleton"
import { useEffect, useState } from "react";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import {
  getallCategories,
  getCategory,
} from "../../redux/features/categorySlice";
import { useForm, type Resolver } from "react-hook-form";
import {
  productSchema,
  updateproductSchema,
  type ProductFormData,
} from "../../utils/validation";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  addProduct,
  getProductbyid,
  getProducts,
  updateProduct,
} from "../../redux/features/ProductSlice";
import { toast } from "react-toastify";

export type props = {
  onClose: () => void;
  editId: string;
};

const SIZES = ["S", "M", "L", "XL", "XXL"];

// Convert an existing image URL into a File object.
const imageUrlToFile = async (
  url: string,
  index: number
): Promise<File> => {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch existing image: ${url}`);
  }

  const blob = await response.blob();
  const extension = blob.type.split("/")[1]?.split(";")[0] || "jpeg";

  return new File([blob], `product-image-${index + 1}.${extension}`, {
    type: blob.type || "image/jpeg",
  });
};

const relationId = (value?: string | { _id: string } | null) =>
  typeof value === "string" ? value : value?._id ?? "";

const ProductForm = ({ onClose, editId }: props) => {
  const dispatch = useAppDispatch();

  const { categories, subCategories, category: selectedParent } = useAppSelector(
    (state) => state.categoryData
  );

  const { product, lastQuery: query, loading: productLoading, error: productError } = useAppSelector((state) => state.productData);

  const [category, setCategory] = useState("");
  const [subcategory, setSubCategory] = useState("");
  const [previmage, setPrevimage] = useState<string[]>([]);

  const [images, setImages] = useState<(File | string)[]>([]);
  const [formError, setFormError] = useState("");
  const original = editId && product?._id === editId ? product : null;
  const parent = categories.find(item => item._id === category);
  const children = selectedParent?._id === category ? subCategories : [];
  const child = children.find(item => item._id === subcategory);
  const clothing = parent?.name.toLowerCase() === "clothing" ||
    (category === relationId(original?.category) && !!original?.size?.length);

  // Image preview logic. Append new files to existing files.
  const fileHandle = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);

    e.target.value = "";

    if (files.length === 0) return;

    const previews = await Promise.all(
      files.map(
        (file) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);

            reader.readAsDataURL(file);
          })
      )
    );

    // Append newly selected File objects.
    setImages((prev) => [...prev, ...files]);

    // Append their previews.
    setPrevimage((prev) => [...prev, ...previews]);
  };

  // Remove one image from both the file list and preview list.
  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
    setPrevimage((prev) => prev.filter((_, i) => i !== index));
    setFormError("");
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormData>({
    resolver: zodResolver(
      editId ? updateproductSchema : productSchema
    ) as Resolver<ProductFormData>,
  });

  // Fetch subcategories for the selected category.
  useEffect(() => {
    if (category) {
      dispatch(getCategory(category));
    }
  }, [category, dispatch]);

  // Fetch product when editing.
  useEffect(() => {
    if (editId) {
      dispatch(getProductbyid(editId));
    }
  }, [editId, dispatch]);

  // Fill the form values when the product arrives.
  useEffect(() => {
    if (editId && product && product._id === editId) {
      setCategory(relationId(product.category));
      setSubCategory(relationId(product.subCategory));
      const urls = (product.images ?? []).map((img: string | { url: string }) => typeof img === "string" ? img : img.url);
      setPrevimage(urls);
      setImages(urls);

      reset({
        name: product.name,
        sku: product.sku ?? "",
        description: product.description,
        brand: product.brand,
        color: product.color ?? "",
        price: product.price,
        stock: product.stock,
        size: product.size ?? [],
      });
    }
  }, [editId, product, reset]);

  const dataHandle = async (data: ProductFormData) => {
    try {
      const assign = !original || category !== relationId(original.category) ||
        subcategory !== relationId(original.subCategory);
      if (assign && (!parent?.isVisible || !child?.isVisible || !selectedParent?.isVisible)) {
        setFormError("Select a visible category and a matching subcategory");
        return;
      }

      // Unchanged images stay on the server, even when their URLs cannot be fetched.
      const upload = !original || images.length !== (original.images?.length ?? 0) ||
        images.some(image => typeof image !== "string");
      if (upload && (!images.length || images.length > 5)) {
        setFormError("Select between one and five images");
        return;
      }
      setFormError("");
      const formData = new FormData();
      formData.append("name", data.name);
      if (editId || data.sku) formData.append("sku", data.sku ?? "");
      formData.append("description", data.description);
      formData.append("brand", data.brand);
      formData.append("color", data.color ?? "");
      formData.append("stock", String(data.stock));
      formData.append("price", String(data.price));
      formData.append("size", JSON.stringify(clothing ? data.size ?? [] : []));
      if (assign) {
        formData.append("category", category);
        formData.append("subCategory", subcategory);
      }
      if (upload) {
        const files = await Promise.all(images.map((image, index) =>
          typeof image === "string" ? imageUrlToFile(image, index) : image));
        files.forEach(file => formData.append("images", file));
      }
      if (editId) {
        await dispatch(updateProduct({ id: editId, data: formData })).unwrap();
        toast.success("Product updated successfully!");
      } else {
        await dispatch(addProduct(formData)).unwrap();
        toast.success("Product added successfully!");
      }

      if (query) dispatch(getProducts(query));
      dispatch(getallCategories());

      onClose();
    } catch (error: unknown) {
      toast.error(
        typeof error === "string"
          ? error
          : "Failed to save product. Please try again."
      );
    }
  };

  const inputClass =
    "w-full rounded-md border border-[#E4E0DD] bg-white px-3 py-2.5 text-sm text-[#111111] outline-none transition placeholder:text-[#B5AAA4] focus:border-[#F87552] focus:ring-2 focus:ring-[#F87552]/15";

  const labelClass = "mb-1.5 block text-xs font-semibold text-[#111111]";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/50 p-3 backdrop-blur-[2px] sm:p-5">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#E4E0DD] bg-white shadow-2xl">
        {/* Security banner */}
        <div className="shrink-0 bg-[#101010] px-3 py-2 text-center text-[9px] font-medium uppercase tracking-[0.12em] text-white/80 sm:tracking-[0.16em]">
          Nexora Admin Portal | Secure Store Management
        </div>

        {/* Fixed header */}
        <header className="flex shrink-0 items-center justify-between border-b border-[#E4E0DD] bg-white px-5 py-4 sm:px-8">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight text-[#111111]">
                <NexoraLogo />
              </h2>

              <span className="text-[10px] font-medium uppercase tracking-wider text-[#8A756B]">
                Admin
              </span>
            </div>

            <p className="mt-1 text-sm text-[#8A756B]">
              {editId
                ? "Update product details"
                : "Add a new product to your store"}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4E0DD] text-2xl leading-none text-[#8A756B] transition hover:border-[#F87552] hover:bg-[#FFF1ED] hover:text-[#F87552]"
          >
            ×
          </button>
        </header>

        {/* Scrollable form area */}
        {editId && product?._id !== editId ? (
          <div className="p-5 sm:p-8">
            {productLoading || !productError ? <DetailSkeleton label="Loading product form" layout="form" />
              : <p role="alert" className="text-red-700">{productError}</p>}
          </div>
        ) : <form noValidate
          onSubmit={handleSubmit(dataHandle)}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6 sm:px-8"
        >
          <div className="space-y-6">
            <section>
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-[#111111]">
                  Product classification
                </h3>

                <p className="mt-1 text-xs text-[#8A756B]">
                  Choose where this product belongs.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="category" className={labelClass}>Category</label>

                  <select
                    id="category"
                    name="category"
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setSubCategory("");
                      setFormError("");
                    }}
                    className={inputClass}
                  >
                    <option value="">Select category</option>
                    {category && !parent?.isVisible && (
                      <option value={category} disabled>
                        {parent?.name ?? original?.category?.name ?? "Current category"}{parent ? " (hidden)" : ""}
                      </option>
                    )}

                    {categories.filter(item => item.isVisible).map((item) => (
                      <option key={item._id} value={item._id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="subcategory" className={labelClass}>Subcategory</label>

                  <select
                    id="subcategory"
                    name="subcategory"
                    value={subcategory}
                    onChange={(e) => {
                      setSubCategory(e.target.value);
                      setFormError("");
                    }}
                    disabled={!parent?.isVisible || !selectedParent?.isVisible || selectedParent._id !== category}
                    className={`${inputClass} disabled:cursor-not-allowed disabled:bg-[#F7F6F4] disabled:text-[#B5AAA4]`}
                  >
                    <option value="">Select subcategory</option>
                    {subcategory && !child?.isVisible && (
                      <option value={subcategory} disabled>
                        {child?.name ?? original?.subCategory?.name ?? "Current subcategory"}{child ? " (hidden)" : ""}
                      </option>
                    )}

                    {children.filter(item => item.isVisible).map((item) => (
                      <option key={item._id} value={item._id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            <div className="h-px bg-[#E4E0DD]" />

            {/* Basic information */}
            <section>
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-[#111111]">
                  Basic information
                </h3>

                <p className="mt-1 text-xs text-[#8A756B]">
                  Add the product details displayed to customers.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className={labelClass}>Product name</label>

                  <input
                    type="text"
                    {...register("name", {
                      required: "Name is required",
                    })}
                    placeholder="e.g. Classic Cotton T-Shirt"
                    className={inputClass}
                  />

                  {errors.name && (
                    <p className="mt-1.5 text-xs text-red-600">
                      {errors.name.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="product-sku" className={labelClass}>SKU (optional)</label>
                  <input id="product-sku" maxLength={64} {...register("sku")} className={inputClass} />
                  {errors.sku && <p className="mt-1.5 text-xs text-red-600">{errors.sku.message}</p>}
                </div>

                <div>
                  <label className={labelClass}>Description</label>

                  <textarea
                    {...register("description", {
                      required: "Description is required",
                    })}
                    placeholder="Describe the product and its key features..."
                    rows={3}
                    className={`${inputClass} resize-y`}
                  />

                  {errors.description && (
                    <p className="mt-1.5 text-xs text-red-600">
                      {errors.description.message}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Color</label>

                    <input
                      type="text"
                      {...register("color")}
                      placeholder="e.g. Black"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Brand</label>

                    <input
                      type="text"
                      {...register("brand", {
                        required: "Brand is required",
                      })}
                      placeholder="Enter brand name"
                      className={inputClass}
                    />

                    {errors.brand && (
                      <p className="mt-1.5 text-xs text-red-600">
                        {errors.brand.message}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <div className="h-px bg-[#E4E0DD]" />

            {/* Pricing and inventory */}
            <section>
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-[#111111]">
                  Pricing & inventory
                </h3>

                <p className="mt-1 text-xs text-[#8A756B]">
                  Set the product price and stock.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className={labelClass}>Price (₹)</label>

                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    {...register("price", {
                      required: "Price is required",
                      valueAsNumber: true,
                      min: {
                        value: 0,
                        message: "Price cannot be negative",
                      },
                    })}
                    placeholder="0.00"
                    className={inputClass}
                  />

                  {errors.price && (
                    <p className="mt-1.5 text-xs text-red-600">
                      {errors.price.message}
                    </p>
                  )}
                </div>

                <div>
                  <label className={labelClass}>Stock quantity</label>

                  <input
                    type="number"
                    {...register("stock", {
                      required: "Stock is required",
                      valueAsNumber: true,
                      min: {
                        value: 0,
                        message: "Stock cannot be negative",
                      },
                    })}
                    placeholder="0"
                    className={inputClass}
                  />

                  {errors.stock && (
                    <p className="mt-1.5 text-xs text-red-600">
                      {errors.stock.message}
                    </p>
                  )}
                </div>

              </div>

              {clothing && (
                <div className="mt-4">
                  <label className={labelClass}>Available sizes</label>

                  <div className="flex flex-wrap gap-4">
                    {SIZES.map((s) => (
                      <label
                        key={s}
                        className="flex cursor-pointer items-center gap-2 text-sm text-[#111111]"
                      >
                        <input
                          type="checkbox"
                          value={s}
                          {...register("size")}
                          className="h-4 w-4 accent-[#F87552]"
                        />

                        {s}
                      </label>
                    ))}
                  </div>

                  {errors.size && (
                    <p className="mt-1.5 text-xs text-red-600">
                      {errors.size.message}
                    </p>
                  )}
                </div>
              )}
            </section>

            <div className="h-px bg-[#E4E0DD]" />

            {/* Product images */}
            <section>
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-[#111111]">
                  Product images
                </h3>

                <p className="mt-1 text-xs text-[#8A756B]">
                  {editId
                    ? "Current product images."
                    : "Upload up to 5 images to showcase your product."}
                </p>
              </div>

              {/* Upload box */}
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-[#D8CEC8] bg-[#F7F6F4] px-4 py-6 text-center transition hover:border-[#F87552] hover:bg-[#FFF7F4]">
                <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#FCE5DF] text-[#F87552]">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.7}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 16V4m0 0L8 8m4-4 4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"
                    />
                  </svg>
                </span>

                <span className="text-sm font-semibold text-[#111111]">
                  Click to upload images
                </span>

                <span className="mt-1 text-xs text-[#8A756B]">
                  Image files only · Maximum 5 images
                </span>

                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={fileHandle}
                  className="sr-only"
                />
              </label>

              {/* Image previews */}
              {previmage.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-3">
                  {previmage.map((image, index) => (
                    <div key={index} className="relative h-20 w-20">
                      <img
                        src={image}
                        alt={`Preview ${index + 1}`}
                        className="h-20 w-20 rounded-md border border-[#E4E0DD] object-cover"
                      />

                      <button
                        type="button"
                        onClick={() => removeImage(index)}
                        aria-label={`Remove image ${index + 1}`}
                        className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#111111] text-xs leading-none text-white shadow transition hover:bg-[#F87552]"
                      >
                        &times;
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Form error */}
            {formError && (
              <p className="rounded-md border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">
                {formError}
              </p>
            )}
          </div>

          {/* Footer */}
          <footer className="mt-7 flex shrink-0 flex-col-reverse gap-3 border-t border-[#E4E0DD] bg-white pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[10px] text-[#8A756B]">
              Nexora Admin · Secure product management
            </p>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-[#E4E0DD] px-5 py-2.5 text-sm font-medium text-[#5F514A] transition hover:bg-[#F7F6F4]"
              >
                Cancel
              </button>

              <input
                type="submit"
                value={editId ? "Update Product" : "Create Product"}
                disabled={isSubmitting}
                className="cursor-pointer rounded-md bg-[#F87552] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#E96543] focus:outline-none focus:ring-2 focus:ring-[#F87552]/30 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-[#F87552]"
              />
            </div>
          </footer>
        </form>}
      </div>
    </div>
  );
};

export default ProductForm;