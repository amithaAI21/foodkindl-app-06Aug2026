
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
  const [selectedRestaurant, setSelectedRestaurant] = useState(null);

  useEffect(() => {
    let active = true;

    async function loadRestaurants() {
      try {
        setLoading(true);
        setError("");

        const response = await api.get("/discover-partners/", {
          params: search.trim()
            ? { search: search.trim() }
            : {}
        });

        const data = response?.data?.results ?? response?.data ?? [];

        if (active) {
          setRestaurants(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error("Partner restaurant loading failed:", err);

        if (active) {
          setError(
            err?.response?.data?.detail ||
            "Unable to load partner restaurants. Please try again."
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
  }, [search]);

  function formatTime(time) {
  if (!time) return "Not specified";

  const parts = String(time).split(":");
  const hours = Number(parts[0]);
  const minutes = parts[1] || "00";

  if (!Number.isInteger(hours) || hours < 0 || hours > 23) {
    return time;
  }

  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 || 12;

  return `${displayHour}:${minutes} ${period}`;
}
  
if (selectedRestaurant) {
  const restaurant = selectedRestaurant;

  const galleryImages = [
    ...(restaurant.image_url
      ? [{ image_url: restaurant.image_url, caption: "Restaurant" }]
      : []),
    ...(Array.isArray(restaurant.images) ? restaurant.images : [])
  ].filter((image, index, array) =>
    image.image_url &&
    array.findIndex(item => item.image_url === image.image_url) === index
  );

  const hasLocation =
  restaurant.latitude != null &&
  restaurant.longitude != null;

const mapUrl = hasLocation
  ? `https://www.google.com/maps/dir/?api=1&destination=${restaurant.latitude},${restaurant.longitude}&travelmode=driving`
  : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      [
        restaurant.name,
        restaurant.address,
        restaurant.locality,
        restaurant.city
      ].filter(Boolean).join(", ")
    )}&travelmode=driving`;

  return (
    <section className="fkd-partner-directory fkd-restaurant-profile">

      <div className="fkd-directory-header">
        <button
          type="button"
          onClick={() => setSelectedRestaurant(null)}
        >
          <ArrowLeft size={17} />
          Back to Restaurants
        </button>

        <h2>{restaurant.name}</h2>
        <p>{restaurant.cuisine || restaurant.restaurant_type || "Restaurant"}</p>
      </div>

      {/* Restaurant image gallery */}
      {galleryImages.length > 0 ? (
        <div className="fkd-restaurant-gallery">
          {galleryImages.map((image, index) => (
            <div key={image.id || index}>
              <img
                src={image.image_url}
                alt={image.caption || restaurant.name}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="fkd-directory-image">
          <Utensils size={40} />
          <p>No restaurant photos available</p>
        </div>
      )}

      <div className="fkd-restaurant-profile-content">

        <h3>About the Restaurant</h3>
        <p>
          {restaurant.description || "Restaurant information coming soon."}
        </p>

        <div className="fkd-restaurant-info">
          <p>
            <strong>Cuisine:</strong> {restaurant.cuisine || "Not specified"}
          </p>

          <p>
            <strong>Restaurant type:</strong>{" "}
            {restaurant.restaurant_type || "Not specified"}
          </p>

          <p>
            <strong>Rating:</strong>{" "}
            {restaurant.rating || "Not available"}
          </p>

          <p>
            <strong>Average cost for two:</strong>{" "}
            {restaurant.average_cost_for_two
              ? `₹${restaurant.average_cost_for_two}`
              : "Not available"}
          </p>

          <p>
            <strong>Opening time:</strong>{" "}
            {formatTime(restaurant.opening_time)}
            </p>

            <p>
            <strong>Closing time:</strong>{" "}
            {formatTime(restaurant.closing_time)}
            </p>

          <p>
            <strong>Phone:</strong>{" "}
            {restaurant.phone_number || "Not available"}
          </p>

          <p>
            <strong>Website:</strong>{" "}
            {restaurant.website ? (
              <a href={restaurant.website} target="_blank" rel="noreferrer">
                Visit website
              </a>
            ) : "Not available"}
          </p>
        </div>

        <h3>
          <MapPin size={19} /> Restaurant Location
        </h3>

        <p>
          {[
            restaurant.address,
            restaurant.locality,
            restaurant.city,
            restaurant.pincode
          ].filter(Boolean).join(", ") || "Address not available"}
        </p>

        {hasLocation && (
          <div className="fkd-restaurant-map">
            <iframe
              title={`${restaurant.name} location`}
              src={`https://maps.google.com/maps?q=${restaurant.latitude},${restaurant.longitude}&z=15&output=embed`}
              width="100%"
              height="320"
              style={{ border: 0, borderRadius: "12px" }}
              loading="lazy"
              allowFullScreen
            />
          </div>
        )}

        <a
          href={mapUrl}
          target="_blank"
          rel="noreferrer"
          className="fkd-map-directions"
        >
          <MapPin size={17} />
          Get Directions
        </a>

        <div className="fkd-directory-offer">
          Quick reservation for Foodkindl Members.
        </div>

        {restaurant.accepts_foodkindl_booking && (
          <span className="fkd-directory-booking">
            Table booking available
          </span>
        )}

      </div>
    </section>
  );
}

function getRestaurantCardImage(restaurant) {
  // First use the main restaurant image
  if (restaurant.image_url) {
    return restaurant.image_url;
  }

  // Otherwise use the first uploaded gallery image
  if (Array.isArray(restaurant.images)) {
    const firstImage = restaurant.images.find(
      (image) => image?.image_url
    );

    if (firstImage) {
      return firstImage.image_url;
    }
  }

  return "";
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
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {loading ? (
        <p className="fkd-directory-message">
          Loading partner restaurants...
        </p>
      ) : error ? (
        <p className="fkd-directory-message">{error}</p>
      ) : restaurants.length === 0 ? (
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
          {restaurants.map((restaurant) => (
            <article
              className="fkd-directory-card"
              key={restaurant.id}
            >
              <div className="fkd-directory-image">
                {getRestaurantCardImage(restaurant) ? (
                    <img
                    src={getRestaurantCardImage(restaurant)}
                    alt={restaurant.name || "Restaurant"}
                    loading="lazy"
                    onError={(event) => {
                        event.currentTarget.style.display = "none";
                        event.currentTarget.parentElement
                        .querySelector(".fkd-card-image-fallback")
                        .style.display = "flex";
                    }}
                    />
                ) : null}

                <div
                    className="fkd-card-image-fallback"
                    style={{
                    display: getRestaurantCardImage(restaurant) ? "none" : "flex"
                    }}
                >
                    <Utensils size={35} />
                </div>
                </div>

              <div className="fkd-directory-card-body">
                <h3>{restaurant.name}</h3>

                {restaurant.cuisine && (
                  <p>{restaurant.cuisine}</p>
                )}

                {(restaurant.address || restaurant.locality || restaurant.city) && (
                  <div className="fkd-directory-detail">
                    <MapPin size={14} />
                    <span>
                      {[
                        restaurant.address,
                        restaurant.locality,
                        restaurant.city
                      ].filter(Boolean).join(", ")}
                    </span>
                  </div>
                )}

                {restaurant.phone_number && (
                  <div className="fkd-directory-detail">
                    <Phone size={14} />
                    <span>{restaurant.phone_number}</span>
                  </div>
                )}

                

                {restaurant.accepts_foodkindl_booking && (
                  <span className="fkd-directory-booking">
                    Table booking available
                  </span>
                )}

                <button
                    type="button"
                    onClick={() => setSelectedRestaurant(restaurant)}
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
