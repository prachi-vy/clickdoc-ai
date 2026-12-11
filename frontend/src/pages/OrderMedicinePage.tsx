import { useEffect, useMemo, useState } from "react";
import PublicHeader from "../components/PublicHeader";

type Medicine = {
  id: number;
  name: string;
  salt: string;
  pack: string;
  cat: string;
  mrp: number;
  price: number;
  rx: boolean;
};

const MEDICINES: Medicine[] = [
  { id: 1, name: "Paracetamol 650mg", salt: "Paracetamol", pack: "Strip of 15 tablets", cat: "Pain Relief", mrp: 60, price: 42, rx: false },
  { id: 2, name: "Combiflam", salt: "Ibuprofen + Paracetamol", pack: "Strip of 20 tablets", cat: "Pain Relief", mrp: 55, price: 41, rx: false },
  { id: 3, name: "Volini Gel 30g", salt: "Diclofenac Diethylamine", pack: "1 tube", cat: "Pain Relief", mrp: 145, price: 112, rx: false },
  { id: 4, name: "Metformin 500mg", salt: "Metformin Hydrochloride", pack: "Strip of 15 tablets", cat: "Diabetes Care", mrp: 48, price: 35, rx: true },
  { id: 5, name: "Glimepiride 1mg", salt: "Glimepiride", pack: "Strip of 10 tablets", cat: "Diabetes Care", mrp: 70, price: 52, rx: true },
  { id: 6, name: "Accu-Chek Strips", salt: "Glucose test strips", pack: "Pack of 50", cat: "Diabetes Care", mrp: 950, price: 799, rx: false },
  { id: 7, name: "Vitamin D3 60K", salt: "Cholecalciferol", pack: "4 sachets", cat: "Vitamins", mrp: 120, price: 89, rx: false },
  { id: 8, name: "Shelcal 500", salt: "Calcium + Vitamin D3", pack: "Strip of 15 tablets", cat: "Vitamins", mrp: 110, price: 84, rx: false },
  { id: 9, name: "Zincovit Tablets", salt: "Multivitamin + Zinc", pack: "Strip of 15 tablets", cat: "Vitamins", mrp: 98, price: 76, rx: false },
  { id: 10, name: "Cetaphil Gentle Cleanser", salt: "Dermatologist-formulated", pack: "125ml bottle", cat: "Skin Care", mrp: 399, price: 329, rx: false },
  { id: 11, name: "Tretinoin Cream 0.025%", salt: "Tretinoin", pack: "1 tube, 20g", cat: "Skin Care", mrp: 180, price: 149, rx: true },
  { id: 12, name: "Sunscreen SPF 50", salt: "Broad spectrum, non-greasy", pack: "50g tube", cat: "Skin Care", mrp: 349, price: 279, rx: false },
  { id: 13, name: "Azithromycin 500mg", salt: "Azithromycin", pack: "Strip of 3 tablets", cat: "Antibiotics", mrp: 120, price: 96, rx: true },
  { id: 14, name: "Amoxyclav 625", salt: "Amoxicillin + Clavulanic Acid", pack: "Strip of 10 tablets", cat: "Antibiotics", mrp: 210, price: 168, rx: true },
  { id: 15, name: "ORS Powder", salt: "Oral Rehydration Salts", pack: "Box of 10 sachets", cat: "Wellness", mrp: 65, price: 52, rx: false },
  { id: 16, name: "Digene Gel", salt: "Antacid, mint flavour", pack: "200ml bottle", cat: "Wellness", mrp: 110, price: 88, rx: false },
];

const CATEGORIES = ["All", "Pain Relief", "Diabetes Care", "Vitamins", "Skin Care", "Antibiotics", "Wellness"];

const COUPONS: Record<string, { type: "pct" | "flat"; value: number; label: string }> = {
  FIRST10: { type: "pct", value: 10, label: "10% off" },
  CLIKDOC15: { type: "pct", value: 15, label: "15% off" },
  FLAT100: { type: "flat", value: 100, label: "₹100 off" },
};

function money(n: number) {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

export default function OrderMedicinePage() {
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; type: "pct" | "flat"; value: number; label: string } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [rxUploaded, setRxUploaded] = useState(false);
  const [placed, setPlaced] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MEDICINES.filter((m) => category === "All" || m.cat === category).filter(
      (m) => !q || m.name.toLowerCase().includes(q) || m.salt.toLowerCase().includes(q)
    );
  }, [category, search]);

  const entries = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => ({ med: MEDICINES.find((m) => m.id === +id)!, qty }))
        .filter((e) => e.med && e.qty > 0),
    [cart]
  );

  const cartCount = entries.reduce((s, e) => s + e.qty, 0);
  const needsRx = entries.some((e) => e.med.rx);

  const subtotalMrp = entries.reduce((s, e) => s + e.med.mrp * e.qty, 0);
  const subtotal = entries.reduce((s, e) => s + e.med.price * e.qty, 0);
  const mrpDiscount = subtotalMrp - subtotal;
  const couponDiscount = appliedCoupon
    ? Math.min(
        appliedCoupon.type === "pct" ? (subtotal * appliedCoupon.value) / 100 : appliedCoupon.value,
        subtotal
      )
    : 0;
  const afterCoupon = subtotal - couponDiscount;
  const delivery = entries.length === 0 ? 0 : afterCoupon >= 499 ? 0 : 40;
  const total = afterCoupon + delivery;
  const blockedByRx = needsRx && !rxUploaded;

  const changeQty = (id: number, delta: number) => {
    setCart((prev) => {
      const next = { ...prev };
      const qty = (next[id] || 0) + delta;
      if (qty <= 0) delete next[id];
      else next[id] = qty;
      return next;
    });
  };

  const removeItem = (id: number) => {
    setCart((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const applyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError("");
      setAppliedCoupon(null);
      return;
    }
    const coupon = COUPONS[code];
    if (!coupon) {
      setAppliedCoupon(null);
      setCouponError("That code isn't valid.");
    } else {
      setAppliedCoupon({ code, ...coupon });
      setCouponError("");
    }
  };

  const placeOrder = () => setPlaced(true);

  const resetOrder = () => {
    setCart({});
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError("");
    setRxUploaded(false);
    setPlaced(false);
  };

  return (
    <div className="landing">
      <PublicHeader />

      <section className="med-hero">
        <p className="med-hero-eyebrow">Delivering to Delhi</p>
        <h1>Order medicine, at a price that doesn't hurt</h1>
        <div className="med-search-row">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search medicines, e.g. Paracetamol, Vitamin D3..."
          />
          <button className="btn" type="button">
            Search
          </button>
        </div>
        <p className="med-hero-note">Genuine medicines · Verified pharmacies · Upload a prescription where required</p>
      </section>

      <div className="med-layout">
        <aside className="med-rail">
          <h4>Categories</h4>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              className={`cat-btn ${category === c ? "active" : ""}`}
              onClick={() => setCategory(c)}
            >
              <span>{c}</span>
            </button>
          ))}
          <div className="med-rail-note">
            <strong>Auto-discount applied.</strong> Every medicine below is already priced with its running
            discount — apply a coupon at checkout for extra savings.
          </div>
        </aside>

        <main>
          <div className="med-grid-head">
            <h2>{category === "All" ? "All medicines" : category}</h2>
            <span className="muted">{filtered.length} {filtered.length === 1 ? "item" : "items"}</span>
          </div>
          {filtered.length === 0 ? (
            <p className="muted">No medicines match your search.</p>
          ) : (
            <div className="med-grid">
              {filtered.map((m) => {
                const off = Math.round((1 - m.price / m.mrp) * 100);
                const qty = cart[m.id] || 0;
                return (
                  <div className="med-card" key={m.id}>
                    <div className="med-card-top">
                      <span className="med-badge off">{off}% OFF</span>
                      {m.rx && <span className="med-badge rx">Rx required</span>}
                    </div>
                    <div>
                      <div className="med-name">{m.name}</div>
                      <div className="med-salt">{m.salt}</div>
                      <div className="med-pack">{m.pack}</div>
                    </div>
                    <div className="med-price-row">
                      <span className="med-price-now">{money(m.price)}</span>
                      <span className="med-price-was">{money(m.mrp)}</span>
                    </div>
                    {qty === 0 ? (
                      <button className="btn med-add-btn" type="button" onClick={() => changeQty(m.id, 1)}>
                        Add to cart
                      </button>
                    ) : (
                      <div className="med-qty-row">
                        <button type="button" onClick={() => changeQty(m.id, -1)}>
                          −
                        </button>
                        <span>{qty}</span>
                        <button type="button" onClick={() => changeQty(m.id, 1)}>
                          +
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </main>

        <aside className="cart-panel">
          {placed ? (
            <div className="med-confirm">
              <div className="med-confirm-tick">✓</div>
              <h3>Order placed</h3>
              <p className="muted">
                Your medicines are being packed and will be delivered in 60–90 minutes. A confirmation has been
                sent for your records.
              </p>
              <button className="btn secondary" type="button" onClick={resetOrder}>
                Order again
              </button>
            </div>
          ) : (
            <>
              <h3>Your order</h3>
              {entries.length === 0 ? (
                <p className="muted">
                  Your cart is empty. Add medicines to see your order summary and available discounts here.
                </p>
              ) : (
                <>
                  <div className="med-cart-items">
                    {entries.map(({ med, qty }) => (
                      <div className="med-cart-item" key={med.id}>
                        <div>
                          <div className="med-cart-item-name">{med.name}</div>
                          <div className="muted">
                            {money(med.price)} × {qty}
                          </div>
                        </div>
                        <div className="med-cart-item-right">
                          <div className="med-cart-item-price">{money(med.price * qty)}</div>
                          <div className="med-mini-qty">
                            <button type="button" onClick={() => changeQty(med.id, -1)}>
                              −
                            </button>
                            <span>{qty}</span>
                            <button type="button" onClick={() => changeQty(med.id, 1)}>
                              +
                            </button>
                          </div>
                          <span className="med-remove" onClick={() => removeItem(med.id)}>
                            Remove
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {needsRx && (
                    <div className="med-rx-notice">
                      One or more items need a prescription. Upload it below — our pharmacist will verify it
                      before dispatch.
                      <div className="med-rx-upload">
                        <span>{rxUploaded ? "prescription.jpg uploaded ✓" : "No file chosen"}</span>
                        <button className="btn" type="button" onClick={() => setRxUploaded(true)}>
                          Upload
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="med-coupon-box">
                    <div className="coupon-row">
                      <input
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder="Coupon code"
                        style={{ textTransform: "uppercase" }}
                      />
                      <button className="btn secondary" type="button" onClick={applyCoupon}>
                        Apply
                      </button>
                    </div>
                    {appliedCoupon && (
                      <div className="med-coupon-msg ok">
                        {appliedCoupon.code} applied — {appliedCoupon.label} on your item total.
                      </div>
                    )}
                    {!appliedCoupon && couponError && <div className="med-coupon-msg err">{couponError}</div>}
                    <div className="muted" style={{ fontSize: "0.8rem" }}>
                      Try FIRST10, CLIKDOC15, or FLAT100
                    </div>
                  </div>

                  <div className="med-summary">
                    <div className="med-summary-line">
                      <span>Item total</span>
                      <span>{money(subtotalMrp)}</span>
                    </div>
                    <div className="med-summary-line save">
                      <span>Discount on MRP</span>
                      <span>−{money(mrpDiscount)}</span>
                    </div>
                    {appliedCoupon && (
                      <div className="med-summary-line save">
                        <span>Coupon discount</span>
                        <span>−{money(couponDiscount)}</span>
                      </div>
                    )}
                    <div className="med-summary-line">
                      <span>Delivery</span>
                      <span>{delivery === 0 ? "Free" : money(delivery)}</span>
                    </div>
                    <div className="med-summary-line total">
                      <span>To pay</span>
                      <span>{money(total)}</span>
                    </div>
                  </div>

                  <button className="btn med-place-order" type="button" disabled={blockedByRx} onClick={placeOrder}>
                    {blockedByRx ? "Upload prescription to continue" : `Place order · ${money(total)}`}
                  </button>
                  <p className="muted" style={{ textAlign: "center", fontSize: "0.75rem" }}>
                    Free delivery on orders above ₹499 · Delivered in 60–90 mins
                  </p>
                </>
              )}
            </>
          )}
          {cartCount > 0 && !placed && null}
        </aside>
      </div>
    </div>
  );
}
