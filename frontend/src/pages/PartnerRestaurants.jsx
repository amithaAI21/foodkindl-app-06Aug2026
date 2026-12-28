
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  ArrowLeft,
  Search,
  MapPin,
  Phone,
  Utensils,
  Clock,
  Globe,
  Navigation,
  RefreshCw,
  ChefHat,
  Image as ImageIcon,
  Star,
  X,
} from "lucide-react";

import api from "../api";
import "./PartnerRestaurants.css";

// ============================================================
// API ENDPOINTS
// ============================================================

const RESTAURANT_ENDPOINT = "/discover-partners/";

const MENU_ENDPOINT = (restaurantId) =>
  `/partner/restaurants/${restaurantId}/menu/`;

// ============================================================
// RESPONSE HELPERS
// ============================================================

function unwrapArray(payload) {
  if (Array.isArray(payload)) return payload;

  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.menus)) return payload.menus;

  return [];
}

function getErrorMessage(error) {
  return (
    error?.response?.data?.detail ||
    error?.response?.data?.message ||
    error?.message ||
    "Something went wrong. Please try again."
  );
}

// ============================================================
// RESTAURANT HELPERS
// ============================================================

function getRestaurantLocation(restaurant) {
  return [
    restaurant?.address,
    restaurant?.locality,
    restaurant?.city,
    restaurant?.pincode,
  ]
    .filter(Boolean)
    .join(", ");
}

function hasCoordinates(restaurant) {
  const lat = Number(restaurant?.latitude);
  const lng = Number(restaurant?.longitude);

  return (
    restaurant?.latitude !== null &&
    restaurant?.latitude !== undefined &&
    restaurant?.longitude !== null &&
    restaurant?.longitude !== undefined &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

function getRestaurantImage(restaurant) {
  if (restaurant?.image_url) {
    return restaurant.image_url;
  }

  if (Array.isArray(restaurant?.images)) {
    const first = restaurant.images.find(
      (image) => image?.image_url || image?.url
    );

    return first?.image_url || first?.url || "";
  }

  return "";
}

// ============================================================
// MENU HELPERS
// ============================================================

function getMenuImage(item) {
  return (
    item?.image_url ||
    item?.image ||
    item?.photo_url ||
    item?.photo ||
    ""
  );
}

function formatPrice(value) {
  if (value === null || value === undefined || value === "") {
    return "Price not listed";
  }

  const price = Number(value);

  if (!Number.isFinite(price)) {
    return "Price not listed";
  }

  return `₹${price.toLocaleString("en-IN")}`;
}

// ============================================================
// TIME FORMAT
// ============================================================

function formatTime(value) {
  if (!value) return "";

  const parts = String(value).split(":");

  if (parts.length < 2) return value;

  let hour = Number(parts[0]);

  const minute = parts[1];

  const period = hour >= 12 ? "PM" : "AM";

  hour = hour % 12 || 12;

  return `${hour}:${minute} ${period}`;
}

// ============================================================
// MAIN COMPONENT
// ============================================================

export default function PartnerRestaurants({ onBack }) {

  // ----------------------------------------------------------
  // RESTAURANT STATE
  // ----------------------------------------------------------

  const [restaurants, setRestaurants] = useState([]);

  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  // ----------------------------------------------------------
  // SELECTED RESTAURANT
  // ----------------------------------------------------------

  const [selectedRestaurant, setSelectedRestaurant] =
    useState(null);

  // ----------------------------------------------------------
  // MENU STATE
  // ----------------------------------------------------------

  const [menuItems, setMenuItems] = useState([]);

  const [menuLoading, setMenuLoading] = useState(false);

  const [menuError, setMenuError] = useState("");

  const [menuRefreshKey, setMenuRefreshKey] = useState(0);

  // ==========================================================
  // LOAD RESTAURANTS
  // ==========================================================

  const loadRestaurants = useCallback(async () => {

    try {

      setLoading(true);

      setError("");

      console.log(
        "Fetching FoodKindl partner restaurants..."
      );

      const response = await api.get(
        RESTAURANT_ENDPOINT,
        {
          params: search.trim()
            ? { search: search.trim() }
            : {},
        }
      );

      console.log(
        "PARTNER RESTAURANTS RESPONSE:",
        response.data
      );

      const data = unwrapArray(response.data);

      setRestaurants(data);

    } catch (requestError) {

      console.error(
        "PARTNER RESTAURANTS API ERROR:",
        requestError?.response?.data || requestError
      );

      setError(getErrorMessage(requestError));

      setRestaurants([]);

    } finally {

      setLoading(false);

    }

  }, [search]);

  // ==========================================================
  // AUTOMATIC RESTAURANT LOADING
  // ==========================================================

  useEffect(() => {

    loadRestaurants();

  }, [loadRestaurants]);

  // ==========================================================
  // SEARCH FILTER
  // ==========================================================

  const filteredRestaurants = useMemo(() => {

    const query = search.trim().toLowerCase();

    if (!query) {
      return restaurants;
    }

    return restaurants.filter((restaurant) => {

      const searchableFields = [
        restaurant?.name,
        restaurant?.cuisine,
        restaurant?.city,
        restaurant?.locality,
        restaurant?.address,
      ];

      return searchableFields.some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(query)
      );

    });

  }, [restaurants, search]);

  // ==========================================================
  // LOAD SELECTED RESTAURANT MENU
  // ==========================================================

  const loadRestaurantMenu = useCallback(async (restaurant) => {

    const restaurantId = restaurant?.id;

    if (!restaurantId) {

      setMenuItems([]);

      setMenuError("Restaurant ID is missing.");

      return;

    }

    try {

      setMenuLoading(true);

      setMenuError("");

      setMenuItems([]);

      console.log(
        "Loading menu for:",
        restaurant.name
      );

      console.log(
        "Restaurant ID:",
        restaurantId
      );

      const response = await api.get(
        MENU_ENDPOINT(restaurantId)
      );

      console.log(
        "RESTAURANT MENU RESPONSE:",
        response.data
      );

      const menuData = unwrapArray(response.data);

      const availableItems = menuData.filter(
        (item) => item?.is_available !== false
      );

      console.log(
        "AVAILABLE MENU ITEMS:",
        availableItems
      );

      setMenuItems(availableItems);

      if (availableItems.length === 0) {

        setMenuError(
          "This restaurant has not published any available menu items yet."
        );

      }

    } catch (requestError) {

      console.error(
        "RESTAURANT MENU API ERROR:",
        requestError?.response?.data || requestError
      );

      setMenuError(getErrorMessage(requestError));

      setMenuItems([]);

    } finally {

      setMenuLoading(false);

    }

  }, []);

  // ==========================================================
  // AUTOMATIC MENU FETCH + REFRESH
  // ==========================================================

  useEffect(() => {

    if (!selectedRestaurant) return;

    loadRestaurantMenu(selectedRestaurant);

  }, [
    selectedRestaurant,
    menuRefreshKey,
    loadRestaurantMenu,
  ]);

  // ==========================================================
  // OPEN RESTAURANT
  // ==========================================================

  function openRestaurant(restaurant) {

    setMenuItems([]);

    setMenuError("");

    setSelectedRestaurant(restaurant);

  }

  // ==========================================================
  // BACK TO RESTAURANTS
  // ==========================================================

  function backToRestaurants() {

    setSelectedRestaurant(null);

    setMenuItems([]);

    setMenuError("");

  }

  // ==========================================================
  // LOCATION DATA
  // ==========================================================

  const location = selectedRestaurant
    ? getRestaurantLocation(selectedRestaurant)
    : "";

  const mapUrl = selectedRestaurant
    ? hasCoordinates(selectedRestaurant)
      ? `https://www.google.com/maps?q=${selectedRestaurant.latitude},${selectedRestaurant.longitude}&output=embed`
      : `https://www.google.com/maps?q=${encodeURIComponent(
          `${selectedRestaurant.name || ""} ${location}`
        )}&output=embed`
    : "";

  const directionsUrl = selectedRestaurant
    ? hasCoordinates(selectedRestaurant)
      ? `https://www.google.com/maps/dir/?api=1&destination=${selectedRestaurant.latitude},${selectedRestaurant.longitude}`
      : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
          `${selectedRestaurant.name || ""} ${location}`
        )}`
    : "";

  // ==========================================================
  // RESTAURANT DETAIL PAGE
  // ==========================================================

  if (selectedRestaurant) {

    const restaurantImage =
      getRestaurantImage(selectedRestaurant);

    return (

      <main className="pr-page">

        {/* BACK BUTTON */}

        <button
          type="button"
          className="pr-back"
          onClick={backToRestaurants}
        >
          <ArrowLeft size={18} />

          Back to restaurants

        </button>

        {/* RESTAURANT DETAILS */}

        <section className="pr-detail">

          <div className="pr-detail-hero">

            {restaurantImage ? (

              <img
                src={restaurantImage}
                alt={selectedRestaurant.name || "Restaurant"}
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />

            ) : (

              <div className="pr-image-placeholder">

                <Utensils size={42} />

                <span>Restaurant</span>

              </div>

            )}

          </div>

          <div className="pr-detail-content">

            <div className="pr-eyebrow">
              FOODKINDL PARTNER RESTAURANT
            </div>

            <h1>
              {selectedRestaurant.name}
            </h1>

            {selectedRestaurant.cuisine && (

              <p className="pr-cuisine">
                {selectedRestaurant.cuisine}
              </p>

            )}

            {selectedRestaurant.description && (

              <p className="pr-description">
                {selectedRestaurant.description}
              </p>

            )}

            <div className="pr-info-grid">

              {location && (

                <div className="pr-info-item">

                  <MapPin size={18} />

                  <span>{location}</span>

                </div>

              )}

              {selectedRestaurant.phone_number && (

                <a
                  className="pr-info-item"
                  href={`tel:${selectedRestaurant.phone_number}`}
                >

                  <Phone size={18} />

                  <span>
                    {selectedRestaurant.phone_number}
                  </span>

                </a>

              )}

              {selectedRestaurant.opening_time && (

                <div className="pr-info-item">

                  <Clock size={18} />

                  <span>

                    {formatTime(
                      selectedRestaurant.opening_time
                    )}

                    {selectedRestaurant.closing_time
                      ? ` – ${formatTime(
                          selectedRestaurant.closing_time
                        )}`
                      : ""}

                  </span>

                </div>

              )}

              {selectedRestaurant.website && (

                <a
                  className="pr-info-item"
                  href={selectedRestaurant.website}
                  target="_blank"
                  rel="noreferrer"
                >

                  <Globe size={18} />

                  <span>Visit website</span>

                </a>

              )}

              {selectedRestaurant.rating !== null &&
                selectedRestaurant.rating !== undefined && (

                  <div className="pr-info-item">

                    <Star size={18} />

                    <span>
                      {selectedRestaurant.rating}
                    </span>

                  </div>

                )}

            </div>

            {selectedRestaurant.accepts_foodkindl_booking && (

              <div className="pr-booking-label">
                FoodKindl booking partner
              </div>

            )}

          </div>

        </section>

        {/* ==================================================
            RESTAURANT MENU
        ================================================== */}

        <section className="pr-menu-section">

          <div className="pr-section-heading">

            <div>

              <div className="pr-eyebrow">
                EXPLORE THE FOOD
              </div>

              <h2>Restaurant Menu</h2>

              <p>
                Discover dishes offered by this restaurant.
              </p>

            </div>

            <button
              type="button"
              className="pr-refresh"
              disabled={menuLoading}
              onClick={() =>
                setMenuRefreshKey((value) => value + 1)
              }
            >

              <RefreshCw
                size={16}
                className={menuLoading ? "pr-spinning" : ""}
              />

              Refresh

            </button>

          </div>

          {menuLoading ? (

            <div className="pr-empty">

              <RefreshCw
                className="pr-spinning"
                size={25}
              />

              <strong>Loading menu...</strong>

            </div>

          ) : menuError && menuItems.length === 0 ? (

            <div className="pr-empty">

              <ChefHat size={30} />

              <strong>Menu not available</strong>

              <p>{menuError}</p>

              <button
                type="button"
                className="pr-refresh"
                onClick={() =>
                  setMenuRefreshKey((value) => value + 1)
                }
              >

                Try again

              </button>

            </div>

          ) : menuItems.length === 0 ? (

            <div className="pr-empty">

              <Utensils size={30} />

              <strong>
                No menu items available yet
              </strong>

              <p>
                This restaurant has not published its menu.
              </p>

            </div>

          ) : (

            <div className="pr-menu-grid">

              {menuItems.map((item, index) => {

                const image = getMenuImage(item);

                return (

                  <article
                    className="pr-menu-card"
                    key={item.id || `${item.name}-${index}`}
                  >

                    {image ? (

                      <img
                        src={image}
                        alt={item.name || "Menu item"}
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                        }}
                      />

                    ) : (

                      <div className="pr-menu-placeholder">

                        <ImageIcon size={28} />

                      </div>

                    )}

                    <div className="pr-menu-card-content">

                      {item.category && (

                        <span className="pr-menu-category">
                          {item.category}
                        </span>

                      )}

                      <h3>
                        {item.name || "Menu item"}
                      </h3>

                      {item.description && (

                        <p>{item.description}</p>

                      )}

                      <div className="pr-menu-card-footer">

                        <strong>
                          {formatPrice(item.price)}
                        </strong>

                        {item.food_type && (

                          <span className="pr-food-type">
                            {item.food_type}
                          </span>

                        )}

                      </div>

                      {item.is_popular && (

                        <span className="pr-popular">
                          Popular
                        </span>

                      )}

                    </div>

                  </article>

                );

              })}

            </div>

          )}

        </section>

        {/* ==================================================
            RESTAURANT LOCATION
        ================================================== */}

        <section className="pr-location-section">

          <div className="pr-section-heading">

            <div>

              <div className="pr-eyebrow">
                FIND US
              </div>

              <h2>Restaurant Location</h2>

              <p>
                {location || "Location details not provided."}
              </p>

            </div>

            {directionsUrl && (

              <a
                className="pr-directions"
                href={directionsUrl}
                target="_blank"
                rel="noreferrer"
              >

                <Navigation size={17} />

                Get directions

              </a>

            )}

          </div>

          {location || hasCoordinates(selectedRestaurant) ? (

            <iframe
              title={`${selectedRestaurant.name} location`}
              src={mapUrl}
              width="100%"
              height="340"
              style={{
                border: 0,
                borderRadius: 16,
              }}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />

          ) : (

            <div className="pr-empty">

              <MapPin size={28} />

              <strong>Location not added</strong>

              <p>
                The restaurant partner needs to add an
                address or coordinates.
              </p>

            </div>

          )}

        </section>

      </main>

    );

  }

  // ==========================================================
  // RESTAURANT DIRECTORY PAGE
  // ==========================================================

  return (

    <main className="pr-page">

      {/* HEADER */}

      <header className="pr-header">

        <div>

          <div className="pr-eyebrow">
            DISCOVER LOCAL FLAVOURS
          </div>

          <h1>
            FoodKindl Partner Restaurants
          </h1>

          <p>
            Explore restaurants, discover their menus
            and find places to enjoy good food together.
          </p>

        </div>

        {onBack && (

          <button
            type="button"
            className="pr-back"
            onClick={onBack}
          >

            <ArrowLeft size={17} />

            Back

          </button>

        )}

      </header>

      {/* SEARCH */}

      <div className="pr-search">

        <Search size={19} />

        <input
          type="search"
          placeholder="Search restaurant, cuisine or location..."
          value={search}
          onChange={(event) =>
            setSearch(event.target.value)
          }
        />

        {search && (

          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setSearch("")}
          >

            <X size={17} />

          </button>

        )}

      </div>

      {/* LOADING */}

      {loading ? (

        <div className="pr-empty">

          <RefreshCw
            className="pr-spinning"
            size={26}
          />

          <strong>
            Finding partner restaurants...
          </strong>

          <p>
            Discovering FoodKindl restaurant partners.
          </p>

        </div>

      ) : error ? (

        /* ERROR */

        <div className="pr-empty">

          <Utensils size={30} />

          <strong>
            Unable to load restaurants
          </strong>

          <p>{error}</p>

          <button
            type="button"
            className="pr-refresh"
            onClick={loadRestaurants}
          >

            <RefreshCw size={16} />

            Try again

          </button>

        </div>

      ) : filteredRestaurants.length === 0 ? (

        /* EMPTY */

        <div className="pr-empty">

          <Utensils size={32} />

          <strong>
            No partner restaurants found
          </strong>

          <p>
            Try another restaurant name or location.
          </p>

        </div>

      ) : (

        /* RESTAURANT CARDS */

        <div className="pr-restaurant-grid">

          {filteredRestaurants.map((restaurant) => {

            const image = getRestaurantImage(restaurant);

            const restaurantAddress =
              getRestaurantLocation(restaurant);

            return (

              <article
                className="pr-restaurant-card"
                key={restaurant.id}
              >

                {image ? (

                  <img
                    className="pr-card-image"
                    src={image}
                    alt={restaurant.name || "Restaurant"}
                    loading="lazy"
                    onError={(event) => {
                      event.currentTarget.style.display = "none";
                    }}
                  />

                ) : (

                  <div className="pr-card-image pr-image-placeholder">

                    <Utensils size={34} />

                  </div>

                )}

                <div className="pr-card-content">

                  <h2>
                    {restaurant.name}
                  </h2>

                  {restaurant.cuisine && (

                    <p className="pr-cuisine">
                      {restaurant.cuisine}
                    </p>

                  )}

                  {restaurantAddress && (

                    <p className="pr-card-location">

                      <MapPin size={15} />

                      {restaurantAddress}

                    </p>

                  )}

                  {restaurant.rating !== null &&
                    restaurant.rating !== undefined && (

                      <p className="pr-card-rating">

                        <Star size={15} />

                        {restaurant.rating}

                      </p>

                    )}

                  {restaurant.average_cost_for_two && (

                    <p className="pr-card-price">

                      Approx. ₹
                      {Number(
                        restaurant.average_cost_for_two
                      ).toLocaleString("en-IN")}{" "}
                      for two

                    </p>

                  )}

                  <button
                    type="button"
                    className="pr-explore-button"
                    onClick={() =>
                      openRestaurant(restaurant)
                    }
                  >

                    Explore Restaurant

                    <ArrowLeft
                      size={16}
                      style={{
                        transform: "rotate(180deg)",
                      }}
                    />

                  </button>

                </div>

              </article>

            );

          })}

        </div>

      )}

    </main>

  );

}
