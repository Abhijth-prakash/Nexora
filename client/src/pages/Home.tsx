import WishlistButton from "../components/WishlistButton"
import ProductImage from "../components/ProductImage";
import ProductRating from "../components/ProductRating";
import HomeCoupons from "../components/HomeCoupons";
import { ProductCardsSkeleton } from "../loading/skeleton"
import HomeBanner from "../components/HomeBanner";
import { Link } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../redux/hooks";
import { useEffect, useRef, useState } from "react";
import { UserProfile } from "../redux/features/userSlice";
import { getCategories, getProducts, productRequestKey } from "../redux/features/productSlice";
import { getCart, mergeGuestCart, setGuestItems } from "../redux/features/cartSlice";
import { clearGuestCart } from "../utils/guestCart";

const features = [
  { title: "Secure Payments", text: "100% secure checkout" },
  { title: "Easy Returns", text: "Return eligible items within 7 days of delivery" },
  { title: "24/7 Support", text: "Always here to help" },
  { title: "Quality Products", text: "Carefully selected for you." },
  { title: "Seamless Shopping", text: "Shop with ease and confidence." },
];

const newArrivalsQuery = {
  limit: 6, slug: "", page: 1, brand: [], category: "", subCategory: "",
  minprice: 0, maxprice: 0, sort: "",
};

const Home = () => {
  const { isStale, logged } = useAppSelector((state) => state.userData);
  const { guestItems } = useAppSelector((state) => state.cartData);
  const { products: storedProducts, productsKey, productsFailure, categories } =
    useAppSelector((state) => state.productData);
  const dispatch = useAppDispatch();
  const [categoriesReady, setCategoriesReady] = useState(false);
  const arrivalsKey = productRequestKey(newArrivalsQuery);
  const products = productsKey === arrivalsKey ? storedProducts : [];
  const productsReady = productsKey === arrivalsKey || productsFailure?.key === arrivalsKey;
  const mergeStarted = useRef(false);

  useEffect(() => {
    if (isStale) dispatch(UserProfile());
  }, [dispatch, isStale]);

  useEffect(() => {
    if (!logged || isStale || mergeStarted.current || guestItems.length === 0) return;
    mergeStarted.current = true;
    const mergeCart = async () => {
      try {
        const items = guestItems.map(({ productId, variantId, size, quantity }) => ({
          productId, variantId, size, quantity,
        }));
        await dispatch(mergeGuestCart(items)).unwrap();
        clearGuestCart();
        dispatch(setGuestItems([]));
        await dispatch(getCart()).unwrap();
      } catch (error) {
        console.error("Guest cart merge failed:", error);
        mergeStarted.current = false;
      }
    };
    void mergeCart();
  }, [dispatch, logged, isStale, guestItems]);

  useEffect(() => {
    const limit = 6;
    void dispatch(getCategories(limit)).finally(() => setCategoriesReady(true));
    void dispatch(getProducts(newArrivalsQuery));
  }, [dispatch]);



  const categoryList = categories?.map((item) => (
    <li key={item._id}>
      <Link to={`/category/products/${item._id}`} className="group block">
        <div className="aspect-[4/3] w-full overflow-hidden rounded-md bg-[#fff0ed]">
          {item.image?.url ? (
            <img src={item.image.url} alt={item.name} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-2xl font-bold uppercase text-[#ff624d]">{item.name.substring(0, 2)}</div>
          )}
        </div>
        <p className="mt-2 text-sm font-semibold text-gray-900">{item.name}</p>
        <p className="mt-0.5 text-[11px] text-gray-400 group-hover:text-[#ff624d]">Shop Now →</p>
      </Link>
    </li>
  ));

  const productList = products?.map((item) => (
    <li key={item._id} className="relative">
      <div className="absolute right-3 top-3 z-10">
        <WishlistButton productId={item._id} name={item.name} />
      </div>
      <Link to={`/product/${item._id}`} className="group relative block rounded-xl border border-gray-200 bg-white p-3 transition-shadow hover:shadow-md">
        <span className="absolute left-4 top-4 z-10 rounded bg-black px-2 py-0.5 text-[10px] font-semibold text-white">NEW</span>
        <div className="aspect-square w-full overflow-hidden rounded-lg bg-gray-100">
          <ProductImage src={item.images?.[0]} alt={item.name} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
        </div>
        <div className="mt-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-xs font-semibold text-gray-900">{item.name}</h3>
            <p className="mt-1 text-sm font-bold text-gray-900">₹{item.price}</p>
            <div className="mt-1 flex items-center gap-1">
              <ProductRating rating={item.rating} count={item.numReviews} />
            </div>
          </div>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black text-sm text-white">+</span>
        </div>
      </Link>
    </li>
  ));

  return (
    <div className="min-h-screen w-full bg-[#f7f6f5]">
      <HomeBanner />
      {/* FEATURES */}
      <section className="w-full border-t border-gray-100 bg-white">
        <ul className="grid w-full grid-cols-2 gap-6 px-6 py-6 md:grid-cols-5 md:gap-4 lg:gap-6 lg:px-16">
          {features.map((f) => <li key={f.title} className="max-md:last:col-span-2"><p className="text-xs font-semibold text-gray-900">{f.title}</p><p className="mt-0.5 text-[11px] text-gray-400">{f.text}</p></li>)}
        </ul>
      </section>
      {/* CATEGORIES */}
      <section className="w-full bg-white px-6 pb-10 pt-8 lg:px-16">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900">Shop by Categories</h2>
          <Link to="/" className="text-[11px] text-gray-400 hover:text-[#ff624d]">View All Categories →</Link>
        </div>
        {!categoriesReady && !categories?.length ? <ProductCardsSkeleton category /> :
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">{categoryList}</ul>}
      </section>
      {/* NEW ARRIVALS */}
      <section className="w-full bg-white px-6 pb-12 lg:px-16">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900">New Arrivals</h2>
          <Link to="/products?sort=new" className="text-[11px] text-gray-400 hover:text-[#ff624d]">View All New Arrivals →</Link>
        </div>
        {!productsReady && !products?.length ? <ProductCardsSkeleton className="grid-cols-2 md:grid-cols-3 xl:grid-cols-6" /> :
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">{productList}</ul>}
      </section>
      <HomeCoupons />
    </div>
  );
};

export default Home;
