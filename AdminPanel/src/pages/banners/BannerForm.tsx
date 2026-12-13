import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { AdminBanner } from "../../utils/apiTypes";
import {
  bannerImageAccept,
  BannerFormSchema,
} from "../../utils/validation";

interface BannerFormProps {
  banner: AdminBanner | null;
  busy: boolean;
  onCancel: () => void;
  onSave: (form: FormData) => Promise<void>;
}

const BannerForm = ({
  banner,
  busy,
  onCancel,
  onSave,
}: BannerFormProps) => {
  const {
    register,
    setValue,
    setError,
    clearErrors,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(BannerFormSchema),
    defaultValues: {
      title: banner?.title ?? "",
      image: undefined,
    },
  });

  const [preview, setPreview] = useState<string>();
  const [brokenSrc, setBrokenSrc] = useState<string>();
  const [fileName, setFileName] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Clean up preview URL
  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  const src = preview ?? banner?.image?.url;

  // Remove selected image
  const removeImage = () => {
    setValue("image", undefined, {
      shouldValidate: true,
      shouldDirty: true,
    });

    setPreview(undefined);
    setFileName("");
    setBrokenSrc(undefined);
    clearErrors("root");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Submit banner
  const submit = handleSubmit(async ({ title, image }) => {
    if (!banner && !image) {
      setError("image", {
        message: "Choose a banner image",
      });
      return;
    }

    const form = new FormData();

    if (title !== banner?.title) {
      form.set("title", title);
    }

    if (image) {
      form.set("image", image);
    }

    if (![...form.keys()].length) {
      setError("root", {
        message:
          "Change the title or choose a replacement image",
      });
      return;
    }

    await onSave(form);
  });

  return (
    <div className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-2xl bg-white">

      {/* Single Modal Header */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-7">
        <div>
          <h2
            id="banner-dialog-title"
            className="text-xl font-bold text-slate-900"
          >
            {banner ? "Update Banner" : "Add Banner"}
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            {banner
              ? "Update the banner details below."
              : "Create a promotional banner for your customers."}
          </p>
        </div>

        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          aria-label="Close modal"
          className="shrink-0 cursor-pointer rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <svg
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M6 6l12 12M18 6 6 18"
            />
          </svg>
        </button>
      </div>

      {/* Scrollable Form Content */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-7">
        <form
          id="banner-form"
          onSubmit={submit}
          className="space-y-5"
          noValidate
        >
          <fieldset
            disabled={busy}
            className="space-y-5 disabled:opacity-70"
          >
            {/* Banner Title */}
            <div>
              <label
                htmlFor="banner-title"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Banner Title
              </label>

              <input
                id="banner-title"
                type="text"
                placeholder="e.g. Exclusive Summer Sale"
                maxLength={100}
                required
                aria-invalid={!!errors.title}
                {...register("title")}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
              />

              {errors.title && (
                <p
                  role="alert"
                  className="mt-1 text-sm text-red-500"
                >
                  {errors.title.message}
                </p>
              )}
            </div>

            {/* Image Upload */}
            <div>
              <label
                htmlFor="banner-image"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                {banner ? "Replace Banner Image" : "Banner Image"}
              </label>

              <label
                htmlFor="banner-image"
                className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-6 text-center transition focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-100 ${
                  errors.image
                    ? "border-red-300 bg-red-50/40"
                    : "border-slate-200 bg-slate-50/60 hover:border-orange-400 hover:bg-orange-50/50"
                }`}
              >
                {/* Upload Icon */}
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-orange-100 text-orange-600 transition group-hover:bg-orange-200">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <path d="m17 8-5-5-5 5" />
                    <path d="M12 3v12" />
                  </svg>
                </div>

                <p className="text-sm font-semibold text-slate-700">
                  <span className="text-orange-600">
                    Click to upload
                  </span>{" "}
                  banner image
                </p>

                <p className="mt-1.5 text-xs text-slate-500">
                  JPEG, PNG, GIF, WebP or AVIF
                </p>

                <p className="mt-2 text-xs font-semibold text-orange-600">
                  Recommended size: 1920 × 640 px (3:1)
                </p>

                <p className="mt-1 text-xs text-slate-400">
                  Maximum file size: 5 MB
                </p>

                <input
                  ref={fileInputRef}
                  id="banner-image"
                  type="file"
                  accept={bannerImageAccept}
                  aria-invalid={!!errors.image}
                  className="sr-only"
                  onChange={(event) => {
                    const image = event.target.files?.[0];

                    setValue("image", image, {
                      shouldValidate: true,
                      shouldDirty: true,
                    });

                    const valid =
                      BannerFormSchema.shape.image.safeParse(
                        image
                      );

                    setFileName(image?.name ?? "");
                    setBrokenSrc(undefined);
                    clearErrors("root");

                    setPreview(
                      valid.success && valid.data
                        ? URL.createObjectURL(valid.data)
                        : undefined
                    );
                  }}
                />
              </label>

              {errors.image && (
                <p
                  role="alert"
                  className="mt-1 text-sm text-red-500"
                >
                  {errors.image.message}
                </p>
              )}

              {banner && (
                <p className="mt-1.5 text-xs text-slate-500">
                  Leave empty to keep the existing banner image.
                </p>
              )}
            </div>

            {/* Selected File */}
            {fileName && (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-orange-100 text-orange-600">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect
                      x="3"
                      y="3"
                      width="18"
                      height="18"
                      rx="2"
                    />

                    <circle cx="8.5" cy="8.5" r="1.5" />

                    <path d="m21 15-5-5L5 21" />
                  </svg>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-700">
                    {fileName}
                  </p>

                  <p
                    className={`mt-0.5 text-xs ${
                      errors.image
                        ? "text-red-500"
                        : "text-orange-600"
                    }`}
                  >
                    {errors.image
                      ? "Invalid image"
                      : "Image selected"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={removeImage}
                  aria-label="Remove selected image"
                  className="shrink-0 cursor-pointer rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-500"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
            )}

            {/* Banner Preview */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700">
                  Banner Preview
                </p>

                {src && (
                  <span className="rounded-lg bg-orange-50 px-2.5 py-1 text-[11px] font-semibold text-orange-600">
                    {preview ? "New image" : "Current image"}
                  </span>
                )}
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {src && brokenSrc !== src ? (
                  <img
                    src={src}
                    alt="Banner preview"
                    onError={() => setBrokenSrc(src)}
                    className="aspect-[3/1] w-full object-contain"
                  />
                ) : (
                  <div className="flex aspect-[3/1] flex-col items-center justify-center gap-2 px-4 text-center">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-8 w-8 text-slate-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect
                        x="3"
                        y="3"
                        width="18"
                        height="18"
                        rx="2"
                      />

                      <circle cx="8.5" cy="8.5" r="1.5" />

                      <path d="m21 15-5-5L5 21" />
                    </svg>

                    <p className="text-sm font-medium text-slate-500">
                      {src
                        ? "Image preview unavailable"
                        : "No image selected"}
                    </p>

                    {!src && (
                      <p className="text-xs text-slate-400">
                        Your banner preview will appear here.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Banner Guidelines */}
            <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5">
              <svg
                viewBox="0 0 24 24"
                className="mt-0.5 h-4 w-4 shrink-0 text-orange-500"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5" />
                <path d="M12 8h.01" />
              </svg>

              <div>
                <p className="text-xs font-semibold text-slate-700">
                  Banner guidelines
                </p>

                <p className="mt-1 text-xs leading-5 text-slate-500">
                  For the best homepage carousel appearance, use a
                  1920 × 640 px image with a 3:1 aspect ratio. WebP is
                  preferred, ideally under 500 KB for faster loading.
                  Keep important text and promotional content away from
                  the edges and carousel controls.
                </p>
              </div>
            </div>
          </fieldset>

          {/* Form Error */}
          {errors.root && (
            <div
              role="alert"
              className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600"
            >
              {errors.root.message}
            </div>
          )}
        </form>
      </div>

      {/* Fixed Footer */}
      <div className="flex shrink-0 justify-end gap-3 border-t border-slate-100 bg-white px-5 py-4 sm:px-7">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="cursor-pointer rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="submit"
          form="banner-form"
          disabled={busy}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy && (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          )}

          {busy
            ? banner
              ? "Updating Banner..."
              : "Adding Banner..."
            : banner
              ? "Update Banner"
              : "Create Banner"}
        </button>
      </div>
    </div>
  );
};

export default BannerForm;
