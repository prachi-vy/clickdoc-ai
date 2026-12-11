import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PublicHeader from "../components/PublicHeader";

type Medicine = {
  id: number;
  name: string;
  brand: string;
  salt: string;
  pack: string;
  cat: string;
  mrp: number;
  price: number;
  rx: boolean;
  inStock: boolean;
  emoji: string;
};

const MEDICINES: Medicine[] = [
  { id: 1, name: "Paracetamol 650mg", brand: "Cipla", salt: "Paracetamol", pack: "Strip of 15 tablets", cat: "Pain Relief", mrp: 60, price: 42, rx: false, inStock: true, emoji: "💊" },
  { id: 2, name: "Combiflam", brand: "Sanofi", salt: "Ibuprofen + Paracetamol", pack: "Strip of 20 tablets", cat: "Pain Relief", mrp: 55, price: 41, rx: false, inStock: true, emoji: "💊" },
  { id: 3, name: "Volini Gel 30g", brand: "Ranbaxy", salt: "Diclofenac Diethylamine", pack: "1 tube", cat: "Pain Relief", mrp: 145, price: 112, rx: false, inStock: true, emoji: "🧴" },
  { id: 4, name: "Metformin 500mg", brand: "USV", salt: "Metformin Hydrochloride", pack: "Strip of 15 tablets", cat: "Diabetes Care", mrp: 48, price: 35, rx: true, inStock: true, emoji: "💊" },
  { id: 5, name: "Glimepiride 1mg", brand: "Sun Pharma", salt: "Glimepiride", pack: "Strip of 10 tablets", cat: "Diabetes Care", mrp: 70, price: 52, rx: true, inStock: true, emoji: "💊" },
  { id: 6, name: "Accu-Chek Strips", brand: "Roche", salt: "Glucose test strips", pack: "Pack of 50", cat: "Diabetes Care", mrp: 950, price: 799, rx: false, inStock: true, emoji: "🩸" },
  { id: 7, name: "Vitamin D3 60K", brand: "Dr. Reddy's", salt: "Cholecalciferol", pack: "4 sachets", cat: "Vitamins & Supplements", mrp: 120, price: 89, rx: false, inStock: true, emoji: "🌞" },
  { id: 8, name: "Shelcal 500", brand: "Torrent", salt: "Calcium + Vitamin D3", pack: "Strip of 15 tablets", cat: "Vitamins & Supplements", mrp: 110, price: 84, rx: false, inStock: true, emoji: "💊" },
  { id: 9, name: "Zincovit Tablets", brand: "Apex", salt: "Multivitamin + Zinc", pack: "Strip of 15 tablets", cat: "Vitamins & Supplements", mrp: 98, price: 76, rx: false, inStock: true, emoji: "💊" },
  { id: 10, name: "Cetaphil Gentle Cleanser", brand: "Cetaphil", salt: "Dermatologist-formulated", pack: "125ml bottle", cat: "Skin Care", mrp: 399, price: 329, rx: false, inStock: true, emoji: "🧴" },
  { id: 11, name: "Tretinoin Cream 0.025%", brand: "Abbott", salt: "Tretinoin", pack: "1 tube, 20g", cat: "Skin Care", mrp: 180, price: 149, rx: true, inStock: true, emoji: "🧴" },
  { id: 12, name: "Sunscreen SPF 50", brand: "Minimalist", salt: "Broad spectrum, non-greasy", pack: "50g tube", cat: "Skin Care", mrp: 349, price: 279, rx: false, inStock: true, emoji: "☀️" },
  { id: 13, name: "Azithromycin 500mg", brand: "Zydus", salt: "Azithromycin", pack: "Strip of 3 tablets", cat: "Antibiotics", mrp: 120, price: 96, rx: true, inStock: true, emoji: "💊" },
  { id: 14, name: "Amoxyclav 625", brand: "GSK", salt: "Amoxicillin + Clavulanic Acid", pack: "Strip of 10 tablets", cat: "Antibiotics", mrp: 210, price: 168, rx: true, inStock: false, emoji: "💊" },
  { id: 15, name: "ORS Powder", brand: "Electral", salt: "Oral Rehydration Salts", pack: "Box of 10 sachets", cat: "Wellness", mrp: 65, price: 52, rx: false, inStock: true, emoji: "🧃" },
  { id: 16, name: "Digene Gel", brand: "Abbott", salt: "Antacid, mint flavour", pack: "200ml bottle", cat: "Wellness", mrp: 110, price: 88, rx: false, inStock: true, emoji: "🧴" },
  { id: 17, name: "Dettol Antiseptic Liquid", brand: "Dettol", salt: "Chloroxylenol", pack: "250ml bottle", cat: "Personal Care", mrp: 155, price: 139, rx: false, inStock: true, emoji: "🧴" },
  { id: 18, name: "Hand Sanitizer 200ml", brand: "Himalaya", salt: "Alcohol based hand rub", pack: "200ml bottle", cat: "Personal Care", mrp: 120, price: 89, rx: false, inStock: true, emoji: "🫧" },
];

const CATEGORIES = ["All Medicines", "Pain Relief", "Diabetes Care", "Vitamins & Supplements", "Skin Care", "Antibiotics", "Wellness", "Personal Care"];
const COUPONS: Record<string, { type: "pct" | "flat"; value: number; label: string }> = {
  FIRST10: { type: "pct", value: 10, label: "10% off" },
  CLIKDOC15: { type: "pct", value: 15, label: "15% off" },
  FLAT100: { type: "flat", value: 100, label: "₹100 off" },
};

function money(value: number) {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

export default function OrderMedicinePageRedesign() {
  const [category, setCategory] = useState("All Medicines");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("Recommended");
  const [minPrice, setMinPrice] = useState(0);
  const [maxPrice, setMaxPrice] = useState(1000);
  const [brand, setBrand] = useState("All Brands");
  const [availability, setAvailability] = useState("All Products");
  const [rxFilter, setRxFilter] = useState("All Types");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState<Record<number, number>>(() => {
    try { return JSON.parse(localStorage.getItem("clickdoc-cart") || "{}"); } catch { return {}; }
  });
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; type: "pct" | "flat"; value: number; label: string } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [toast, setToast] = useState("");
  const [checkoutNotice, setCheckoutNotice] = useState("");

  useEffect(() => localStorage.setItem("clickdoc-cart", JSON.stringify(cart)), [cart]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const brands = useMemo(() => ["All Brands", ...Array.from(new Set(MEDICINES.map((medicine) => medicine.brand))).sort()], []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const result = MEDICINES.filter((medicine) => {
      const categoryMatch = category === "All Medicines" || medicine.cat === category;
      const searchMatch = !query || [medicine.name, medicine.brand, medicine.salt, medicine.pack, medicine.cat].some((value) => value.toLowerCase().includes(query));
      const priceMatch = medicine.price >= minPrice && medicine.price <= maxPrice;
      const brandMatch = brand === "All Brands" || medicine.brand === brand;
      const availabilityMatch = availability === "All Products" || (availability === "In Stock" ? medicine.inStock : !medicine.inStock);
      const rxMatch = rxFilter === "All Types" || (rxFilter === "Non-prescription" ? !medicine.rx : medicine.rx);
      return categoryMatch && searchMatch && priceMatch && brandMatch && availabilityMatch && rxMatch;
    });

    return [...result].sort((a, b) => {
      if (sort === "Price: Low to High") return a.price - b.price;
      if (sort === "Price: High to Low") return b.price - a.price;
      if (sort === "Highest Discount") return (b.mrp - b.price) / b.mrp - (a.mrp - a.price) / a.mrp;
      if (sort === "Name: A to Z") return a.name.localeCompare(b.name);
      return a.id - b.id;
    });
  }, [availability, brand, category, maxPrice, minPrice, rxFilter, search, sort]);

  const entries = useMemo(() => Object.entries(cart).map(([id, quantity]) => ({ medicine: MEDICINES.find((item) => item.id === Number(id))!, quantity })).filter((entry) => entry.medicine && entry.quantity > 0), [cart]);
  const cartCount = entries.reduce((sum, entry) => sum + entry.quantity, 0);
  const subtotalMrp = entries.reduce((sum, entry) => sum + entry.medicine.mrp * entry.quantity, 0);
  const subtotal = entries.reduce((sum, entry) => sum + entry.medicine.price * entry.quantity, 0);
  const mrpDiscount = subtotalMrp - subtotal;
  const couponDiscount = appliedCoupon ? Math.min(appliedCoupon.type === "pct" ? subtotal * appliedCoupon.value / 100 : appliedCoupon.value, subtotal) : 0;
  const delivery = entries.length === 0 || subtotal - couponDiscount >= 499 ? 0 : 40;
  const total = subtotal - couponDiscount + delivery;
  const needsRx = entries.some((entry) => entry.medicine.rx);

  const changeQuantity = (id: number, delta: number) => {
    setCart((current) => {
      const next = { ...current };
      const quantity = (next[id] || 0) + delta;
      if (quantity <= 0) delete next[id]; else next[id] = quantity;
      return next;
    });
  };

  const addToCart = (medicine: Medicine) => {
    if (!medicine.inStock) return;
    changeQuantity(medicine.id, 1);
    setToast(`${medicine.name} added to cart`);
  };

  const removeItem = (id: number) => setCart((current) => { const next = { ...current }; delete next[id]; return next; });

  const resetFilters = () => {
    setCategory("All Medicines"); setSearch(""); setSort("Recommended"); setMinPrice(0); setMaxPrice(1000); setBrand("All Brands"); setAvailability("All Products"); setRxFilter("All Types");
  };

  const applyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) { setAppliedCoupon(null); setCouponError(""); return; }
    const coupon = COUPONS[code];
    if (!coupon) { setAppliedCoupon(null); setCouponError("That coupon code is not available."); }
    else { setAppliedCoupon({ code, ...coupon }); setCouponError(""); }
  };

  return (
    <div className="medicine-page">
      <PublicHeader />

      <main className="medicine-main">
        <section className="medicine-promos" aria-label="Medicine offers">
          <div className="promo-carousel">
            <article className="pharmacy-promo promo-teal">
              <div><span className="promo-kicker">ClickDoc Health Sale</span><h2>Up to <strong>30% OFF</strong></h2><p>On selected medicines & daily care</p><button type="button" onClick={() => document.querySelector(".medicine-grid")?.scrollIntoView({ behavior: "smooth" })}>Shop Now</button></div>
              <div className="promo-illustration" aria-hidden="true">💊</div>
            </article>
            <article className="pharmacy-promo promo-blue">
              <div><span className="promo-kicker">Daily essentials</span><h2>Extra savings</h2><p>Healthcare products for every day</p><button type="button" onClick={() => { setCategory("Personal Care"); document.querySelector(".medicine-grid")?.scrollIntoView({ behavior: "smooth" }); }}>Explore</button></div>
              <div className="promo-illustration" aria-hidden="true">🩺</div>
            </article>
            <article className="pharmacy-promo promo-peach">
              <div><span className="promo-kicker">Wellness days</span><h2>Save on wellness</h2><p>Vitamins and supplements</p><button type="button" onClick={() => { setCategory("Vitamins & Supplements"); document.querySelector(".medicine-grid")?.scrollIntoView({ behavior: "smooth" }); }}>View offers</button></div>
              <div className="promo-illustration" aria-hidden="true">🌿</div>
            </article>
          </div>
        </section>

        <section className="delivery-search-bar">
          <button type="button" className="delivery-location" aria-label="Change delivery location">
            <span className="location-icon">⌖</span><span><small>Delivering to</small><strong>Delhi · 110001</strong></span><span className="chevron">⌄</span>
          </button>
          <div className="medicine-search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search medicine, brand or composition" aria-label="Search medicines" />
            {search && <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Clear search">×</button>}
          </div>
          <button type="button" className="cart-button" onClick={() => setCartOpen(true)} aria-label="Open cart">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.6L21 7H6"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></svg>
            <span className="cart-button-copy"><small>Cart</small><strong>{money(entries.reduce((sum, entry) => sum + entry.medicine.price * entry.quantity, 0))}</strong></span>
            {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
          </button>
        </section>

        <section className="category-section" aria-label="Medicine categories">
          {CATEGORIES.map((item) => {
            const count = item === "All Medicines" ? MEDICINES.length : MEDICINES.filter((medicine) => medicine.cat === item).length;
            return <button type="button" key={item} className={`category-chip ${category === item ? "active" : ""}`} onClick={() => setCategory(item)}><span>{item}</span><small>{count} items</small></button>;
          })}
        </section>

        <section className="catalog-toolbar">
          <div><h1>Medicines & Health Products</h1><p>{filtered.length} matching {filtered.length === 1 ? "product" : "products"}</p></div>
          <div className="toolbar-actions">
            <button type="button" className="filter-toggle" onClick={() => setFiltersOpen((open) => !open)}>☷ Filters</button>
            <label className="sort-control"><span>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option>Recommended</option><option>Price: Low to High</option><option>Price: High to Low</option><option>Highest Discount</option><option>Name: A to Z</option></select></label>
          </div>
        </section>

        {filtersOpen && (
          <section className="filter-panel" aria-label="Product filters">
            <div className="filter-group"><label>Minimum price</label><input type="number" min="0" max={maxPrice} value={minPrice} onChange={(event) => setMinPrice(Math.min(Number(event.target.value), maxPrice))} /></div>
            <div className="filter-group"><label>Maximum price</label><input type="number" min={minPrice} max="1000" value={maxPrice} onChange={(event) => setMaxPrice(Math.max(Number(event.target.value), minPrice))} /></div>
            <div className="price-range"><input type="range" min="0" max="1000" value={minPrice} onChange={(event) => setMinPrice(Math.min(Number(event.target.value), maxPrice))} aria-label="Minimum price slider" /><input type="range" min="0" max="1000" value={maxPrice} onChange={(event) => setMaxPrice(Math.max(Number(event.target.value), minPrice))} aria-label="Maximum price slider" /></div>
            <div className="filter-group"><label>Brand</label><select value={brand} onChange={(event) => setBrand(event.target.value)}>{brands.map((item) => <option key={item}>{item}</option>)}</select></div>
            <div className="filter-group"><label>Availability</label><select value={availability} onChange={(event) => setAvailability(event.target.value)}><option>All Products</option><option>In Stock</option><option>Out of Stock</option></select></div>
            <div className="filter-group"><label>Prescription</label><select value={rxFilter} onChange={(event) => setRxFilter(event.target.value)}><option>All Types</option><option>Non-prescription</option><option>Prescription required</option></select></div>
            <button type="button" className="filter-reset" onClick={resetFilters}>Reset filters</button>
          </section>
        )}

        {filtered.length === 0 ? (
          <section className="medicine-empty"><span>🔍</span><h2>No medicines found</h2><p>Try a different search or reset your filters.</p><button type="button" className="btn" onClick={resetFilters}>Reset search</button></section>
        ) : (
          <section className="medicine-grid">
            {filtered.map((medicine) => {
              const quantity = cart[medicine.id] || 0;
              const discount = Math.round((1 - medicine.price / medicine.mrp) * 100);
              return (
                <article className="medicine-card" key={medicine.id}>
                  <div className="medicine-image-wrap"><span className="discount-badge">{discount}% OFF</span>{medicine.rx && <span className="rx-badge">Rx</span>}<div className="medicine-illustration" aria-label={`${medicine.name} illustration`}>{medicine.emoji}</div></div>
                  <div className="medicine-card-body">
                    <span className="medicine-brand">{medicine.brand}</span>
                    <h3>{medicine.name}</h3>
                    <p className="medicine-composition">{medicine.salt}</p>
                    <p className="medicine-pack">{medicine.pack}</p>
                    <div className={`stock-status ${medicine.inStock ? "in" : "out"}`}><span />{medicine.inStock ? "In stock" : "Out of stock"}</div>
                    <div className="medicine-price"><strong>{money(medicine.price)}</strong><del>{money(medicine.mrp)}</del></div>
                    {quantity === 0 ? <button type="button" className="medicine-add" disabled={!medicine.inStock} onClick={() => addToCart(medicine)}>{medicine.inStock ? "Add to cart" : "Notify me"}</button> : <div className="medicine-quantity"><button type="button" onClick={() => changeQuantity(medicine.id, -1)} aria-label={`Decrease ${medicine.name}`}>−</button><strong>{quantity}</strong><button type="button" onClick={() => changeQuantity(medicine.id, 1)} aria-label={`Increase ${medicine.name}`}>+</button></div>}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      {toast && <div className="cart-toast" role="status"><span>✓</span>{toast}</div>}

      <div className={`cart-overlay ${cartOpen ? "open" : ""}`} onClick={() => setCartOpen(false)} />
      <aside className={`cart-drawer ${cartOpen ? "open" : ""}`} aria-label="Shopping cart">
        <header className="cart-drawer-header"><div><h2>Your cart</h2><p>{cartCount} {cartCount === 1 ? "item" : "items"}</p></div><button type="button" onClick={() => setCartOpen(false)} aria-label="Close cart">×</button></header>
        <div className="cart-drawer-body">
          {entries.length === 0 ? (
            <div className="cart-empty"><div>🛒</div><h3>Your cart is empty</h3><p>Add medicines and health essentials to continue.</p><button type="button" className="btn" onClick={() => setCartOpen(false)}>Continue shopping</button></div>
          ) : (
            <>
              {needsRx && <div className="cart-rx-notice"><strong>Prescription required</strong><p>One or more items need a valid prescription before dispatch.</p></div>}
              <div className="cart-items">
                {entries.map(({ medicine, quantity }) => (
                  <article className="cart-item" key={medicine.id}><div className="cart-item-image">{medicine.emoji}</div><div className="cart-item-details"><strong>{medicine.name}</strong><span>{medicine.brand} · {medicine.pack}</span><div className="cart-item-bottom"><div className="medicine-quantity small"><button type="button" onClick={() => changeQuantity(medicine.id, -1)}>−</button><strong>{quantity}</strong><button type="button" onClick={() => changeQuantity(medicine.id, 1)}>+</button></div><b>{money(medicine.price * quantity)}</b></div><button type="button" className="cart-remove" onClick={() => removeItem(medicine.id)}>Remove</button></div></article>
                ))}
              </div>
              <div className="cart-coupon"><div><input value={couponInput} onChange={(event) => setCouponInput(event.target.value)} placeholder="Coupon code" /><button type="button" onClick={applyCoupon}>Apply</button></div>{appliedCoupon && <p className="coupon-success">{appliedCoupon.code} applied — {appliedCoupon.label}</p>}{couponError && <p className="coupon-error">{couponError}</p>}</div>
              <div className="cart-summary"><div><span>Item total</span><span>{money(subtotalMrp)}</span></div><div className="saving"><span>MRP discount</span><span>−{money(mrpDiscount)}</span></div>{appliedCoupon && <div className="saving"><span>Coupon discount</span><span>−{money(couponDiscount)}</span></div>}<div><span>Delivery</span><span>{delivery === 0 ? "FREE" : money(delivery)}</span></div><div className="payable"><strong>Amount payable</strong><strong>{money(total)}</strong></div></div>
            </>
          )}
        </div>
        {entries.length > 0 && <footer className="cart-drawer-footer"><button type="button" className="continue-button" onClick={() => setCartOpen(false)}>Continue shopping</button><button type="button" className="checkout-button" onClick={() => setCheckoutNotice("Checkout is not connected in this build. You can continue shopping or update the cart.")}>Proceed to checkout · {money(total)}</button>{checkoutNotice && <p className="checkout-notice">{checkoutNotice}</p>}</footer>}
      </aside>
    </div>
  );
}
