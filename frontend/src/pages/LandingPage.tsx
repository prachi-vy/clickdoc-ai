import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PublicHeader from "../components/PublicHeader";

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
          <h1>Your home for health</h1>
          <p>Find and Book</p>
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
          <div className="landing-popular">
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
    </div>
  );
}
