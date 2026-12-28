
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Search,
  MapPin,
  Phone,
  Utensils
} from "lucide-react";

import api from "../api";
import "./PartnerRestaurants.css";

export default function PartnerRestaurants({ onBack }) {
  const [restaurants, setRestaurants] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadRestaurants() {
      try {
        setLoading(true);
        setError("");

        const response = await api.get("/discover-partners/");

        const data =
          response?.data?.results ??
          response?.data ??
          [];

        if (active) {
          setRestaurants(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error(
          "Partner restaurant loading failed:",
          err?.response?.status,
          err?.response?.data || err
        );

        if (active) {
          setError(
            err?.response?.status === 404
              ? "Restaurant discovery API was not found. Please check the backend URL."
              : err?.response?.status === 403
                ? "You do not have permission to view partner restaurants."
                : "Unable to load partner restaurants. Please try again."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadRestaurants();

    return () => {
      active = false;
    };
  }, []);

  const filteredRestaurants = restaurants.filter(restaurant => {
    const searchText = search.trim().toLowerCase();

    if (!searchText) return true;

    return [
      restaurant.restaurant_name,
      restaurant.name,
      restaurant.address,
      restaurant.location,
      restaurant.city,
      restaurant.cuisine
    ].some(value =>
      String(value || "")
        .toLowerCase()
        .includes(searchText)
    );
  });

  function getRestaurantImage(restaurant) {
  const images = restaurant.images;

  let image =
    restaurant.image_url ||
    (Array.isArray(images) && images.length > 0
      ? images[0]
      : null);

  if (image && typeof image === "object") {
    image =
      image.image_url ||
      image.image ||
      image.url ||
      image.file ||
      null;
  }

  if (!image || typeof image !== "string") return "";

  // Handle relative image paths using the existing API configuration.
  if (image.startsWith("/")) {
    const baseURL = api.defaults.baseURL || window.location.origin;
    const backendOrigin = new URL(baseURL, window.location.origin).origin;

    return `${backendOrigin}${image}`;
  }

  return image;
}

  return (
    <section className="fkd-partner-directory">

      <div className="fkd-directory-header">
        <button type="button" onClick={onBack}>
          <ArrowLeft size={17} />
          Back to Dashboard
        </button>

        <h2>Find Partner Restaurants</h2>

        <p>
          Discover FoodKindl partner restaurants, explore their food
          and find your next dining experience.
        </p>
      </div>

      <div className="fkd-directory-search">
        <Search size={18} />

        <input
          type="text"
          placeholder="Search restaurant, cuisine or location..."
          value={search}
          onChange={event => setSearch(event.target.value)}
        />
      </div>

      {loading ? (
        <p className="fkd-directory-message">
          Loading partner restaurants...
        </p>
      ) : error ? (
        <div className="fkd-directory-message" role="alert">
          {error}

          <button
            type="button"
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      ) : filteredRestaurants.length === 0 ? (
        <div className="fkd-directory-empty">
          <Utensils size={32} />

          <h3>No partner restaurants found</h3>

          <p>
            {search
              ? "Try a different restaurant name or location."
              : "Our restaurant partners will appear here."}
          </p>
        </div>
      ) : (
        <div className="fkd-directory-grid">
          {filteredRestaurants.map((restaurant, index) => (
            <article
              className="fkd-directory-card"
              key={
                restaurant.restaurant_id ??
                restaurant.id ??
                index
              }
            >
              <div className="fkd-directory-image">
              {getRestaurantImage(restaurant) ? (
                <img
                  src={getRestaurantImage(restaurant)}
                  alt={restaurant.name || "Partner restaurant"}
                  loading="lazy"
                  onError={(event) => {
                    console.error(
                      "Restaurant image failed:",
                      event.currentTarget.src
                    );
                    event.currentTarget.style.display = "none";
                    event.currentTarget.parentElement.classList.add(
                      "fkd-image-fallback"
                    );
                  }}
                />
              ) : (
                <div className="fkd-image-fallback">
                  <Utensils size={35} />
                </div>
              )}
            </div>

              <div className="fkd-directory-card-body">
                <h3>
                  {restaurant.restaurant_name ||
                    restaurant.name ||
                    "Partner Restaurant"}
                </h3>

                {restaurant.cuisine && (
                  <p>{restaurant.cuisine}</p>
                )}

                {(restaurant.address || restaurant.location) && (
                  <div className="fkd-directory-detail">
                    <MapPin size={14} />

                    <span>
                      {restaurant.address || restaurant.location}
                    </span>
                  </div>
                )}

                {restaurant.phone && (
                  <div className="fkd-directory-detail">
                    <Phone size={14} />

                    <span>{restaurant.phone}</span>
                  </div>
                )}

                <div className="fkd-directory-offer">
                  5% OFF for FoodKindl members
                </div>

                {restaurant.accepts_foodkindl_booking && (
                  <span className="fkd-directory-booking">
                    Table booking available
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => {
                    console.log(
                      "Selected restaurant:",
                      restaurant.restaurant_id ?? restaurant.id
                    );
                  }}
                >
                  Explore Restaurant →
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

    </section>
  );
}
