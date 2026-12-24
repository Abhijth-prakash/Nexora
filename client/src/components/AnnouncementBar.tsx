export default function AnnouncementBar() {
  return (
    <div className="bg-black text-white">
      <p className="mx-auto flex min-h-5 md:min-h-6 max-w-7xl items-center justify-center px-2 text-center text-[10px] leading-3 md:px-6 md:text-[11px]">
        <span className="md:hidden">Free Shipping · Up to 70% Off · Limited Time Flash Deals</span>
        <span className="hidden md:inline">Free Shipping | Sale Up To 70% Off | Limited Time Flash Deals</span>
      </p>
    </div>
  );
}
