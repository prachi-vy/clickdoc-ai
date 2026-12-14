import { FormEvent, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PublicHeader from "../components/PublicHeader";
import { useAuth } from "../context/AuthContext";
import { api, type Medicine, type MedicineOrder } from "../lib/api";

type Product = {
  id: string;
  backendId?: number;
  name: string;
  brand: string;
  category: string;
  condition: string;
  pack: string;
  mrp: number;
  price: number;
  icon: string;
  rx: boolean;
  available: boolean;
  isDemo: boolean;
  popular: boolean;
  newArrival: boolean;
  description: string;
  usage: string;
  image: string;
};

type Cart = Record<string, number>;

type Order = {
  id: string;
  date: string;
  amount: number;
  status: string;
  items: number;
};

function toOrderSummary(order: MedicineOrder): Order {
  return {
    id: `CD${String(order.id).padStart(8, "0")}`,
    date: new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(order.created_at)),
    amount: order.amount_inr,
    status: order.status,
    items: order.item_count,
  };
}

const DEMO_PRODUCTS: Product[] = [
  { id: "demo-1", name: "Paracetamol 500 mg", brand: "Cipla", category: "Healthcare Essentials", condition: "Pain Relief", pack: "15 tablets", mrp: 32, price: 27, icon: "💊", rx: false, available: true, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the exact product and pack on the image before adding it.", usage: "Use only according to verified label directions or a qualified healthcare professional.", image: "/images/medicines/paracetamol.jpg" },
  { id: "demo-2", name: "Dolo 650", brand: "Micro Labs", category: "Healthcare Essentials", condition: "Pain Relief", pack: "15 tablets", mrp: 35, price: 30, icon: "💊", rx: false, available: true, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the exact product and pack on the image before adding it.", usage: "Use only according to verified label directions or a qualified healthcare professional.", image: "/images/medicines/dolo-650.png" },
  { id: "demo-3", name: "Crocin Advance", brand: "Haleon", category: "Healthcare Essentials", condition: "Pain Relief", pack: "15 tablets", mrp: 35, price: 30, icon: "💊", rx: false, available: true, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the exact product and pack on the image before adding it.", usage: "Use only according to verified label directions or a qualified healthcare professional.", image: "/images/medicines/crocin.png" },
  { id: "demo-4", name: "Vitamin C Tablets", brand: "HealthKart", category: "Vitamins & Supplements", condition: "Immunity", pack: "60 tablets", mrp: 499, price: 399, icon: "🍊", rx: false, available: true, isDemo: true, popular: true, newArrival: true, description: "Demo catalogue item. Confirm the exact product and pack on the image before adding it.", usage: "Follow verified label directions.", image: "/images/medicines/vitamin-c.png" },
  { id: "demo-5", name: "ORS Sachets", brand: "Electral", category: "Healthcare Essentials", condition: "Digestive Health", pack: "21 g sachet", mrp: 22, price: 19, icon: "🧃", rx: false, available: true, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the exact product and pack on the image before adding it.", usage: "Prepare and use strictly as directed on the verified pack.", image: "/images/medicines/ors.png" },
  { id: "demo-6", name: "Cetirizine 10 mg", brand: "Cetirizine", category: "Healthcare Essentials", condition: "Immunity", pack: "10 tablets", mrp: 25, price: 20, icon: "💊", rx: false, available: true, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the exact product and pack on the image before adding it.", usage: "Use only according to verified label directions or a qualified healthcare professional.", image: "/images/medicines/cetirizine.jpg" },
  { id: "demo-7", name: "Azithromycin 500 mg", brand: "Azithromycin", category: "Healthcare Essentials", condition: "Immunity", pack: "3 tablets", mrp: 95, price: 85, icon: "💊", rx: true, available: true, isDemo: true, popular: true, newArrival: false, description: "Prescription medicine demo listing. A valid prescription is required.", usage: "Use only as prescribed by a qualified healthcare professional.", image: "/images/medicines/azithromycin.jpg" },
  { id: "demo-8", name: "Volini Pain Relief Gel", brand: "Sun Pharma", category: "Personal Care", condition: "Pain Relief", pack: "30 g tube", mrp: 145, price: 125, icon: "🧴", rx: false, available: true, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the exact product and pack on the image before adding it.", usage: "Use externally according to verified product directions.", image: "/images/medicines/volini.png" },
  { id: "demo-9", name: "Digene Antacid", brand: "Abbott", category: "Healthcare Essentials", condition: "Digestive Health", pack: "15 tablets", mrp: 30, price: 25, icon: "💊", rx: false, available: true, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the exact product and pack on the image before adding it.", usage: "Use only according to verified label directions or a qualified healthcare professional.", image: "/images/medicines/digene.jpg" },
  { id: "demo-10", name: "Becosules Capsules", brand: "Pfizer", category: "Vitamins & Supplements", condition: "Immunity", pack: "20 capsules", mrp: 45, price: 39, icon: "💊", rx: false, available: true, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the exact product and pack on the image before adding it.", usage: "Follow verified label directions.", image: "/images/medicines/becosules.png" },
  { id: "demo-11", name: "Digital Thermometer", brand: "Dr. Trust", category: "Healthcare Devices", condition: "General Wellness", pack: "1 device", mrp: 599, price: 449, icon: "🌡️", rx: false, available: true, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the exact product and model on the image before adding it.", usage: "Read the device manual before use.", image: "/images/medicines/thermometer.png" },
  { id: "demo-12", name: "Blood Glucose Test Strips", brand: "Accu-Chek", category: "Diabetes Essentials", condition: "Diabetes Care", pack: "50 strips", mrp: 1199, price: 999, icon: "🩸", rx: false, available: false, isDemo: true, popular: true, newArrival: false, description: "Demo catalogue item. Confirm the meter compatibility and pack on the image before adding it.", usage: "Use only with the compatible meter and manufacturer instructions.", image: "/images/medicines/glucose-strips.png" },
];

const HEALTH_CATEGORIES = [
  { name: "Skin Care", icon: "🧴", color: "#e9f6ff", description: "Skin essentials" },
  { name: "Hair Care", icon: "💇", color: "#fff1ea", description: "Hair and scalp care" },
  { name: "Pain Relief", icon: "🩹", color: "#eef8ef", description: "Daily relief care" },
  { name: "Diabetes Care", icon: "🩸", color: "#f1edff", description: "Glucose monitoring" },
  { name: "Heart Health", icon: "❤️", color: "#ffecec", description: "Heart-care essentials" },
  { name: "Weight Management", icon: "⚖️", color: "#fff7df", description: "Nutrition support" },
  { name: "Sexual Wellness", icon: "🫧", color: "#f9edff", description: "Personal wellness" },
  { name: "Digestive Health", icon: "🥗", color: "#ecf8f4", description: "Gut-care products" },
  { name: "Immunity", icon: "🛡️", color: "#edf5ff", description: "Daily immunity" },
  { name: "Women's Health", icon: "🌸", color: "#fff0f5", description: "Women's care" },
];

const PRODUCT_CATEGORIES = [
  ["Healthcare Essentials", "🩺"],
  ["Vitamins & Supplements", "🍊"],
  ["Personal Care", "🧴"],
  ["Baby Care", "🍼"],
  ["Fitness & Nutrition", "🥤"],
  ["Healthcare Devices", "🌡️"],
  ["Diabetes Essentials", "🩸"],
  ["Mother & Baby Care", "🤱"],
  ["Ayurvedic Care", "🌿"],
  ["Skin Care", "☀️"],
  ["First Aid", "🩹"],
];

const money = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;

const POPULAR_CARD_IMAGES: Record<string, string> = {
  "demo-1": "/images/medicines/unmatched-blister-01.png",
  "demo-6": "/images/medicines/unmatched-blister-02.png",
  "demo-7": "/images/medicines/unmatched-blister-03.png",
  "demo-9": "/images/medicines/unmatched-blister-04.png",
};

function backendMedicineImage(medicine: Medicine): string {
  void medicine;
  return "/images/medicines/product-placeholder.svg";
}

function ProductImage({ product, className = "" }: { product: Product; className?: string }) {
  const [loaded, setLoaded] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);
  const imageBase = product.image.replace(/\.(jpg|jpeg|png|webp)$/i, "");
  const imageSources = product.image.toLowerCase().endsWith(".svg")
    ? [product.image]
    : [
        product.image,
        `${imageBase}.jpg`,
        `${imageBase}.png`,
        `${imageBase}.webp`,
        "/images/medicines/product-placeholder.svg",
      ].filter((source, index, sources) => sources.indexOf(source) === index);
  const source = imageSources[imageIndex];
  const showingProductImage = source !== "/images/medicines/product-placeholder.svg";

  useEffect(() => {
    setLoaded(false);
    setImageIndex(0);
  }, [product.image]);

  return (
    <div className={`medicine-image-shell ${loaded ? "loaded" : "loading"} ${className}`}>
      {!loaded && <span className="medicine-image-placeholder" aria-hidden />}
      <img
        src={source}
        alt={showingProductImage ? `${product.brand} ${product.name} product` : `No image added yet for ${product.name}`}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => {
          setLoaded(false);
          if (imageIndex < imageSources.length - 1) {
            setImageIndex((current) => current + 1);
          } else {
            setLoaded(true);
          }
        }}
      />
    </div>
  );
}

const loadCart = (): Cart => {
  try {
    const value = localStorage.getItem("clickdoc_medicine_cart");
    return value ? JSON.parse(value) : {};
  } catch {
    return {};
  }
};

export default function OrderMedicinePage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [backendProducts, setBackendProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [condition, setCondition] = useState("All");
  const [category, setCategory] = useState("All");
  const [brand, setBrand] = useState("All");
  const [availability, setAvailability] = useState("All");
  const [sort, setSort] = useState("Popularity");
  const [maxPrice, setMaxPrice] = useState(2000);
  const [showAllCatalogue, setShowAllCatalogue] = useState(false);
  const [cart, setCart] = useState<Cart>(loadCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [details, setDetails] = useState<Product | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState(1);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [prescriptionName, setPrescriptionName] = useState("");
  const [prescriptionUrl, setPrescriptionUrl] = useState("");
  const [prescriptionError, setPrescriptionError] = useState("");

  useEffect(() => {
    let active = true;
    api.medicines()
      .then((medicines: Medicine[]) => {
        if (!active) return;
        setBackendProducts(medicines.map((m) => ({
          id: `backend-${m.id}`,
          backendId: m.id,
          name: m.name,
          brand: "ClickDoc Partner",
          category: "Healthcare Essentials",
          condition: m.used_for?.[0] || "General Wellness",
          pack: m.dosage || "Pack details unavailable",
          mrp: m.price_inr,
          price: m.price_inr,
          icon: "💊",
          rx: m.requires_prescription,
          available: true,
          isDemo: false,
          popular: true,
          newArrival: false,
          description: m.used_for?.length ? `Listed for: ${m.used_for.join(", ")}.` : "Medicine listed by the ClickDoc backend.",
          usage: "Use only according to verified label directions or a qualified healthcare professional.",
          image: backendMedicineImage(m),
        })));
      })
      .catch(() => setBackendProducts([]))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!token) {
      setOrders([]);
      return;
    }
    let active = true;
    api.medicineOrders(token)
      .then((savedOrders) => {
        if (active) setOrders(savedOrders.map(toOrderSummary));
      })
      .catch((err) => {
        if (active) setToast(err instanceof Error ? err.message : "Could not load your orders.");
      });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    localStorage.setItem("clickdoc_medicine_cart", JSON.stringify(cart));
    window.dispatchEvent(new CustomEvent("clickdoc-cart-updated"));
  }, [cart]);

  useEffect(() => {
    const openCart = () => setCartOpen(true);
    window.addEventListener("clickdoc-open-cart", openCart);
    return () => window.removeEventListener("clickdoc-open-cart", openCart);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const products = useMemo(() => [...backendProducts, ...DEMO_PRODUCTS], [backendProducts]);
  const brands = useMemo(() => ["All", ...Array.from(new Set(products.map((p) => p.brand))).sort()], [products]);

  const isDefaultPopularView =
    !showAllCatalogue &&
    !search.trim() &&
    condition === "All" &&
    category === "All" &&
    brand === "All" &&
    availability === "All" &&
    maxPrice === 2000;

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const source = isDefaultPopularView ? DEMO_PRODUCTS : products;
    const list = source.filter((p) => {
      if (condition !== "All" && p.condition !== condition) return false;
      if (category !== "All" && p.category !== category) return false;
      if (brand !== "All" && p.brand !== brand) return false;
      if (availability === "In stock" && !p.available) return false;
      if (p.price > maxPrice) return false;
      if (!needle) return true;
      return [p.name, p.brand, p.category, p.condition, p.description]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
    return [...list].sort((a, b) => {
      if (sort === "Price: Low to High") return a.price - b.price;
      if (sort === "Price: High to Low") return b.price - a.price;
      if (sort === "Discount") return ((b.mrp - b.price) / b.mrp) - ((a.mrp - a.price) / a.mrp);
      if (sort === "New Arrivals") return Number(b.newArrival) - Number(a.newArrival);
      return Number(b.popular) - Number(a.popular);
    });
  }, [DEMO_PRODUCTS, products, search, condition, category, brand, availability, maxPrice, sort, showAllCatalogue]);

  const cartItems = useMemo(
    () => Object.entries(cart)
      .map(([id, qty]) => ({ product: products.find((p) => p.id === id), qty }))
      .filter((item): item is { product: Product; qty: number } => Boolean(item.product) && item.qty > 0),
    [cart, products]
  );

  const cartCount = cartItems.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = cartItems.reduce((sum, item) => sum + item.product.price * item.qty, 0);
  const mrpSubtotal = cartItems.reduce((sum, item) => sum + item.product.mrp * item.qty, 0);
  const delivery = cartItems.length === 0 ? 0 : subtotal >= 499 ? 0 : 40;
  const needsRx = cartItems.some((item) => item.product.rx);
  const payable = subtotal + delivery;

  const suggestions = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return [];
    return products.filter((p) =>
      [p.name, p.brand, p.category, p.condition].join(" ").toLowerCase().includes(needle)
    ).slice(0, 6);
  }, [search, products]);

  const updateQuantity = (product: Product, delta: number) => {
    if (!product.available) {
      setToast("This item is currently unavailable.");
      return;
    }
    setCart((current) => {
      const next = { ...current };
      const quantity = (next[product.id] || 0) + delta;
      if (quantity <= 0) delete next[product.id];
      else next[product.id] = quantity;
      return next;
    });
  };

  const addToCart = (product: Product) => {
    if (!product.available) {
      setToast("This item is currently unavailable.");
      return;
    }
    updateQuantity(product, 1);
    setToast(`${product.name} added to cart`);
  };

  const clearFilters = () => {
    setSearch("");
    setCondition("All");
    setCategory("All");
    setBrand("All");
    setAvailability("All");
    setMaxPrice(2000);
    setSort("Popularity");
    setShowAllCatalogue(false);
  };

  const handlePrescription = (file?: File) => {
    setPrescriptionError("");
    if (!file) return;
    const validType = ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type);
    if (!validType) {
      setPrescriptionError("Upload a JPG, PNG, WEBP, or PDF prescription.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPrescriptionError("The prescription must be smaller than 5 MB.");
      return;
    }
    if (prescriptionUrl) URL.revokeObjectURL(prescriptionUrl);
    setPrescriptionName(file.name);
    setPrescriptionUrl(file.type === "application/pdf" ? "" : URL.createObjectURL(file));
  };

  const removePrescription = () => {
    if (prescriptionUrl) URL.revokeObjectURL(prescriptionUrl);
    setPrescriptionName("");
    setPrescriptionUrl("");
    setPrescriptionError("");
  };

  const placeDemoOrder = async (event: FormEvent) => {
    event.preventDefault();
    if (placingOrder) return;
    if (needsRx && !prescriptionName) {
      setPrescriptionError("Prescription-required medicines need a prescription file before demo order creation.");
      setCheckoutStep(2);
      return;
    }
    if (!token) {
      setToast("Sign in to save your medicine order to your health dashboard.");
      navigate("/login?next=/order-medicine");
      return;
    }
    setPlacingOrder(true);
    try {
      const savedOrder = await api.createMedicineOrder(token, cartItems.map(({ product, qty }) => ({
        product_id: product.id,
        name: product.name,
        brand: product.brand,
        quantity: qty,
        unit_price: product.price,
        image: product.image.toLowerCase().endsWith(".png") ? product.image : null,
      })), delivery);
      setOrders((current) => [toOrderSummary(savedOrder), ...current]);
      setCart({});
      setCheckoutStep(4);
    } catch (err) {
      setPrescriptionError(err instanceof Error ? err.message : "Could not save your order.");
    } finally {
      setPlacingOrder(false);
    }
  };

  const renderFilters = () => (
    <div className="medicine-filter-content">
      <div className="medicine-filter-head">
        <strong>Filters</strong>
        <button type="button" onClick={clearFilters}>Clear all</button>
      </div>
      <label>
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option>All</option>
          {PRODUCT_CATEGORIES.map(([name]) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>
        Brand
        <select value={brand} onChange={(e) => setBrand(e.target.value)}>
          {brands.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>
        Availability
        <select value={availability} onChange={(e) => setAvailability(e.target.value)}>
          <option>All</option>
          <option>In stock</option>
        </select>
      </label>
      <label>
        Maximum price: {money(maxPrice)}
        <input type="range" min="50" max="2000" step="50" value={maxPrice} onChange={(e) => setMaxPrice(Number(e.target.value))} />
      </label>
    </div>
  );

  const renderProductCard = (product: Product) => {
    const discount = Math.max(0, Math.round((1 - product.price / product.mrp) * 100));
    const quantity = cart[product.id] || 0;
    const popularImage = isDefaultPopularView ? POPULAR_CARD_IMAGES[product.id] : undefined;
    return (
      <article className="medicine-product-card" key={product.id}>
        <button className="medicine-product-image" type="button" onClick={() => setDetails(product)} aria-label={`View ${product.name}`}>
          {discount > 0 && <span className="medicine-offer">{discount}% off</span>}
          {product.rx && <span className="medicine-rx">Rx</span>}
          <ProductImage product={popularImage ? { ...product, image: popularImage } : product} />
        </button>
        <div className="medicine-product-body">
          <button type="button" className="medicine-product-name" onClick={() => setDetails(product)}>{product.name}</button>
          <div className="medicine-brand">{product.brand} · {product.pack}</div>
          <div className={`medicine-stock ${product.available ? "" : "unavailable"}`}>
            {product.available ? "In stock" : "Currently unavailable"}
          </div>
          {!product.isDemo && <div className="medicine-live-tag">ClickDoc inventory</div>}
          <div className="medicine-product-bottom">
            <div>
              <strong>{money(product.price)}</strong>
              {product.mrp > product.price && <del>{money(product.mrp)}</del>}
            </div>
            {quantity === 0 ? (
              <button type="button" className="medicine-add" disabled={!product.available} onClick={() => addToCart(product)}>
                {product.available ? "Add" : "Unavailable"}
              </button>
            ) : (
              <div className="medicine-qty">
                <button type="button" onClick={() => updateQuantity(product, -1)}>−</button>
                <span>{quantity}</span>
                <button type="button" onClick={() => updateQuantity(product, 1)}>+</button>
              </div>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="medicine-page">
      <PublicHeader />

      {toast && <div className="medicine-toast" role="status">{toast}</div>}

      <section className="medicine-hero">
        <div className="medicine-hero-copy">
          <span className="medicine-hero-eyebrow">TRUSTED HEALTHCARE, DELIVERED</span>
          <h1>Your health,<br /><em>delivered to your doorstep.</em></h1>
          <p>Order genuine healthcare essentials and medicines with convenient home delivery through ClickDoc.</p>
          <div className="medicine-search-wrap">
            <div className="medicine-search">
              <span aria-hidden>⌕</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search medicines, brands or conditions"
                aria-label="Search medicines"
              />
              {search && <button type="button" onClick={() => setSearch("")} aria-label="Clear search">×</button>}
              <button type="button" className="medicine-search-button" onClick={() => document.getElementById("medicine-catalog")?.scrollIntoView({ behavior: "smooth" })}>Search</button>
            </div>
            {search && suggestions.length > 0 && (
              <div className="medicine-suggestions">
                {suggestions.map((item) => (
                  <button type="button" key={item.id} onClick={() => { setSearch(item.name); setDetails(item); }}>
                    <span>{item.icon}</span>
                    <span><strong>{item.name}</strong><small>{item.brand} · {item.category}</small></span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="medicine-location"><span>📍</span><button type="button">Delivering to Delhi <b>⌄</b></button></div>
        </div>
        <div className="medicine-hero-art" aria-hidden>
          <span className="medicine-art-circle" />
          <span className="medicine-art-bag">🛍️</span>
          <span className="medicine-art-box">📦</span>
          <span className="medicine-art-heart">＋</span>
          <div className="medicine-art-copy"><strong>Genuine</strong><span>healthcare products</span></div>
        </div>
      </section>

      <main className="medicine-main">
        <section className="medicine-trust-strip">
          <div><span>✓</span><p><strong>Genuine products</strong><small>From trusted sources</small></p></div>
          <div><span>🚚</span><p><strong>Fast delivery</strong><small>Across major cities</small></p></div>
          <div><span>🔒</span><p><strong>Safe & secure</strong><small>Protected ordering</small></p></div>
          <div><span>↩</span><p><strong>Easy support</strong><small>Order assistance</small></p></div>
        </section>

        <section className="medicine-section">
          <div className="medicine-section-head">
            <div><span className="medicine-kicker">FIND WHAT YOU NEED</span><h2>Shop by health condition</h2></div>
            <button type="button" onClick={() => { clearFilters(); setShowAllCatalogue(true); document.getElementById("medicine-catalog")?.scrollIntoView({ behavior: "smooth" }); }}>View all</button>
          </div>
          <div className="medicine-health-grid">
            {HEALTH_CATEGORIES.map((item) => (
              <button
                type="button"
                key={item.name}
                className={`medicine-health-card ${condition === item.name ? "active" : ""}`}
                style={{ background: item.color }}
                onClick={() => { setCondition(condition === item.name ? "All" : item.name); document.getElementById("medicine-catalog")?.scrollIntoView({ behavior: "smooth" }); }}
              >
                <span className="medicine-health-icon">{item.icon}</span>
                <strong>{item.name}</strong>
                <small>{item.description}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="medicine-section medicine-category-section">
          <div className="medicine-section-head">
            <div><span className="medicine-kicker">EXPLORE THE STORE</span><h2>Shop by category</h2></div>
          </div>
          <div className="medicine-category-row">
            {PRODUCT_CATEGORIES.map(([name, icon]) => (
              <button type="button" key={name} className={category === name ? "active" : ""} onClick={() => { setCategory(category === name ? "All" : name); document.getElementById("medicine-catalog")?.scrollIntoView({ behavior: "smooth" }); }}>
                <span>{icon}</span>
                <strong>{name}</strong>
              </button>
            ))}
          </div>
        </section>

        <section className="medicine-catalog-layout" id="medicine-catalog">
          <aside className="medicine-filter-sidebar">{renderFilters()}</aside>
          <div className="medicine-catalog">
            <div className="medicine-catalog-toolbar">
              <div>
                <span className="medicine-kicker">CURATED FOR YOU</span>
                <h2>{search ? `Results for "${search}"` : condition !== "All" ? condition : showAllCatalogue ? "All medicines" : "Popular medicines"}</h2>
                <p>{loading ? "Loading live inventory…" : `${filtered.length} products found`}</p>
              </div>
              <div className="medicine-toolbar-actions">
                <button type="button" className="medicine-mobile-filter" onClick={() => setFiltersOpen(true)}>Filters</button>
                {!showAllCatalogue && !search && condition === "All" && category === "All" && (
                  <button type="button" className="medicine-view-all" onClick={() => setShowAllCatalogue(true)}>View All</button>
                )}
                <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort products">
                  <option>Popularity</option>
                  <option>Price: Low to High</option>
                  <option>Price: High to Low</option>
                  <option>New Arrivals</option>
                  <option>Discount</option>
                </select>
              </div>
            </div>
            {filtered.length === 0 ? (
              <div className="medicine-empty">
                <span>⌕</span><h3>No matching products</h3>
                <p>Try another medicine name or clear your filters.</p>
                <button type="button" className="medicine-primary" onClick={clearFilters}>Clear search</button>
              </div>
            ) : (
              <div className="medicine-product-grid">{filtered.map(renderProductCard)}</div>
            )}
          </div>
        </section>

        <section className="medicine-consult-banner">
          <div className="medicine-consult-icon">👩‍⚕️</div>
          <div><span>NOT SURE WHAT YOU NEED?</span><h2>Get expert guidance before choosing medicines.</h2></div>
          <a href="/login?next=/assistant" className="medicine-primary">Consult a doctor</a>
        </section>

        <section className="medicine-info-grid">
          <div className="medicine-info-card blue"><span>🚚</span><div><small>HOME DELIVERY</small><h3>Healthcare at your doorstep</h3><p>Reliable delivery with clear order updates.</p></div></div>
          <div className="medicine-info-card teal"><span>📘</span><div><small>KNOW YOUR MEDICINES</small><h3>Clear, verified product information</h3><p>Review pack details and availability before ordering.</p></div></div>
        </section>

        <section className="medicine-section medicine-testimonials">
          <span className="medicine-kicker">CLICKDOC COMMUNITY</span>
          <h2>Trusted for simpler healthcare</h2>
          <div className="medicine-testimonial-grid">
            {[
              ["A", "Ananya Sharma", "The product search and delivery flow felt clear and easy to use."],
              ["R", "Rahul Mehta", "I liked seeing the order summary and prescription requirements upfront."],
              ["P", "Priya Nair", "The category filters made finding daily healthcare essentials much quicker."],
            ].map(([initial, name, quote]) => (
              <article key={name}><div className="medicine-stars">★★★★★</div><p>“{quote}”</p><strong><span>{initial}</span>{name}</strong></article>
            ))}
          </div>
        </section>
      </main>

      <footer className="medicine-footer">
        <div><strong className="medicine-footer-brand">ClickDoc</strong><p>Healthcare, made simpler.</p></div>
        <div><h4>Shop</h4><button type="button" onClick={() => setSearch("")}>Medicines</button><button type="button" onClick={() => setOrdersOpen(true)}>My Orders</button></div>
        <div><h4>Care</h4><a href="/find-doctors">Find Doctors</a><a href="/video-consult">Video Consultation</a></div>
        <div><h4>Support</h4><button type="button">FAQs</button><button type="button">Contact Us</button></div>
      </footer>

      {cartOpen && (
        <div className="medicine-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setCartOpen(false); }}>
          <aside className="medicine-cart-drawer">
            <header><div><span>YOUR CART</span><h2>{cartCount} {cartCount === 1 ? "item" : "items"}</h2></div><button type="button" onClick={() => setCartOpen(false)}>×</button></header>
            {cartItems.length === 0 ? (
              <div className="medicine-cart-empty"><span>🛒</span><h3>Your cart is empty</h3><p>Add healthcare essentials to get started.</p><button type="button" className="medicine-primary" onClick={() => setCartOpen(false)}>Continue shopping</button></div>
            ) : (
              <>
                <div className="medicine-cart-list">
                  {cartItems.map(({ product, qty }) => (
                    <div className="medicine-cart-item" key={product.id}>
                      <span className="medicine-cart-icon">{product.icon}</span>
                      <div><strong>{product.name}</strong><small>{product.pack}</small><b>{money(product.price)}</b></div>
                      <div className="medicine-qty"><button type="button" onClick={() => updateQuantity(product, -1)}>−</button><span>{qty}</span><button type="button" onClick={() => updateQuantity(product, 1)}>+</button></div>
                    </div>
                  ))}
                </div>
                {needsRx && (
                  <div className="medicine-rx-panel">
                    <strong>Prescription required</strong>
                    <p>Upload a valid prescription for the prescription-required item.</p>
                    {prescriptionName ? (
                      <div className="medicine-rx-file"><span>📄 {prescriptionName}</span><button type="button" onClick={removePrescription}>Remove</button></div>
                    ) : (
                      <label className="medicine-rx-upload">Choose prescription file<input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e) => handlePrescription(e.target.files?.[0])} /></label>
                    )}
                    {prescriptionError && <small className="medicine-error">{prescriptionError}</small>}
                  </div>
                )}
                <div className="medicine-cart-summary">
                  <div><span>MRP total</span><del>{money(mrpSubtotal)}</del></div>
                  <div><span>Product savings</span><b>−{money(mrpSubtotal - subtotal)}</b></div>
                  <div><span>Delivery</span><b>{delivery === 0 ? "FREE" : money(delivery)}</b></div>
                  <div className="medicine-payable"><strong>Amount payable</strong><strong>{money(payable)}</strong></div>
                  <button type="button" className="medicine-primary" onClick={() => { setCartOpen(false); setCheckoutOpen(true); setCheckoutStep(1); }}>Proceed to checkout</button>
                  <button type="button" className="medicine-secondary" onClick={() => setCartOpen(false)}>Continue shopping</button>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {details && (
        <div className="medicine-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setDetails(null); }}>
          <div className="medicine-details-modal">
            <button type="button" className="medicine-modal-close" onClick={() => setDetails(null)}>×</button>
            <div className="medicine-details-art">
              <ProductImage product={details} className="details-image" />
              {details.rx && <small>Prescription required</small>}
            </div>
            <div className="medicine-details-copy">
              <span className="medicine-kicker">{details.category}</span>
              <h2>{details.name}</h2>
              <p className="medicine-brand">{details.brand} · {details.pack}</p>
              <p>{details.description}</p>
              {details.rx && <div className="medicine-alert">A valid prescription is required before this product can be processed.</div>}
              <div className="medicine-details-price"><strong>{money(details.price)}</strong>{details.mrp > details.price && <del>{money(details.mrp)}</del>}</div>
              <h4>Usage information</h4>
              <p className="medicine-muted">{details.usage}</p>
              <button type="button" className="medicine-primary" disabled={!details.available} onClick={() => { addToCart(details); setDetails(null); setCartOpen(true); }}>
                {details.available ? "Add to cart" : "Currently unavailable"}
              </button>
            </div>
          </div>
        </div>
      )}

      {filtersOpen && (
        <div className="medicine-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setFiltersOpen(false); }}>
          <aside className="medicine-mobile-drawer"><header><h2>Filters</h2><button type="button" onClick={() => setFiltersOpen(false)}>×</button></header>{renderFilters()}<button type="button" className="medicine-primary" onClick={() => setFiltersOpen(false)}>Show {filtered.length} products</button></aside>
        </div>
      )}

      {checkoutOpen && (
        <div className="medicine-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setCheckoutOpen(false); }}>
          <div className="medicine-checkout-modal">
            <button type="button" className="medicine-modal-close" onClick={() => setCheckoutOpen(false)}>×</button>
            {checkoutStep !== 4 && (
              <div className="medicine-checkout-progress">
                {[["Address", 1], ["Summary", 2], ["Payment", 3]].map(([label, step]) => (
                  <button type="button" key={String(label)} className={checkoutStep === step ? "active" : checkoutStep > Number(step) ? "done" : ""} onClick={() => setCheckoutStep(Number(step))}>
                    <span>{checkoutStep > Number(step) ? "✓" : step}</span>{label}
                  </button>
                ))}
              </div>
            )}
            {checkoutStep === 1 && (
              <form onSubmit={(e) => { e.preventDefault(); setCheckoutStep(2); }}>
                <h2>Delivery address</h2>
                <div className="medicine-address-grid">
                  <label>Full name<input required name="name" /></label>
                  <label>Phone number<input required name="phone" pattern="[0-9]{10}" /></label>
                  <label>House / Flat<input required name="house" /></label>
                  <label>Street / Area<input required name="street" /></label>
                  <label>City<input required name="city" defaultValue="Delhi" /></label>
                  <label>State<input required name="state" defaultValue="Delhi" /></label>
                  <label>PIN code<input required name="pin" pattern="[0-9]{6}" /></label>
                </div>
                <button type="submit" className="medicine-primary">Continue to summary</button>
              </form>
            )}
            {checkoutStep === 2 && (
              <div>
                <h2>Order summary</h2>
                {needsRx && (
                  <div className="medicine-checkout-rx">
                    <strong>Prescription upload</strong>
                    {prescriptionName ? (
                      <div><span>📄 {prescriptionName}</span><button type="button" onClick={removePrescription}>Remove</button></div>
                    ) : (
                      <label>Upload prescription<input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e) => handlePrescription(e.target.files?.[0])} /></label>
                    )}
                    {prescriptionError && <p className="medicine-error">{prescriptionError}</p>}
                  </div>
                )}
                <div className="medicine-summary-list">{cartItems.map(({ product, qty }) => <div key={product.id}><span>{product.icon} {product.name} × {qty}</span><strong>{money(product.price * qty)}</strong></div>)}</div>
                <div className="medicine-summary-total"><span>Delivery</span><strong>{delivery === 0 ? "FREE" : money(delivery)}</strong></div>
                <div className="medicine-summary-total"><span>Amount payable</span><strong>{money(payable)}</strong></div>
                <button type="button" className="medicine-primary" onClick={() => setCheckoutStep(3)}>Continue to payment</button>
              </div>
            )}
            {checkoutStep === 3 && (
              <form onSubmit={placeDemoOrder}>
                <h2>Payment method</h2>
                <label className="medicine-payment-option"><input type="radio" name="payment" defaultChecked /><span><strong>Cash on Delivery</strong><small>Pay when the demo order is delivered</small></span></label>
                <p className="medicine-muted">No online payment is connected. This demo does not collect or process payments.</p>
                <button type="submit" className="medicine-primary" disabled={placingOrder}>{placingOrder ? "Saving order…" : `Place demo order · ${money(payable)}`}</button>
              </form>
            )}
            {checkoutStep === 4 && (
              <div className="medicine-order-success">
                <span>✓</span><h2>Demo order placed</h2><p>Your order has been added to My Orders.</p>
                <button type="button" className="medicine-primary" onClick={() => { setCheckoutOpen(false); setCheckoutStep(1); setOrdersOpen(true); }}>View order</button>
                <button type="button" className="medicine-secondary" onClick={() => { setCheckoutOpen(false); setCheckoutStep(1); }}>Continue shopping</button>
              </div>
            )}
          </div>
        </div>
      )}

      {ordersOpen && (
        <div className="medicine-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setOrdersOpen(false); }}>
          <aside className="medicine-orders-drawer">
            <header><div><span>DEMO ACCOUNT</span><h2>My Orders</h2></div><button type="button" onClick={() => setOrdersOpen(false)}>×</button></header>
            {orders.length === 0 ? (
              <div className="medicine-cart-empty"><span>📦</span><h3>No demo orders yet</h3><p>Completed demo checkouts will appear here.</p></div>
            ) : orders.map((order) => (
              <article className="medicine-order-card" key={order.id}>
                <div><span>Order ID</span><strong>{order.id}</strong></div>
                <div><span>Placed</span><strong>{order.date}</strong></div>
                <div><span>Items</span><strong>{order.items}</strong></div>
                <div><span>Total</span><strong>{money(order.amount)}</strong></div>
                <span className="medicine-order-status">{order.status}</span>
              </article>
            ))}
          </aside>
        </div>
      )}
    </div>
  );
}
