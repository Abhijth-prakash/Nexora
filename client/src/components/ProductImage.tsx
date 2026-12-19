import { ImageOff } from "lucide-react";
import { useState } from "react";

export default function ProductImage({ src, alt, className = "" }: {
  src?: string | null;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src?.trim() || src === failed) {
    return <span role="img" aria-label={alt ? `Image unavailable for ${alt}` : "Image unavailable"}
      className={`inline-flex items-center justify-center bg-slate-100 text-slate-500 ${className}`}>
      <ImageOff aria-hidden="true" size={20} />
    </span>;
  }
  return <img src={src} alt={alt} className={className} onError={() => setFailed(src)} />;
}
