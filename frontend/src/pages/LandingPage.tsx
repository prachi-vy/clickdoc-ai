import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PublicHeader from "../components/PublicHeader";
import Card from "../components/ui/Card";
import Avatar from "../components/ui/Avatar";

const CITIES = [
  "Delhi",
  "Mumbai",
  "Bangalore",
  "Chennai",
  "Hyderabad",
  "Pune",
  "Kolkata",
  "Ahmedabad",
  "Jaipur",
  "Lucknow",
];

const POPULAR = [
  "Dermatologist",
  "Pediatrician",
  "Gynecologist",
  "General Physician",
  "ENT Specialist",
  "Orthopedic",
  "Cardiologist",
];

export default function LandingPage() {
  const navigate = useNavigate();
  const [city, setCity] = useState("Delhi");
  const [query, setQuery] = useState("");

  const search = (e?: FormEvent, spec?: string) => {
    e?.preventDefault();
    const params = new URLSearchParams({ city });
    const q = spec || query.trim();
    if (q) params.set("q", q);
    navigate(`/find-doctors?${params.toString()}`);
  };

  return (
    <div className="landing">
      <PublicHeader />

      <section className="landing-hero">
        <div className="landing-art" aria-hidden="true">
          <span className="art-sun" />
          <span className="art-heart" />
          <span className="art-pill" />
          <span className="art-building" />
          <span className="art-cycle" />
        </div>
        <div className="landing-hero-copy">
          <h1>Your healthcare, simplified with AI.</h1>
          <p className="tagline">Describe symptoms, find specialists, and book appointments — all in one place.</p>
          <form className="landing-search" onSubmit={(e) => search(e)}>
            <label className="landing-search-city">
              <span className="pin" />
              <select value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="landing-search-q">
              <span className="mag" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search doctors, clinics, specialists, etc."
              />
            </label>
            <button className="btn" type="submit">
              Search
            </button>
          </form>
          <div style={{ marginTop: 14, display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <Link to="/login?next=/assistant" className="btn">Talk to ClickDoc AI</Link>
            <Link to="/find-doctors" className="btn secondary">Find a Doctor</Link>
            <Link to="/appointments" className="btn secondary">My Appointments</Link>
          </div>

          <div className="landing-popular" style={{ marginTop: 14 }}>
            <span>Popular searches:</span>
            {POPULAR.map((item) => (
              <button key={item} type="button" onClick={() => search(undefined, item)}>
                {item}
              </button>
            ))}
          </div>
        </div>
        <svg className="landing-wave" viewBox="0 0 1440 90" preserveAspectRatio="none">
          <path fill="#134e52" d="M0,40 C240,90 480,0 720,30 C960,60 1200,10 1440,40 L1440,90 L0,90 Z" />
        </svg>
      </section>

      <section className="landing-services">
        <Link to="/login?next=/assistant" className="service-item">
          <span>💬</span>
          Consult with a doctor
        </Link>
        <Link to="/login?next=/assistant" className="service-item">
          <span>🛒</span>
          Order Medicines
        </Link>
        <Link to="/appointments" className="service-item">
          <span>🗂️</span>
          View medical records
        </Link>
        <Link to="/find-doctors" className="service-item">
          <span>🧪</span>
          Book test
        </Link>
        <Link to="/video-consult" className="service-item">
          <span>📖</span>
          Video consult
        </Link>
      </section>

      <section className="landing-promo">
        <div className="promo-card">
          <div className="promo-photo" aria-hidden="true">
            👩‍⚕️
          </div>
          <div>
            <h3>Book appointment with an expert doctor</h3>
            <Link to="/find-doctors" className="btn">
              Know more
            </Link>
          </div>
        </div>
      </section>

      {/* NEW: Testimonials */}
      <section className="testimonials container">
        <h2>What our users say</h2>
        <p className="muted">Trusted by patients for quick, simple and reliable healthcare guidance.</p>
        <div className="testimonials-grid">
          {[
            { name: "Demo Patient", quote: "ClickDoc helped me find the right specialist quickly — saved me time and worry.", role: "Patient", rating: 5 },
            { name: "Test User", quote: "The AI assistant gives clear next steps and the booking flow is seamless.", role: "Verified user", rating: 4 },
            { name: "Sample Patient", quote: "Easy to search doctors nearby and manage appointments from one place.", role: "Patient", rating: 5 },
          ].map((t, i) => (
            <Card key={i} className="testimonial-card">
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <Avatar name={t.name} />
                <div>
                  <strong>{t.name}</strong>
                  <div className="muted small">{t.role}</div>
                </div>
              </div>
              <p style={{ marginTop: 12 }}>{t.quote}</p>
              <div className="rating muted">{Array.from({ length: t.rating }).map((_, k) => "★")} </div>
            </Card>
          ))}
        </div>
      </section>

      {/* NEW: Why ClickDoc */}
      <section className="why container">
        <h2>Healthcare, simplified.</h2>
        <p className="muted">A single platform to help you understand symptoms, find doctors, and manage care.</p>
        <div className="features-grid">
          {[
            { title: "AI-Powered Guidance", desc: "Understand symptoms and get guidance toward relevant specialties.", icon: "🤖" },
            { title: "Find the Right Doctor", desc: "Discover doctors based on specialty and location.", icon: "🩺" },
            { title: "Easy Appointments", desc: "Book and manage appointments in one place.", icon: "📅" },
            { title: "Secure Experience", desc: "Your data and health history stay secure and organized.", icon: "🔒" },
          ].map((f, i) => (
            <div key={i} className="feature-card">
              <div className="feature-icon">{f.icon}</div>
              <h4>{f.title}</h4>
              <p className="muted">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* NEW: How it works */}
      <section className="how container">
        <h3>How ClickDoc works</h3>
        <div className="how-steps">
          <div className="step">
            <div className="step-number">01</div>
            <h5>Tell us how you feel</h5>
            <p className="muted">Describe symptoms in plain language.</p>
          </div>
          <div className="step">
            <div className="step-number">02</div>
            <h5>Find the right specialist</h5>
            <p className="muted">Get suggested specialties and nearby doctors.</p>
          </div>
          <div className="step">
            <div className="step-number">03</div>
            <h5>Book your appointment</h5>
            <p className="muted">Choose a time and confirm — all handled in one flow.</p>
          </div>
        </div>
      </section>

      {/* NEW: AI Assistant Promo */}
      <section className="ai-promo container">
        <div className="ai-card">
          <div>
            <h3>Not sure which specialist you need?</h3>
            <p className="muted">Describe your symptoms and let ClickDoc AI guide you toward the right care. The assistant provides guidance — not medical advice.</p>
            <div style={{ marginTop: 12, display: "flex", gap: 10 }}>
              <Link to="/login?next=/assistant" className="btn">Talk to ClickDoc AI</Link>
              <Link to="/find-doctors" className="btn secondary">Find a Doctor</Link>
            </div>
          </div>
          <div className="ai-visual" aria-hidden>🤖</div>
        </div>
      </section>

      {/* NEW: Services */}
      <section className="services container">
        <h3>Everything you need for your healthcare journey</h3>
        <div className="services-grid">
          {[
            { title: "Find a Doctor", to: "/find-doctors", icon: "🩺" },
            { title: "AI Assistant", to: "/assistant", icon: "🤖" },
            { title: "Appointments", to: "/appointments", icon: "📅" },
            { title: "Medical Records", to: "/appointments", icon: "🗂️" },
            { title: "Medicines", to: "/order-medicine", icon: "💊" },
            { title: "Video Consultation", to: "/video-consult", icon: "🎥" },
          ].map((s, i) => (
            <Link key={i} to={s.to} className="service-card">
              <div className="service-icon">{s.icon}</div>
              <div>{s.title}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* NEW: Articles */}
      <section className="articles container">
        <h3>Health Articles</h3>
        <div className="articles-grid">
          {[1, 2, 3].map((n) => (
            <Card key={n} className="article-card">
              <div className="article-image" aria-hidden />
              <div>
                <div className="muted small">Health</div>
                <h4>Understanding common symptoms</h4>
                <p className="muted">Short summary describing the article and why it's helpful for patients.</p>
                <div style={{ marginTop: 8 }}><Link to="#">Read more</Link></div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* NEW: Final CTA */}
      <section className="final-cta container">
        <div className="cta-card">
          <div>
            <h2>Your healthcare journey starts here.</h2>
            <p className="muted">Find doctors, understand your symptoms and manage appointments — all in one place.</p>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <Link to="/find-doctors" className="btn">Find a Doctor</Link>
            <Link to="/login?next=/assistant" className="btn secondary">Talk to ClickDoc AI</Link>
          </div>
        </div>
      </section>

      {/* NEW: Footer */}
      <footer className="site-footer">
        <div className="container footer-grid">
          <div>
            <strong>ClickDoc</strong>
            <div className="muted small">Demo healthcare platform</div>
          </div>
          <div>
            <h4>Product</h4>
            <ul>
              <li><Link to="/find-doctors">Find Doctors</Link></li>
              <li><Link to="/assistant">AI Assistant</Link></li>
              <li><Link to="/appointments">Appointments</Link></li>
            </ul>
          </div>
          <div>
            <h4>For Patients</h4>
            <ul>
              <li><Link to="/order-medicine">Medicines</Link></li>
              <li><Link to="/video-consult">Video Consult</Link></li>
            </ul>
          </div>
          <div>
            <h4>Company</h4>
            <ul>
              <li><a href="#">Privacy</a></li>
              <li><a href="#">Terms</a></li>
            </ul>
          </div>
        </div>
        <div className="container" style={{ marginTop: 20, borderTop: "1px solid #eef4f6", paddingTop: 12 }}>
          <div className="muted small">© {new Date().getFullYear()} ClickDoc — Demo. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
}
