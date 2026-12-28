import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Camera,
  Check,
  ChefHat,
  ImagePlus,
  Loader2,
  MapPin,
  Plus,
  Settings,
  LogOut,
  Store,
  Trash2,
  Upload,
  Utensils,
  X,
} from "lucide-react";

import api from "../api";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";


const EMPTY_RESTAURANT = {
  name: "",
  restaurant_type: "restaurant",
  description: "",
  cuisine: "",
  phone_number: "",
  email: "",
  website: "",
  address: "",
  locality: "",
  city: "",
  pincode: "",
  latitude: null,
  longitude: null,
  price_range: "",
  average_cost_for_two: "",
  opening_time: "",
  closing_time: "",
  seating_capacity: "",
  has_parking: false,
  has_wifi: false,
  accepts_cards: false,
  family_friendly: false,
  outdoor_seating: false,
  wheelchair_accessible: false,
  serves_vegetarian: false,
  serves_non_vegetarian: false,
  serves_vegan: false,
  accepts_foodkindl_booking: true,
};

const EMPTY_MENU_FORM = {
  name: "",
  description: "",
  category: "main_course",
  food_type: "vegetarian",
  price: "",
  is_popular: false,
  is_available: true,
};

const CATEGORY_OPTIONS = [
  ["starter", "Starter"],
  ["main_course", "Main Course"],
  ["bread", "Bread"],
  ["rice", "Rice"],
  ["dessert", "Dessert"],
  ["beverage", "Beverage"],
  ["snack", "Snack"],
  ["other", "Other"],
];

const FOOD_TYPE_OPTIONS = [
  ["vegetarian", "Vegetarian"],
  ["non_vegetarian", "Non Vegetarian"],
  ["vegan", "Vegan"],
  ["egg", "Egg"],
];

const CUISINE_OPTIONS = [
  ["south_indian", "South Indian"],
  ["north_indian", "North Indian"],
  ["kerala", "Kerala"],
  ["karnataka", "Karnataka"],
  ["tamil", "Tamil"],
  ["andhra", "Andhra"],
  ["telangana", "Telangana"],
  ["hyderabadi", "Hyderabadi"],
  ["punjabi", "Punjabi"],
  ["bengali", "Bengali"],
  ["rajasthani", "Rajasthani"],
  ["gujarati", "Gujarati"],
  ["maharashtrian", "Maharashtrian"],
  ["goan", "Goan"],
  ["kashmiri", "Kashmiri"],
  ["chinese", "Chinese"],
  ["indo_chinese", "Indo-Chinese"],
  ["italian", "Italian"],
  ["continental", "Continental"],
  ["mediterranean", "Mediterranean"],
  ["mexican", "Mexican"],
  ["thai", "Thai"],
  ["japanese", "Japanese"],
  ["korean", "Korean"],
  ["arabian", "Arabian"],
  ["middle_eastern", "Middle Eastern"],
  ["lebanese", "Lebanese"],
  ["biryani", "Biryani"],
  ["seafood", "Seafood"],
  ["street_food", "Street Food"],
  ["fast_food", "Fast Food"],
  ["cafe", "Cafe"],
  ["bakery", "Bakery"],
  ["desserts", "Desserts"],
  ["barbecue", "Barbecue / Grill"],
  ["vegetarian", "Vegetarian"],
  ["vegan", "Vegan"],
  ["jain", "Jain"],
  ["multi_cuisine", "Multi Cuisine"],
  ["other", "Other"],
];

const LOCATION_FIELDS = ["name", "address", "locality", "city", "pincode"];

function locationInput(form) {
  return Object.fromEntries(LOCATION_FIELDS.map(field => [
    field, String(form?.[field] ?? "").trim(),
  ]));
}

function coordinateNumber(value) {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function validRestaurantCoordinates(location) {
  const latitude = coordinateNumber(location?.latitude);
  const longitude = coordinateNumber(location?.longitude);
  return latitude !== null && longitude !== null &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 &&
    !(latitude === 0 && longitude === 0);
}

function displayCoordinate(value) {
  const number = coordinateNumber(value);
  return number === null ? "" : number.toFixed(6);
}

function getErrorMessage(error, fallback = "Something went wrong.") {
  const data = error?.response?.data;

  if (!data) return error?.message || fallback;
  if (typeof data === "string") return data;
  if (data.detail) return String(data.detail);
  if (data.error) return String(data.error);
  if (data.message) return String(data.message);

  const parts = [];
  Object.entries(data).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      parts.push(`${key}: ${value.join(", ")}`);
    } else if (value !== null && value !== undefined) {
      parts.push(`${key}: ${String(value)}`);
    }
  });

  return parts.length ? parts.join(" | ") : fallback;
}

// Optional website: accept a full HTTP(S) URL or a bare domain.
// Do not manufacture a website when the field is blank.
function normalizeOptionalWebsite(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";

  const candidate = /^https?:\/\//i.test(raw)
    ? raw
    : `https://${raw}`;

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(
      "Enter a valid website address (for example, https://example.com)."
    );
  }

  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    !parsed.hostname.includes(".") ||
    /\s/.test(raw) ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error(
      "Enter a valid website address (for example, https://example.com)."
    );
  }

  return parsed.href;
}

// Convert a human-friendly time to the API's original HH:mm format.
function parseRestaurantTime(value, label = "Time") {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const twelve = text.match(/^(1[0-2]|0?[1-9])(?::([0-5][0-9]))?\s*([ap])\.?m\.?$/i);
  if (twelve) {
    const hour = Number(twelve[1]) % 12 + (twelve[3].toLowerCase() === "p" ? 12 : 0);
    return `${String(hour).padStart(2, "0")}:${twelve[2] || "00"}`;
  }
  const twentyFour = text.match(/^([01]?[0-9]|2[0-3]):([0-5][0-9])(?::[0-5][0-9](?:\.[0-9]+)?)?$/);
  if (twentyFour) return `${twentyFour[1].padStart(2, "0")}:${twentyFour[2]}`;
  throw new Error(`${label}: enter a time like 9:00 AM or 18:30.`);
}

function displayRestaurantTime(value) {
  if (!value) return "";
  try {
    const normalized = parseRestaurantTime(value);
    if (!normalized) return "";
    const [hour, minute] = normalized.split(":");
    const number = Number(hour);
    return `${number % 12 || 12}:${minute} ${number >= 12 ? "PM" : "AM"}`;
  } catch {
    return String(value);
  }
}

function validateRestaurantBasics(form) {
  if (!String(form.name ?? "").trim()) throw new Error("Enter your restaurant name.");
  if (!String(form.restaurant_type ?? "").trim()) throw new Error("Select your restaurant type.");
  if (!String(form.cuisine ?? "").trim()) throw new Error("Select your restaurant cuisine.");
  const phone = String(form.phone_number ?? "").trim();
  if (!phone) throw new Error("Enter your restaurant contact number.");
  if (!/^[+0-9() .-]+$/.test(phone) || phone.replace(/\D/g, "").length < 7 || phone.replace(/\D/g, "").length > 15) {
    throw new Error("Enter a valid contact number, including the country or area code if needed.");
  }
  if (!String(form.address ?? "").trim()) throw new Error("Enter your restaurant address.");
  if (!form.serves_vegetarian && !form.serves_non_vegetarian && !form.serves_vegan) {
    throw new Error("Select at least one food option: Vegetarian, Non-vegetarian or Vegan.");
  }
}

function optionalRestaurantNumber(value, label) {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || !Number.isInteger(number)) {
    throw new Error(`${label} must be a non-negative whole number.`);
  }
  return number;
}

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      className={`fk-switch-wrap ${checked ? "active" : ""}`}
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span className="fk-switch">
        <span className="fk-switch-knob" />
      </span>
      <span>{label}</span>
    </button>
  );
}

export default function PartnerDashboard() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState("restaurant");
  const [restaurantLookupFailed, setRestaurantLookupFailed] = useState(false);
  const [tableBookings, setTableBookings] = useState([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingActionId, setBookingActionId] = useState(null);
  const [visitActionId, setVisitActionId] = useState(null);
  const [visitGuestCounts, setVisitGuestCounts] = useState({});

  async function verifyVisit(booking, action) {
    const labels = { arrived: "Confirm guests arrived", no_show: "Report no-show", disputed: "Open a visit dispute" };
    if (!window.confirm(`${labels[action]} for ${booking.booking_reference}?`)) return;

    const payload = { action };
    if (action === "arrived") {
      const count = Number(visitGuestCounts[booking.id] ?? booking.guest_count);
      if (!Number.isInteger(count) || count < 1 || count > 20) {
        setError("Actual number of guests must be between 1 and 20.");
        return;
      }
      payload.actual_guest_count = count;
    }
    try {
      setVisitActionId(booking.id);
      setError("");
      await api.post(`/partner/table-bookings/${booking.id}/verify-visit/`, payload);
      await loadTableBookings();
      setMessage(action === "arrived" ? "Restaurant arrival saved. Verification requires member check-in too." : action === "no_show" ? "No-show report saved." : "Visit flagged for review.");
    } catch (err) {
      setError(getErrorMessage(err, "Unable to update visit status."));
    } finally {
      setVisitActionId(null);
    }
  }


  async function loadTableBookings() {
    try {
      setBookingsLoading(true);
      const response = await api.get("/partner/table-bookings/");
      setTableBookings(Array.isArray(response.data) ? response.data : response.data?.results || []);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load restaurant bookings."));
    } finally {
      setBookingsLoading(false);
    }
  }

  async function decideBooking(id, nextStatus) {
    try {
      setBookingActionId(id);
      await api.post(`/partner/table-bookings/${id}/decision/`, {status: nextStatus});
      await loadTableBookings();
      setMessage(nextStatus === "confirmed" ? "Booking confirmed." : "Booking rejected.");
    } catch (err) {
      setError(getErrorMessage(err, "Unable to update booking."));
    } finally {
      setBookingActionId(null);
    }
  }


  async function confirmBillPaid(booking) {
    if (!booking || booking.status !== "confirmed") return;
    if (!window.confirm(
      `Confirm that the diners for ${booking.booking_reference} have paid the restaurant bill?`
    )) return;

    try {
      setVisitActionId(booking.id);
      setError("");
      setMessage("");

      const response = await api.post(
        `/partner/table-bookings/${booking.id}/bill-paid/`,
        { bill_amount: "", payment_reference: "" }
      );

      setMessage(
        response.data?.detail ||
        "Guest bill payment recorded. The ₹10 referral is due only after all verification requirements are satisfied."
      );
      await loadTableBookings();
    } catch (err) {
      console.error("BILL PAID ERROR:", err.response?.data || err);
      setError(getErrorMessage(err, "Unable to confirm guest bill payment."));
    } finally {
      setVisitActionId(null);
    }
  }


  const [restaurant, setRestaurant] = useState(null);
  const [restaurantForm, setRestaurantForm] = useState(EMPTY_RESTAURANT);
  const [locationLookup, setLocationLookup] = useState({ key: "", status: "idle", result: null, error: "" });
  const [locationRetry, setLocationRetry] = useState(0);
  const formLocationKey = JSON.stringify(locationInput(restaurantForm));
  const savedLocationKey = restaurant ? JSON.stringify(locationInput(restaurant)) : "";
  const expectedLocation = locationLookup.key === formLocationKey &&
    locationLookup.status === "success" ? locationLookup.result : null;
  const locationPending = locationLookup.key === formLocationKey && locationLookup.status === "loading";
  const locationError = locationLookup.key === formLocationKey ? locationLookup.error : "";
  const savedCoordinatesMatch = Boolean(expectedLocation && restaurant &&
    formLocationKey === savedLocationKey && validRestaurantCoordinates(restaurant) &&
    Math.abs(Number(restaurant.latitude) - Number(expectedLocation.latitude)) < 0.000001 &&
    Math.abs(Number(restaurant.longitude) - Number(expectedLocation.longitude)) < 0.000001);
  // Saved coordinates are shown only for the saved address and only until the
  // server validates it again. Never show a previous address's pin for new input.
  const displayedCoordinates = expectedLocation ||
    (formLocationKey === savedLocationKey && !locationError &&
      validRestaurantCoordinates(restaurant) && !locationPending ? restaurant : null);
  const [menuItems, setMenuItems] = useState([]);
  const [gallery, setGallery] = useState([]);

  const [menuForm, setMenuForm] = useState(EMPTY_MENU_FORM);
  const [menuImage, setMenuImage] = useState(null);
  const [menuImagePreview, setMenuImagePreview] = useState("");

  const [coverImage, setCoverImage] = useState(null);
  const [coverPreview, setCoverPreview] = useState("");

  const [loading, setLoading] = useState(true);
  const [savingRestaurant, setSavingRestaurant] = useState(false);
  const [addingMenu, setAddingMenu] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const menuFileInputRef = useRef(null);
  const coverFileInputRef = useRef(null);
  const galleryFileInputRef = useRef(null);

  const restaurantId =
    restaurant?.id ??
    restaurant?.pk ??
    restaurant?.restaurant_id ??
    null;

  const urls = useMemo(
    () => ({
      restaurants: "/partner/restaurants/",
      restaurant: restaurantId
        ? `/partner/restaurants/${restaurantId}/`
        : null,
      cover: restaurantId
        ? `/partner/restaurants/${restaurantId}/main-photo/`
        : null,
      gallery: restaurantId
        ? `/partner/restaurants/${restaurantId}/photos/`
        : null,
      menu: restaurantId
        ? `/partner/restaurants/${restaurantId}/menu/`
        : null,
    }),
    [restaurantId]
  );

  const clearAlerts = () => {
    setMessage("");
    setError("");
  };

  const loadRestaurant = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setRestaurantLookupFailed(false);

      const response = await api.get("/partner/restaurants/");
      const data = response.data;

      let firstRestaurant = null;

      if (Array.isArray(data)) {
        firstRestaurant = data[0] || null;
      } else if (Array.isArray(data?.results)) {
        firstRestaurant = data.results[0] || null;
      } else if (data?.restaurant) {
        firstRestaurant = data.restaurant;
      } else if (data?.id || data?.pk || data?.restaurant_id) {
        firstRestaurant = data;
      }

      if (!firstRestaurant) {
        setRestaurant(null);
        setRestaurantForm(EMPTY_RESTAURANT);
        setMenuItems([]);
        setGallery([]);
        setActiveTab("restaurant");
        return;
      }

      // Existing partners land on Bookings; Restaurant remains available for edits.
      setActiveTab("bookings");
      void loadTableBookings();
      setRestaurant(firstRestaurant);
      setRestaurantForm({
        ...EMPTY_RESTAURANT,
        ...firstRestaurant,
        website: firstRestaurant.website ?? "",
        average_cost_for_two:
          firstRestaurant.average_cost_for_two ?? "",
        seating_capacity:
          firstRestaurant.seating_capacity ?? "",
        opening_time: displayRestaurantTime(firstRestaurant.opening_time),
        closing_time: displayRestaurantTime(firstRestaurant.closing_time),
      });

      setGallery(
        Array.isArray(firstRestaurant.images)
          ? firstRestaurant.images
          : []
      );

      setMenuItems(
        Array.isArray(firstRestaurant.menu_items)
          ? firstRestaurant.menu_items
          : []
      );
    } catch (err) {
      console.error("LOAD RESTAURANT ERROR:", err);
      setRestaurantLookupFailed(true);
      setError(getErrorMessage(err, "Unable to load restaurant."));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMenu = useCallback(async () => {
    if (!restaurantId) return;

    try {
      const response = await api.get(
        `/partner/restaurants/${restaurantId}/menu/`
      );

      const data = response.data;

      if (Array.isArray(data)) {
        setMenuItems(data);
      } else if (Array.isArray(data?.results)) {
        setMenuItems(data.results);
      }
    } catch (err) {
      console.error("Unable to load menu:", err);
    }
  }, [restaurantId]);

  const loadGallery = useCallback(async () => {
    if (!restaurantId) return;

    try {
      const response = await api.get(
        `/partner/restaurants/${restaurantId}/photos/`
      );

      const data = response.data;

      if (Array.isArray(data)) {
        setGallery(data);
      } else if (Array.isArray(data?.results)) {
        setGallery(data.results);
      }
    } catch (err) {
      console.error("Unable to load gallery:", err);
    }
  }, [restaurantId]);

  useEffect(() => {
    loadRestaurant();
  }, [loadRestaurant]);

  useEffect(() => {
    if (!restaurantId) return;
    loadMenu();
    loadGallery();
  }, [restaurantId, loadMenu, loadGallery]);

  // Debounce input edits; cancel stale requests when any location field changes.
  useEffect(() => {
    if (loading || activeTab !== "restaurant") return undefined;
    const input = JSON.parse(formLocationKey);
    if (input.locality.length < 3 && input.address.length < 5) {
      setLocationLookup({ key: formLocationKey, status: "idle", result: null, error: "" });
      return undefined;
    }
    const controller = new AbortController();
    let current = true;
    setLocationLookup({ key: formLocationKey, status: "loading", result: null, error: "" });
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.post("/partner/restaurants/location-preview/", input, {
          signal: controller.signal,
          timeout: 55000,
        });
        if (!current || controller.signal.aborted) return;
        if (!validRestaurantCoordinates(data)) {
          throw new Error("No valid map location was returned.");
        }
        setLocationLookup({ key: formLocationKey, status: "success", result: data, error: "" });
      } catch (err) {
        if (!current || controller.signal.aborted) return;
        setLocationLookup({ key: formLocationKey, status: "error", result: null,
          error: getErrorMessage(err, "Unable to find the location. Check your address and try again.") });
      }
    }, 800);

    return () => {
      current = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [formLocationKey, activeTab, loading, locationRetry]);

  const updateRestaurantField = (field, value) => {
    setRestaurantForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const saveRestaurant = async (event) => {
    event.preventDefault();
    clearAlerts();

    try {
      setSavingRestaurant(true);

      const settingsOnly = activeTab === "settings" && Boolean(restaurantId);
      if (!settingsOnly) {
        validateRestaurantBasics(restaurantForm);
        if (locationPending) throw new Error("Please wait while FoodKindl finds the location.");
        if (locationError) throw new Error("Check your restaurant location before saving. " + locationError);
        if (!validRestaurantCoordinates(expectedLocation)) {
          throw new Error("FoodKindl has not found a valid map location yet. Check the address, locality and city, then wait for the location lookup to finish.");
        }
      }

      const payload = settingsOnly ? {
        accepts_foodkindl_booking: Boolean(restaurantForm.accepts_foodkindl_booking),
      } : {
        name: String(restaurantForm.name ?? "").trim(),
        restaurant_type:
          restaurantForm.restaurant_type || "restaurant",
        description:
          restaurantForm.description?.trim() || "",
        cuisine: restaurantForm.cuisine || "",
        phone_number:
          restaurantForm.phone_number?.trim() || "",
        email: restaurantForm.email?.trim() || "",
        address: restaurantForm.address?.trim() || "",
        locality: restaurantForm.locality?.trim() || "",
        city: restaurantForm.city?.trim() || "",
        pincode: restaurantForm.pincode?.trim() || "",
        // Persist the coordinates returned by the location-preview endpoint.
        latitude: Number(expectedLocation.latitude),
        longitude: Number(expectedLocation.longitude),
        price_range: restaurantForm.price_range || "",
        average_cost_for_two: optionalRestaurantNumber(restaurantForm.average_cost_for_two, "Average cost for two"),
        opening_time: parseRestaurantTime(restaurantForm.opening_time, "Opening time"),
        closing_time: parseRestaurantTime(restaurantForm.closing_time, "Closing time"),
        seating_capacity: optionalRestaurantNumber(restaurantForm.seating_capacity, "Seating capacity"),
        has_parking: Boolean(restaurantForm.has_parking),
        has_wifi: Boolean(restaurantForm.has_wifi),
        accepts_cards: Boolean(restaurantForm.accepts_cards),
        family_friendly: Boolean(restaurantForm.family_friendly),
        outdoor_seating: Boolean(restaurantForm.outdoor_seating),
        wheelchair_accessible: Boolean(
          restaurantForm.wheelchair_accessible
        ),
        serves_vegetarian: Boolean(restaurantForm.serves_vegetarian),
        serves_non_vegetarian: Boolean(
          restaurantForm.serves_non_vegetarian
        ),
        accepts_foodkindl_booking: Boolean(
          restaurantForm.accepts_foodkindl_booking
        ),
      };

      // Website is optional. Never send null, "null", or whitespace.
      // When supplied, make sure it is a valid absolute HTTP(S) URL.
      if (!settingsOnly) {
        // Send the new vegan flag when selected, or when an existing API
        // record supports it (including when clearing a previously true flag).
        // Ordinary non-vegan saves remain compatible with older serializers.
        if (restaurantForm.serves_vegan ||
          Object.prototype.hasOwnProperty.call(restaurant || {}, "serves_vegan")) {
          payload.serves_vegan = Boolean(restaurantForm.serves_vegan);
        }
        const website = normalizeOptionalWebsite(restaurantForm.website);
        if (website) payload.website = website;
      }

      const response = restaurantId
        ? await api.patch(urls.restaurant, payload)
        : await api.post(urls.restaurants, payload);

      const saved = response.data;
      const veganNotConfirmed = !settingsOnly &&
        Object.prototype.hasOwnProperty.call(payload, "serves_vegan") &&
        saved?.serves_vegan !== payload.serves_vegan;

      setRestaurant(saved);
      setRestaurantForm({
        ...EMPTY_RESTAURANT,
        ...saved,
        ...(veganNotConfirmed ? { serves_vegan: payload.serves_vegan } : {}),
        website: saved.website ?? "",
        average_cost_for_two:
          saved.average_cost_for_two ?? "",
        seating_capacity:
          saved.seating_capacity ?? "",
        opening_time: displayRestaurantTime(saved.opening_time),
        closing_time: displayRestaurantTime(saved.closing_time),
      });

      // Do not silently report that the new flag was saved if the older
      // backend omitted or ignored it. Keep the saved restaurant ID so
      // a retry updates the restaurant instead of creating another one.
      setRestaurantLookupFailed(false);
      if (veganNotConfirmed) {
        setActiveTab("restaurant");
        setError("Restaurant details were saved, but the Vegan option was not confirmed. Enable serves_vegan in the restaurant API and save again.");
        return;
      }

      if (!settingsOnly) {
        // A legacy server can return an old or empty pin. Do not show a success
        // message if the returned coordinates contradict the preview.
        setActiveTab("restaurant");
        const locationMatches = validRestaurantCoordinates(saved) &&
          Math.abs(Number(saved.latitude) - Number(expectedLocation.latitude)) < 0.000001 &&
          Math.abs(Number(saved.longitude) - Number(expectedLocation.longitude)) < 0.000001;
        if (!locationMatches) {
          setError("Restaurant details were saved, but the location was not confirmed by the server. Check the location API and save again.");
          return;
        }
        setMessage("Restaurant details and location saved successfully.");
      } else {
        setMessage("Restaurant settings updated.");
      }
      // Existing partners still land on Bookings on subsequent logins.
      void loadTableBookings();
    } catch (err) {
      console.error(
        "SAVE RESTAURANT ERROR:",
        err?.response?.status,
        err?.response?.data,
        err
      );
      setError(
        getErrorMessage(err, "Unable to save restaurant.")
      );
    } finally {
      setSavingRestaurant(false);
    }
  };

  const handleCoverSelection = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (coverPreview) URL.revokeObjectURL(coverPreview);

    setCoverImage(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  const uploadCoverPhoto = async () => {
    if (!restaurantId || !coverImage) return;

    clearAlerts();

    try {
      setUploadingCover(true);

      const formData = new FormData();
      formData.append("image", coverImage);

      await api.post(urls.cover, formData);

      setMessage("Cover photo uploaded successfully.");
      setCoverImage(null);

      if (coverPreview) URL.revokeObjectURL(coverPreview);
      setCoverPreview("");

      if (coverFileInputRef.current) {
        coverFileInputRef.current.value = "";
      }

      await loadRestaurant();
      await loadGallery();
    } catch (err) {
      console.error(err);
      setError(getErrorMessage(err, "Cover photo upload failed."));
    } finally {
      setUploadingCover(false);
    }
  };

  const handleGalleryUpload = async (event) => {
    const selectedFiles =
      Array.from(
        event.target.files || []
      );

    if (!restaurantId) {
      setError(
        "Please save your restaurant before uploading photos."
      );

      return;
    }

    if (
      selectedFiles.length === 0
    ) {
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    const invalidFile =
      selectedFiles.find(
        (file) =>
          !allowedTypes.includes(
            file.type
          )
      );

    if (invalidFile) {
      setError(
        "Only JPG, PNG and WebP photos are allowed."
      );

      event.target.value = "";

      return;
    }

    const oversizedFile =
      selectedFiles.find(
        (file) =>
          file.size >
          10 * 1024 * 1024
      );

    if (oversizedFile) {
      setError(
        `${oversizedFile.name} is larger than 10 MB.`
      );

      event.target.value = "";

      return;
    }

    clearAlerts();

    try {
      setUploadingGallery(true);

      const formData =
        new FormData();

      selectedFiles.forEach(
        (file) => {
          formData.append(
            "images",
            file
          );
        }
      );

      const response =
        await api.post(
          urls.gallery,
          formData
        );

      console.log(
        "GALLERY UPLOAD RESPONSE:",
        response?.data
      );

      setMessage(
        selectedFiles.length === 1
          ? "Photo uploaded successfully."
          : `${selectedFiles.length} photos uploaded successfully.`
      );

      await loadGallery();

    } catch (err) {
      console.error(
        "GALLERY UPLOAD ERROR:",
        err?.response?.status,
        err?.response?.data,
        err
      );

      setError(
        getErrorMessage(
          err,
          "Gallery upload failed."
        )
      );

    } finally {
      setUploadingGallery(false);

      if (
        galleryFileInputRef.current
      ) {
        galleryFileInputRef.current.value =
          "";
      }
    }
  };


  const deleteGalleryImage = async (imageId) => {
    if (!restaurantId || !imageId) return;

    if (!window.confirm("Remove this restaurant photo?")) return;

    clearAlerts();

    try {
      await api.delete(
        `/partner/restaurants/${restaurantId}/photos/${imageId}/`
      );

      setGallery((prev) =>
        prev.filter((item) => item.id !== imageId)
      );

      setMessage("Photo removed.");
    } catch (err) {
      setError(getErrorMessage(err, "Unable to remove photo."));
    }
  };

  const updateMenuField = (field, value) => {
    setMenuForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleMenuImageSelection = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("Please select a JPG, PNG or WebP image.");
      event.target.value = "";
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Dish photo is too large. Maximum size is 10 MB.");
      event.target.value = "";
      return;
    }

    clearAlerts();

    if (menuImagePreview) {
      URL.revokeObjectURL(menuImagePreview);
    }

    setMenuImage(file);
    setMenuImagePreview(URL.createObjectURL(file));
  };

  const removeSelectedMenuImage = () => {
    if (menuImagePreview) {
      URL.revokeObjectURL(menuImagePreview);
    }

    setMenuImage(null);
    setMenuImagePreview("");

    if (menuFileInputRef.current) {
      menuFileInputRef.current.value = "";
    }
  };

  const handleAddMenuItem = async (event) => {
    event.preventDefault();

    if (!restaurantId) {
      setError("Create your restaurant before adding menu items.");
      return;
    }

    if (!menuForm.name.trim()) {
      setError("Please enter the dish name.");
      return;
    }

    if (
      menuForm.price === "" ||
      Number(menuForm.price) < 0
    ) {
      setError("Please enter a valid dish price.");
      return;
    }

    clearAlerts();

    const selectedImage = menuImage;

    try {
      setAddingMenu(true);

      const createResponse = await api.post(
        `/partner/restaurants/${restaurantId}/menu/`,
        {
          name: menuForm.name.trim(),
          description: menuForm.description.trim(),
          category: menuForm.category,
          food_type: menuForm.food_type,
          price: menuForm.price,
          is_popular: menuForm.is_popular,
          is_available: menuForm.is_available,
        }
      );

      const createdItem = createResponse?.data;

      if (!createdItem?.id) {
        throw new Error(
          "Menu item was created but the API did not return its ID."
        );
      }

      if (selectedImage) {
        const photoForm = new FormData();
        photoForm.append("image", selectedImage);

        await api.post(
          `/partner/restaurants/${restaurantId}/menu/${createdItem.id}/photo/`,
          photoForm
        );
      }

      setMenuForm({ ...EMPTY_MENU_FORM });
      removeSelectedMenuImage();

      setMessage(
        selectedImage
          ? "Menu item and photo added successfully."
          : "Menu item added successfully."
      );

      await loadMenu();
    } catch (err) {
      console.error(
        "MENU ITEM ERROR:",
        err?.response?.status,
        err?.response?.data,
        err
      );

      setError(getErrorMessage(err, "Unable to add menu item."));
    } finally {
      setAddingMenu(false);
    }
  };

  const deleteMenuItem = async (menuId) => {
    if (!restaurantId || !menuId) return;
    if (!window.confirm("Delete this menu item?")) return;

    clearAlerts();

    try {
      await api.delete(
        `/partner/restaurants/${restaurantId}/menu/${menuId}/`
      );

      setMenuItems((prev) =>
        prev.filter((item) => item.id !== menuId)
      );

      setMessage("Menu item deleted.");
    } catch (err) {
      setError(getErrorMessage(err, "Unable to delete menu item."));
    }
  };

  const replaceMenuPhoto = async (menuId, file) => {
    if (!restaurantId || !menuId || !file) return;

    clearAlerts();

    try {
      const formData = new FormData();
      formData.append("image", file);

      await api.post(
        `/partner/restaurants/${restaurantId}/menu/${menuId}/photo/`,
        formData
      );

      setMessage("Dish photo updated.");
      await loadMenu();
    } catch (err) {
      setError(getErrorMessage(err, "Dish photo upload failed."));
    }
  };

  const openTab = (tab) => {
    if (
      (tab === "photos" || tab === "menu" || tab === "settings") &&
      !restaurantId
    ) {
      setError("Save your restaurant first.");
      return;
    }

    clearAlerts();
    setActiveTab(tab);
  };

  const handlePartnerLogout = async () => {
    try {
      await logout?.();
    } catch (logoutError) {
      console.error("PARTNER LOGOUT ERROR:", logoutError);
    } finally {
      navigate("/login", { replace: true });
    }
  };

  if (loading) {
    return (
      <div className="fk-loading">
        <Loader2 size={30} className="fk-spin" />
        <span>Loading restaurant studio...</span>
      </div>
    );
  }

  // If the lookup fails (network/permission error), never present the
  // registration form as if the partner has no restaurant.
  if (restaurantLookupFailed) {
    return (
      <main className="fk-loading" role="alert">
        <h2>Could not load your restaurant</h2>
        <p>{error || "Please check your connection and try again."}</p>
        <button type="button" className="primary-button" onClick={loadRestaurant}>
          Retry loading restaurant
        </button>
      </main>
    );
  }

  return (
    <div className="fk-studio">
      <aside className="fk-sidebar">
        <div className="fk-sidebar-top">
          <button
            type="button"
            className={`fk-nav-item ${
              activeTab === "restaurant" ? "active" : ""
            }`}
            onClick={() => openTab("restaurant")}
          >
            <Store size={20} />
            <span>Restaurant</span>
          </button>

          <button
            type="button"
            className={`fk-nav-item ${
              activeTab === "photos" ? "active" : ""
            } ${!restaurantId ? "disabled" : ""}`}
            onClick={() => openTab("photos")}
          >
            <Camera size={20} />
            <span>Photos</span>
          </button>

          <button type="button" className={`fk-nav-item ${activeTab === "bookings" ? "active" : ""} ${!restaurantId ? "disabled" : ""}`}
            onClick={() => { if (!restaurantId) return; openTab("bookings"); loadTableBookings(); }}>
            <Check size={20} /><span>Bookings</span>
          </button>

          <button
            type="button"
            className={`fk-nav-item ${
              activeTab === "menu" ? "active" : ""
            } ${!restaurantId ? "disabled" : ""}`}
            onClick={() => openTab("menu")}
          >
            <Utensils size={20} />
            <span>Menu</span>
          </button>
        </div>

        <div className="fk-sidebar-bottom">
          <button
            type="button"
            className={`fk-nav-item ${
              activeTab === "settings" ? "active" : ""
            } ${!restaurantId ? "disabled" : ""}`}
            onClick={() => openTab("settings")}
          >
            <Settings size={20} />
            <span>Settings</span>
          </button>

          <button
            type="button"
            className="fk-nav-item fk-logout-item"
            onClick={handlePartnerLogout}
          >
            <LogOut size={20} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <main className="fk-main">
        {message && (
          <div className="fk-toast success">
            <Check size={18} />
            <span>{message}</span>
            <button type="button" onClick={() => setMessage("")}>
              <X size={17} />
            </button>
          </div>
        )}

        {error && activeTab !== "restaurant" && (
          <div className="fk-toast error">
            <X size={18} />
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>
              <X size={17} />
            </button>
          </div>
        )}

        {activeTab === "bookings" && (
          <section className="fk-page-section">
            <div className="fk-page-heading">
              <h1>Table booking requests</h1>
              <p>Confirm bookings, verify guest visits, and track FoodKindl referral fees.</p>
            </div>
            <button type="button" className="primary-button" onClick={loadTableBookings} disabled={bookingsLoading}>Refresh bookings</button>
            {bookingsLoading && <p>Loading bookings...</p>}
            {!bookingsLoading && tableBookings.length === 0 && <p>No bookings yet.</p>}
            <div style={{ display: "grid", gap: 16, marginTop: 16 }}>
              {tableBookings.map((booking) => {
                const checkedIn = Boolean(booking.member_checked_in_at);
                const restaurantVerified = Boolean(booking.partner_verified_at);
                const status = booking.visit_status || "not_started";
                const canVerify = booking.status === "confirmed" && !["verified", "no_show", "disputed"].includes(status);
                const count = visitGuestCounts[booking.id] ?? String(booking.guest_count || 2);
                return (
                  <article key={booking.id} style={{ border: "1px solid #806050", borderRadius: 12, padding: 18 }}>
                    <h3>{booking.restaurant_name} · {booking.booking_reference}</h3>
                    <p>Guest: {booking.member_name}</p>
                    <p>{booking.booking_date} at {booking.booking_time} · {booking.guest_count} diners</p>
                    <p>Booking status: <strong>{booking.status}</strong></p>
                    {booking.special_request && <p>Request: {booking.special_request}</p>}
                    {booking.status === "pending" && (
                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        <button type="button" className="primary-button" disabled={bookingActionId === booking.id} onClick={() => decideBooking(booking.id, "confirmed")}>Confirm</button>
                        <button type="button" disabled={bookingActionId === booking.id} onClick={() => decideBooking(booking.id, "rejected")}>Reject</button>
                      </div>
                    )}
                    {booking.status === "rejected" && (
                      <p style={{ opacity: 0.75 }}>Reservation rejected. No visit verification is available for this booking.</p>
                    )}
                    {booking.status === "confirmed" && (
                      <div style={{ marginTop: 18, border: "1px solid #b9aa9f", padding: 16, borderRadius: 12 }}>
                        <h3 style={{ marginTop: 0 }}>Visit verification</h3>
                        <p>Member check-in and restaurant confirmation are both required before a visit can be verified.</p>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, margin: "14px 0" }}>
                          <div style={{ padding: 12, background: "#e6f3e9", borderRadius: 8, color: "#17432b" }}>
                            <small>Host check-in</small><div><strong>{checkedIn ? "Checked in" : "Not checked in"}</strong></div>
                          </div>
                          <div style={{ padding: 12, background: "#f0eeeb", borderRadius: 8, color: "#302720" }}>
                            <small>Restaurant verification</small><div><strong>{restaurantVerified ? "Confirmed" : "Pending"}</strong></div>
                          </div>
                          <div style={{ padding: 12, background: "#f0eeeb", borderRadius: 8, color: "#302720" }}>
                            <small>Visit status</small><div><strong>{status.replaceAll("_", " ")}</strong></div>
                          </div>
                        </div>
                        {checkedIn && <p>Member checked in: {new Date(booking.member_checked_in_at).toLocaleString("en-IN")}</p>}
                        {/* Bill status comes from TableBookingSerializer, backed by RestaurantVisit. */}
                        <div style={{ marginTop: 14, padding: 14, border: "1px solid #c9dfcb", borderRadius: 10, background: "#f1f7f1" }}>
                          <h4 style={{ marginTop: 0 }}>Restaurant bill payment</h4>
                          <p>
                            Dining bill: <strong>{booking.bill_paid === true ? "Paid" : "Not recorded as paid"}</strong>
                          </p>
                          {booking.bill_paid_at && (
                            <p style={{ fontSize: 13 }}>
                              Confirmed at: {new Date(booking.bill_paid_at).toLocaleString("en-IN")}
                            </p>
                          )}
                          {booking.bill_paid === true ? (
                            <p role="status" style={{ color: "#175b42", fontWeight: 600 }}>
                              Bill payment recorded. FoodKindl's ₹10 referral is earned only when the backend verifies all required conditions.
                            </p>
                          ) : restaurantVerified && !["no_show", "disputed"].includes(status) ? (
                            <>
                              <p>Once guests have settled their bill, confirm it here.</p>
                              <button
                                type="button"
                                className="primary-button"
                                onClick={() => confirmBillPaid(booking)}
                                disabled={visitActionId === booking.id}
                                style={{ background: "#17633a", color: "white" }}
                              >
                                {visitActionId === booking.id ? "Saving..." : "Confirm Bill Paid"}
                              </button>
                              {!checkedIn && (
                                <p style={{ marginTop: 10, color: "#8f570e", fontSize: 13 }}>
                                  Host check-in is still pending. Recording a restaurant bill payment does not itself earn the ₹10 referral.
                                </p>
                              )}
                            </>
                          ) : (
                            <p style={{ fontSize: 13 }}>
                              Confirm guest arrival before recording a paid bill.
                            </p>
                          )}
                          <small>"Bill Paid" means guests paid the restaurant; it does not mean the restaurant paid FoodKindl.</small>
                        </div>
                        {status === "verified" ? (
                          <div style={{ padding: 14, background: "#e6f3e9", color: "#17432b", borderRadius: 8 }}>
                            <strong>Visit verified</strong>
                            <p>Actual diners: {booking.actual_guest_count ?? booking.guest_count}</p>
                            <p>FoodKindl referral fee recorded: ₹{Number(booking.commission_amount || 0).toFixed(2)} · {booking.commission_status || "not_due"}</p>
                            <small>This is a fee record, not proof of payment.</small>
                          </div>
                        ) : status === "no_show" || status === "disputed" ? (
                          <p><strong>{status === "no_show" ? "No-show reported" : "Visit disputed"}.</strong> This visit requires reconciliation and is not automatically billable.</p>
                        ) : (
                          <>
                            {restaurantVerified ? (
                              <p>Restaurant arrival was recorded. Waiting for the host to check in; do not charge yet.</p>
                            ) : (
                              <>
                                <label style={{ display: "flex", flexDirection: "column", gap: 5, maxWidth: 200, marginBottom: 12 }}>
                                  Actual diners
                                  <input type="number" min="1" max="20" step="1" value={count} onChange={(e) => setVisitGuestCounts((current) => ({ ...current, [booking.id]: e.target.value }))} />
                                </label>
                                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                                  <button type="button" className="primary-button" disabled={!canVerify || visitActionId === booking.id} onClick={() => verifyVisit(booking, "arrived")}>Guests Arrived</button>
                                  <button type="button" disabled={!canVerify || visitActionId === booking.id} onClick={() => verifyVisit(booking, "no_show")}>No-show</button>
                                  <button type="button" disabled={!canVerify || visitActionId === booking.id} onClick={() => verifyVisit(booking, "disputed")}>Dispute / Unable to Verify</button>
                                </div>
                              </>
                            )}
                            <p style={{ fontSize: 13, opacity: 0.8, marginTop: 12 }}>Actions are allowed only near the scheduled visit time, as enforced by Django. A referral fee is not recorded until the visit is verified under the agreed partner terms.</p>
                          </>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {activeTab === "restaurant" && (
          <section className="fk-page-section fk-restaurant-page">
            <div className="fk-page-heading">
              <h1>{restaurantId ? "Restaurant details" : "Add your restaurant"}</h1>
              <p>{restaurantId ? "Update how your restaurant appears to FoodKindl members." : "Add the essentials now. You can complete the rest later."}</p>
            </div>

            <form
              className="fk-card fk-restaurant-form"
              onSubmit={saveRestaurant}
              onInvalidCapture={(event) => {
                const section = event.target.closest("details");
                if (section) section.open = true;
              }}
            >
              <p className="fk-required-note">Fields marked <span>*</span> are required.</p>
              <fieldset className="fk-form-section">
                <legend>Restaurant information</legend>
                <div className="fk-grid two fk-essential-grid">
                  <label>
                    <span>Restaurant name <span className="fk-required">*</span></span>
                    <input
                      name="restaurant-name"
                      autoComplete="organization"
                      placeholder="e.g. The Food Corner"
                      value={restaurantForm.name ?? ""}
                      onChange={(e) => updateRestaurantField("name", e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    <span>Restaurant type <span className="fk-required">*</span></span>
                    <select
                      value={restaurantForm.restaurant_type || ""}
                      onChange={(e) => updateRestaurantField("restaurant_type", e.target.value)}
                      required
                    >
                      <option value="">Select restaurant type</option>
                      <option value="restaurant">Restaurant</option>
                      <option value="cafe">Café</option>
                      <option value="hotel">Hotel</option>
                      {restaurantForm.restaurant_type &&
                        !["restaurant", "cafe", "hotel"].includes(restaurantForm.restaurant_type) && (
                          <option value={restaurantForm.restaurant_type}>{restaurantForm.restaurant_type.replaceAll("_", " ")}</option>
                        )}
                    </select>
                  </label>
                  <label>
                    <span>Cuisine <span className="fk-required">*</span></span>
                    <select
                      value={restaurantForm.cuisine || ""}
                      onChange={(e) => updateRestaurantField("cuisine", e.target.value)}
                      required
                    >
                      <option value="">Select cuisine</option>
                      {CUISINE_OPTIONS.map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                      {restaurantForm.cuisine &&
                        !CUISINE_OPTIONS.some(([value]) => value === restaurantForm.cuisine) && (
                          <option value={restaurantForm.cuisine}>{restaurantForm.cuisine}</option>
                        )}
                    </select>
                  </label>
                  <label>
                    <span>Restaurant contact number <span className="fk-required">*</span></span>
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="+91 98765 43210"
                      value={restaurantForm.phone_number || ""}
                      onChange={(e) => updateRestaurantField("phone_number", e.target.value)}
                      required
                    />
                  </label>
                </div>
              </fieldset>

              <fieldset className="fk-form-section">
                <legend><MapPin size={18} /> Location</legend>
                <label>
                  <span>Restaurant address <span className="fk-required">*</span></span>
                  <textarea
                    rows={2}
                    autoComplete="street-address"
                    placeholder="Building, street, area and city"
                    value={restaurantForm.address || ""}
                    onChange={(e) => updateRestaurantField("address", e.target.value)}
                    required
                  />
                </label>
                <div className="fk-location-details">
                  <div className="fk-grid three">
                    <label>Locality
                      <input autoComplete="address-level3" placeholder="e.g. Indiranagar"
                        value={restaurantForm.locality || ""}
                        onChange={(e) => updateRestaurantField("locality", e.target.value)} />
                    </label>
                    <label>City
                      <input autoComplete="address-level2" placeholder="e.g. Bengaluru"
                        value={restaurantForm.city || ""}
                        onChange={(e) => updateRestaurantField("city", e.target.value)} />
                    </label>
                    <label>PIN code
                      <input autoComplete="postal-code" inputMode="numeric" placeholder="e.g. 560038"
                        value={restaurantForm.pincode || ""}
                        onChange={(e) => updateRestaurantField("pincode", e.target.value)} />
                    </label>
                  </div>
                </div>
                <div className="fk-auto-location" aria-label="Automatically resolved restaurant location">
                  <div className="fk-auto-location-title">
                    <MapPin size={16} aria-hidden="true" />
                    <strong>Map location</strong>
                    <span>Automatic · Read-only</span>
                  </div>
                  <div className="fk-grid two">
                    <label>Latitude
                      <input type="text" readOnly aria-readonly="true"
                        value={displayCoordinate(displayedCoordinates?.latitude)} placeholder="Not resolved" />
                    </label>
                    <label>Longitude
                      <input type="text" readOnly aria-readonly="true"
                        value={displayCoordinate(displayedCoordinates?.longitude)} placeholder="Not resolved" />
                    </label>
                  </div>
                  {locationPending ? (
                    <p className="fk-location-status" role="status"><Loader2 size={15} className="fk-spin" /> Finding matching location…</p>
                  ) : locationError ? (
                    <div className="fk-location-error" role="alert">
                      <p>{locationError}</p>
                      <button type="button" className="fk-location-retry" onClick={() => setLocationRetry(value => value + 1)}>Retry location lookup</button>
                    </div>
                  ) : expectedLocation ? (
                    <div className="fk-location-match" role="status">
                      <p><Check size={16} /> {savedCoordinatesMatch ? "Location saved" : "Location found — save restaurant to store it"}</p>
                      {expectedLocation.display_name && <p className="fk-location-label">{expectedLocation.display_name}</p>}
                      {expectedLocation.approximate && <p className="fk-location-warning">Approximate locality location. Add the exact street address for more accurate directions.</p>}
                    </div>
                  ) : <p className="fk-location-status">Enter your locality and city or restaurant address to calculate the coordinates.</p>}
                </div>
              </fieldset>

              <fieldset className="fk-form-section fk-food-section">
                <legend>Food options <span className="fk-required">*</span></legend>
                <p className="fk-field-help">Select all that apply.</p>
                <div className="fk-food-options">
                  <label className={`fk-food-choice ${restaurantForm.serves_vegetarian ? "selected" : ""}`}>
                    <input type="checkbox" checked={Boolean(restaurantForm.serves_vegetarian)}
                      onChange={(e) => updateRestaurantField("serves_vegetarian", e.target.checked)} />
                    <span className="fk-diet-symbol fk-diet-veg" aria-hidden="true"><span /></span>
                    <span>Vegetarian</span>
                  </label>
                  <label className={`fk-food-choice ${restaurantForm.serves_non_vegetarian ? "selected" : ""}`}>
                    <input type="checkbox" checked={Boolean(restaurantForm.serves_non_vegetarian)}
                      onChange={(e) => updateRestaurantField("serves_non_vegetarian", e.target.checked)} />
                    <span className="fk-diet-symbol fk-diet-nonveg" aria-hidden="true"><span /></span>
                    <span>Non-vegetarian</span>
                  </label>
                  <label className={`fk-food-choice ${restaurantForm.serves_vegan ? "selected" : ""}`}>
                    <input type="checkbox" checked={Boolean(restaurantForm.serves_vegan)}
                      onChange={(e) => updateRestaurantField("serves_vegan", e.target.checked)} />
                    <span className="fk-diet-symbol fk-diet-veg" aria-hidden="true"><span /></span>
                    <span>Vegan</span>
                  </label>
                </div>
              </fieldset>

              <details className="fk-extra-section">
                <summary>
                  <span className="fk-extra-copy">
                    <strong>Pricing &amp; opening hours</strong>
                    <small>Average bill and operating times (recommended)</small>
                  </span>
                  <span className="fk-extra-chevron" aria-hidden="true">⌄</span>
                </summary>
                <div className="fk-extra-body">
                  <label>
                    Average cost for two
                    <div className="fk-restaurant-price">
                      <span>₹</span>
                      <input type="number" min="0" step="1" placeholder="e.g. 800"
                        value={restaurantForm.average_cost_for_two ?? ""}
                        onChange={(e) => updateRestaurantField("average_cost_for_two", e.target.value)} />
                    </div>
                  </label>
                  <div className="fk-grid two">
                    <label>Opening time
                      <input type="text" placeholder="9:00 AM"
                        value={restaurantForm.opening_time || ""}
                        onChange={(e) => updateRestaurantField("opening_time", e.target.value)} />
                    </label>
                    <label>Closing time
                      <input type="text" placeholder="10:00 PM"
                        value={restaurantForm.closing_time || ""}
                        onChange={(e) => updateRestaurantField("closing_time", e.target.value)} />
                    </label>
                  </div>
                  <p className="fk-field-help">Enter AM/PM times, or a 24-hour time such as 18:30. Leave blank if not known.</p>
                </div>
              </details>

              <details className="fk-extra-section">
                <summary>
                  <span className="fk-extra-copy">
                    <strong>More restaurant details</strong>
                    <small>Contact, description, seating and facilities (optional)</small>
                  </span>
                  <span className="fk-extra-chevron" aria-hidden="true">⌄</span>
                </summary>
                <div className="fk-extra-body">
                  <label>About your restaurant
                    <textarea rows={3} placeholder="Tell diners about your food and restaurant"
                      value={restaurantForm.description || ""}
                      onChange={(e) => updateRestaurantField("description", e.target.value)} />
                  </label>
                  <div className="fk-grid two">
                    <label>Restaurant email
                      <input type="email" autoComplete="email" placeholder="contact@example.com"
                        value={restaurantForm.email || ""}
                        onChange={(e) => updateRestaurantField("email", e.target.value)} />
                    </label>
                    <label>Website
                      <input type="text" inputMode="url" autoComplete="url" placeholder="https://example.com"
                        value={restaurantForm.website ?? ""}
                        onChange={(e) => updateRestaurantField("website", e.target.value)} />
                    </label>
                    <label>Seating capacity
                      <input type="number" min="0" step="1" placeholder="e.g. 50"
                        value={restaurantForm.seating_capacity ?? ""}
                        onChange={(e) => updateRestaurantField("seating_capacity", e.target.value)} />
                    </label>
                    <label>Price range (if known)
                      <select value={restaurantForm.price_range || ""}
                        onChange={(e) => updateRestaurantField("price_range", e.target.value)}>
                        <option value="">Not specified</option>
                        <option value="budget">₹ Budget</option>
                        <option value="moderate">₹₹ Moderate</option>
                        <option value="premium">₹₹₹ Premium</option>
                        <option value="luxury">₹₹₹₹ Luxury</option>
                      </select>
                    </label>
                  </div>
                  <h3 className="fk-form-subtitle">Facilities &amp; amenities</h3>
                  <div className="fk-toggle-grid fk-restaurant-amenities">
                    {[
                      ["has_parking", "Parking available"],
                      ["has_wifi", "Wi-Fi available"],
                      ["accepts_cards", "Accepts cards"],
                      ["family_friendly", "Family friendly"],
                      ["outdoor_seating", "Outdoor seating"],
                      ["wheelchair_accessible", "Wheelchair accessible"],
                    ].map(([field, label]) => (
                      <Switch key={field} label={label}
                        checked={Boolean(restaurantForm[field])}
                        onChange={(value) => updateRestaurantField(field, value)} />
                    ))}
                  </div>
                </div>
              </details>

              <div className="fk-restaurant-save">
                {error && (
                  <p role="alert" className="fk-restaurant-error">{error}</p>
                )}
                <button type="submit" className="fk-save-btn" disabled={savingRestaurant || locationPending}>
                  {savingRestaurant ? <><Loader2 size={17} className="fk-spin" /> Saving...</>
                    : <><Check size={17} /> Save restaurant</>}
                </button>
                <p>{restaurantId ? "You can change these details anytime." : "You can add photos and your menu after saving."}</p>
              </div>
            </form>
          </section>
        )}

        {activeTab === "photos" && restaurantId && (
          <section className="fk-page-section">
            <div className="fk-page-heading">
              <h1>Restaurant photos</h1>
              <p>Show the food, ambience, interiors and experience.</p>
            </div>

            <div className="fk-cover-card">
              <div className="fk-cover-preview">
                {coverPreview || restaurant?.image_url ? (
                  <img
                    src={coverPreview || restaurant.image_url}
                    alt="Restaurant cover"
                  />
                ) : (
                  <ImagePlus size={48} />
                )}
              </div>

              <div className="fk-cover-copy">
                <span className="fk-kicker">COVER PHOTO</span>
                <h2>Your restaurant’s first impression.</h2>
                <p>
                  Use a clear landscape image of your restaurant or
                  signature food.
                </p>

                <input
                  ref={coverFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={handleCoverSelection}
                />

                {!coverImage ? (
                  <button
                    type="button"
                    className="fk-dark-btn"
                    onClick={() =>
                      coverFileInputRef.current?.click()
                    }
                  >
                    <Upload size={18} />
                    Upload cover photo
                  </button>
                ) : (
                  <div className="fk-row">
                    <button
                      type="button"
                      className="fk-dark-btn"
                      onClick={() =>
                        coverFileInputRef.current?.click()
                      }
                    >
                      <Camera size={18} />
                      Change
                    </button>

                    <button
                      type="button"
                      className="fk-orange-btn"
                      onClick={uploadCoverPhoto}
                      disabled={uploadingCover}
                    >
                      {uploadingCover ? (
                        <Loader2 size={18} className="fk-spin" />
                      ) : (
                        <Upload size={18} />
                      )}
                      Save cover
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="fk-gallery-head">
              <div>
                <h2>Gallery</h2>
                <p>Add as many restaurant photos as you need.</p>
              </div>

              <input
                ref={galleryFileInputRef}
                type="file"
                multiple
                hidden
                accept="image/jpeg,image/png,image/webp"
                onChange={handleGalleryUpload}
              />

              <button
                type="button"
                className="fk-orange-btn"
                onClick={() =>
                  galleryFileInputRef.current?.click()
                }
                disabled={uploadingGallery}
              >
                {uploadingGallery ? (
                  <Loader2 size={18} className="fk-spin" />
                ) : (
                  <ImagePlus size={18} />
                )}
                Add Photos
              </button>
            </div>

            <div className="fk-gallery-grid">
              {gallery.map((image) => (
                <div className="fk-gallery-photo" key={image.id}>
                  <img
                    src={image.image_url || image.url}
                    alt={image.caption || "Restaurant"}
                  />
                  <button
                    type="button"
                    onClick={() => deleteGalleryImage(image.id)}
                    aria-label="Delete photo"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}

              <button
                type="button"
                className="fk-add-photo"
                onClick={() =>
                  galleryFileInputRef.current?.click()
                }
              >
                <Plus size={34} />
                <span>Add photos</span>
              </button>
            </div>
          </section>
        )}

        {activeTab === "menu" && restaurantId && (
          <section className="fk-page-section">
            <div className="fk-page-heading">
              <h1>Your menu</h1>
              <p>Add dishes, prices and photos.</p>
            </div>

            <form className="fk-card fk-menu-form" onSubmit={handleAddMenuItem}>
              <span className="fk-kicker">ADD DISH</span>
              <h2>Create a menu item</h2>

              <div className="fk-grid two">
                <label>
                  Dish name
                  <input
                    placeholder="Eg. Masala Dosa"
                    value={menuForm.name}
                    onChange={(e) =>
                      updateMenuField("name", e.target.value)
                    }
                    required
                  />
                </label>

                <label>
                  Price
                  <div className="fk-price">
                    <span>₹</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={menuForm.price}
                      onChange={(e) =>
                        updateMenuField("price", e.target.value)
                      }
                      required
                    />
                  </div>
                </label>

                <label>
                  Category
                  <select
                    value={menuForm.category}
                    onChange={(e) =>
                      updateMenuField("category", e.target.value)
                    }
                  >
                    {CATEGORY_OPTIONS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Food type
                  <select
                    value={menuForm.food_type}
                    onChange={(e) =>
                      updateMenuField("food_type", e.target.value)
                    }
                  >
                    {FOOD_TYPE_OPTIONS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label>
                Description
                <textarea
                  rows={4}
                  value={menuForm.description}
                  onChange={(e) =>
                    updateMenuField("description", e.target.value)
                  }
                />
              </label>

              <div className="fk-menu-photo-block">
                <div>
                  <strong>Dish photo</strong>
                  <p>JPG, PNG or WebP. Maximum 10 MB.</p>
                </div>

                <input
                  ref={menuFileInputRef}
                  type="file"
                  hidden
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleMenuImageSelection}
                />

                {!menuImagePreview ? (
                  <button
                    type="button"
                    className="fk-menu-photo-picker"
                    onClick={() =>
                      menuFileInputRef.current?.click()
                    }
                  >
                    <div className="fk-photo-icon">
                      <Camera size={23} />
                    </div>

                    <div>
                      <strong>Upload dish photo</strong>
                      <span>Choose an image from your device</span>
                    </div>

                    <Upload size={20} />
                  </button>
                ) : (
                  <div className="fk-selected-photo">
                    <img src={menuImagePreview} alt="Dish preview" />

                    <div>
                      <strong>{menuImage?.name}</strong>
                      <span>Photo ready to upload</span>

                      <div className="fk-row">
                        <button
                          type="button"
                          className="fk-light-btn"
                          onClick={() =>
                            menuFileInputRef.current?.click()
                          }
                        >
                          <Camera size={16} />
                          Change
                        </button>

                        <button
                          type="button"
                          className="fk-remove-btn"
                          onClick={removeSelectedMenuImage}
                        >
                          <Trash2 size={16} />
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="fk-toggle-row">
                <Switch
                  label="Popular dish"
                  checked={menuForm.is_popular}
                  onChange={(value) =>
                    updateMenuField("is_popular", value)
                  }
                />

                <Switch
                  label="Available"
                  checked={menuForm.is_available}
                  onChange={(value) =>
                    updateMenuField("is_available", value)
                  }
                />
              </div>

              <button
                type="submit"
                className="fk-full-orange"
                disabled={addingMenu}
              >
                {addingMenu ? (
                  <>
                    <Loader2 size={18} className="fk-spin" />
                    Adding dish...
                  </>
                ) : (
                  <>
                    <Plus size={18} />
                    Add menu item
                  </>
                )}
              </button>
            </form>

            <div className="fk-menu-list">
              {menuItems.map((item) => (
                <article key={item.id} className="fk-menu-item">
                  <div className="fk-menu-thumb">
                    {item.image_url ? (
                      <img src={item.image_url} alt={item.name} />
                    ) : (
                      <ChefHat size={28} />
                    )}

                    <label className="fk-camera-over">
                      <Camera size={15} />
                      <input
                        type="file"
                        hidden
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) {
                            replaceMenuPhoto(item.id, file);
                          }
                          event.target.value = "";
                        }}
                      />
                    </label>
                  </div>

                  <div className="fk-menu-copy">
                    <div className="fk-menu-name">
                      <strong>{item.name}</strong>
                      {item.is_popular && (
                        <span>Popular</span>
                      )}
                    </div>

                    {item.description && <p>{item.description}</p>}

                    <small>
                      {CATEGORY_OPTIONS.find(
                        ([value]) => value === item.category
                      )?.[1] || item.category}
                      {" • "}
                      {FOOD_TYPE_OPTIONS.find(
                        ([value]) => value === item.food_type
                      )?.[1] || item.food_type}
                      {" • ₹"}
                      {item.price}
                    </small>
                  </div>

                  <button
                    type="button"
                    className="fk-trash"
                    onClick={() => deleteMenuItem(item.id)}
                  >
                    <Trash2 size={17} />
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}

        {activeTab === "settings" && restaurantId && (
          <section className="fk-page-section">
            <div className="fk-page-heading">
              <h1>Partner settings</h1>
              <p>Manage restaurant preferences and your partner session.</p>
            </div>

            <form className="fk-card fk-settings-card" onSubmit={saveRestaurant}>
              <div className="fk-settings-account">
                <span className="fk-kicker">PARTNER ACCOUNT</span>
                <h2>{restaurant?.name || "Restaurant partner"}</h2>
                <p>
                  Signed in as{" "}
                  <strong>
                    {user?.email ||
                      user?.username ||
                      "Restaurant partner"}
                  </strong>
                </p>
              </div>

              <div className="fk-settings-divider" />

              <div className="fk-settings-row">
                <div>
                  <strong>FoodKindl bookings</strong>
                  <p>
                    Allow FoodKindl members to request bookings at this
                    restaurant.
                  </p>
                </div>

                <Switch
                  label={
                    restaurantForm.accepts_foodkindl_booking
                      ? "Enabled"
                      : "Disabled"
                  }
                  checked={Boolean(
                    restaurantForm.accepts_foodkindl_booking
                  )}
                  onChange={(value) =>
                    updateRestaurantField(
                      "accepts_foodkindl_booking",
                      value
                    )
                  }
                />
              </div>

              <div className="fk-settings-actions">
                <button
                  type="submit"
                  className="fk-save-btn"
                  disabled={savingRestaurant}
                >
                  {savingRestaurant ? (
                    <>
                      <Loader2 size={17} className="fk-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Check size={17} />
                      Save settings
                    </>
                  )}
                </button>

                <button
                  type="button"
                  className="fk-settings-logout"
                  onClick={handlePartnerLogout}
                >
                  <LogOut size={17} />
                  Logout
                </button>
              </div>
            </form>
          </section>
        )}
      </main>

      <style>{`
        .fk-studio {
          min-height: calc(100vh - 90px);
          display: grid;
          grid-template-columns: 258px minmax(0, 1fr);
          background: #f7f7f3;
          color: #0f1f1a;
        }

        .fk-studio * {
          box-sizing: border-box;
        }

        .fk-sidebar {
          background: #122720;
          padding: 22px 14px;
          min-height: calc(100vh - 90px);
          position: sticky;
          top: 0;
          align-self: start;
          display: flex;
          flex-direction: column;
        }

        .fk-sidebar-top {
          display: flex;
          flex-direction: column;
        }

        .fk-sidebar-bottom {
          margin-top: auto;
          padding-top: 22px;
          border-top: 1px solid rgba(255,255,255,.08);
        }

        .fk-nav-item {
          width: 100%;
          border: 0;
          color: #dce6e1;
          background: transparent;
          min-height: 50px;
          border-radius: 13px;
          padding: 0 15px;
          display: flex;
          align-items: center;
          gap: 13px;
          font-size: 15px;
          font-weight: 650;
          cursor: pointer;
          margin-bottom: 4px;
          text-align: left;
          position: relative;
        }

        .fk-nav-item:hover {
          background: rgba(255,255,255,.06);
        }

        .fk-nav-item.active {
          background: #273b34;
          color: #fff;
        }

        .fk-nav-item.active::before {
          content: "";
          position: absolute;
          left: 0;
          top: 7px;
          bottom: 7px;
          width: 4px;
          border-radius: 0 6px 6px 0;
          background: #f36d3b;
        }

        .fk-nav-item.disabled {
          opacity: .45;
        }

        .fk-logout-item {
          color: #ff9b86;
        }

        .fk-logout-item:hover {
          background: rgba(255, 99, 71, .09);
          color: #fff;
        }

        .fk-main {
          min-width: 0;
          padding: 0 4.1vw 70px;
          position: relative;
        }

        .fk-page-section {
          width: 100%;
          max-width: 1320px;
          margin: 0 auto;
          padding-top: 0;
        }

        .fk-page-heading {
          padding: 0 0 22px;
        }

        .fk-page-heading h1 {
          margin: 0 0 8px;
          font-size: clamp(28px, 2.1vw, 36px);
          letter-spacing: -1.2px;
          line-height: 1.08;
        }

        .fk-page-heading p,
        .fk-gallery-head p {
          margin: 0;
          color: #737b77;
          font-size: 15px;
        }

        .fk-card {
          background: #fff;
          border: 1px solid #deded9;
          border-radius: 20px;
          padding: 30px;
        }

        .fk-card h2 {
          margin: 6px 0 28px;
          font-size: 21px;
        }

        .fk-kicker {
          color: #f36d3b;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 1.5px;
        }

        .fk-grid {
          display: grid;
          gap: 18px;
        }

        .fk-grid.two {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .fk-grid.three {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }

        .fk-card label {
          display: flex;
          flex-direction: column;
          gap: 8px;
          font-size: 13px;
          font-weight: 600;
          margin-bottom: 20px;
        }

        .fk-card input,
        .fk-card select,
        .fk-card textarea {
          width: 100%;
          border: 1px solid #d6d8d3;
          border-radius: 12px;
          padding: 13px 15px;
          outline: 0;
          background: #fff;
          font: inherit;
          color: #15241f;
        }

        .fk-card input:focus,
        .fk-card select:focus,
        .fk-card textarea:focus {
          border-color: #f36d3b;
          box-shadow: 0 0 0 3px rgba(243,109,59,.1);
        }

        .fk-subheading {
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 10px 0 15px;
          font-weight: 700;
        }

        .fk-coordinates {
          display: flex;
          gap: 20px;
          flex-wrap: wrap;
          padding: 12px 14px;
          border-radius: 10px;
          background: #f4f5f2;
          color: #606965;
          font-size: 13px;
          margin-bottom: 20px;
        }

        .fk-section-space {
          margin-top: 30px;
          padding-top: 25px;
          border-top: 1px solid #ecece8;
        }

        .fk-toggle-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          margin-bottom: 28px;
        }

        .fk-toggle-grid .fk-switch-wrap {
          width: 100%;
          justify-content: flex-start;
        }

        .fk-save-btn,
        .fk-dark-btn,
        .fk-orange-btn,
        .fk-light-btn,
        .fk-full-orange {
          border: 0;
          border-radius: 12px;
          min-height: 48px;
          padding: 0 20px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          font-weight: 750;
          cursor: pointer;
        }

        .fk-save-btn,
        .fk-dark-btn {
          background: #122720;
          color: #fff;
        }

        .fk-orange-btn,
        .fk-full-orange {
          background: #f36d3b;
          color: #fff;
          box-shadow: 0 12px 26px rgba(243,109,59,.16);
        }

        .fk-light-btn {
          background: #fff;
          border: 1px solid #d9dad5;
          color: #122720;
        }

        .fk-cover-card {
          border: 1px solid #deded9;
          background: #fff;
          border-radius: 24px;
          overflow: hidden;
          display: grid;
          grid-template-columns: 45% 55%;
          min-height: 310px;
        }

        .fk-cover-preview {
          background: #efede8;
          color: #aa9e96;
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 310px;
        }

        .fk-cover-preview img {
          width: 100%;
          height: 100%;
          min-height: 310px;
          object-fit: cover;
        }

        .fk-cover-copy {
          padding: 68px 50px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          justify-content: center;
        }

        .fk-cover-copy h2 {
          margin: 12px 0 14px;
          font-size: clamp(26px, 2vw, 34px);
          letter-spacing: -.7px;
        }

        .fk-cover-copy p {
          margin: 0 0 26px;
          color: #777f7b;
          font-size: 15px;
        }

        .fk-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 10px;
        }

        .fk-gallery-head {
          margin: 35px 0 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
        }

        .fk-gallery-head h2 {
          margin: 0 0 5px;
          font-size: 25px;
        }

        .fk-gallery-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
          gap: 18px;
        }

        .fk-gallery-photo,
        .fk-add-photo {
          height: 210px;
          border-radius: 18px;
          overflow: hidden;
          position: relative;
        }

        .fk-gallery-photo img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .fk-gallery-photo > button {
          position: absolute;
          top: 10px;
          right: 10px;
          width: 38px;
          height: 38px;
          border: 0;
          border-radius: 50%;
          background: rgba(16,30,25,.82);
          color: #fff;
          display: grid;
          place-items: center;
          cursor: pointer;
        }

        .fk-add-photo {
          border: 1px dashed #c8cbc5;
          background: #fff;
          color: #68716d;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-direction: column;
          gap: 10px;
          cursor: pointer;
          font-size: 16px;
        }

        .fk-menu-form {
          margin-bottom: 26px;
        }

        .fk-price {
          position: relative;
        }

        .fk-price > span {
          position: absolute;
          top: 50%;
          left: 15px;
          transform: translateY(-50%);
          color: #6e7772;
          z-index: 2;
        }

        .fk-price input {
          padding-left: 36px;
        }

        .fk-menu-photo-block {
          border-top: 1px solid #ecece8;
          padding-top: 18px;
        }

        .fk-menu-photo-block > div:first-child > p {
          margin: 4px 0 12px;
          color: #7a817d;
          font-size: 13px;
        }

        .fk-menu-photo-picker {
          width: 100%;
          min-height: 104px;
          border: 1px dashed #c8cbc5;
          border-radius: 15px;
          background: #fafaf7;
          display: grid;
          grid-template-columns: auto 1fr auto;
          gap: 14px;
          align-items: center;
          padding: 16px;
          cursor: pointer;
          text-align: left;
          color: #15241f;
        }

        .fk-menu-photo-picker div:nth-child(2) {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .fk-menu-photo-picker span {
          color: #7a817d;
          font-size: 12px;
        }

        .fk-photo-icon {
          width: 50px;
          height: 50px;
          border-radius: 12px;
          background: #fff;
          border: 1px solid #e1e2dd;
          display: grid;
          place-items: center;
          color: #f36d3b;
        }

        .fk-selected-photo {
          max-width: 630px;
          border: 1px solid #deded9;
          border-radius: 16px;
          padding: 12px;
          display: flex;
          gap: 15px;
        }

        .fk-selected-photo img {
          width: 135px;
          height: 105px;
          object-fit: cover;
          border-radius: 12px;
        }

        .fk-selected-photo > div {
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 7px;
        }

        .fk-selected-photo > div > span {
          color: #78807c;
          font-size: 12px;
        }

        .fk-remove-btn {
          border: 0;
          background: transparent;
          color: #b53d32;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          cursor: pointer;
          font-weight: 650;
        }

        .fk-toggle-row {
          display: flex;
          gap: 13px;
          margin-top: 26px;
        }

        .fk-switch-wrap {
          border: 1px solid #dadbd6;
          background: #fff;
          border-radius: 12px;
          min-height: 48px;
          padding: 0 12px;
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 650;
          cursor: pointer;
        }

        .fk-switch {
          width: 34px;
          height: 20px;
          border-radius: 999px;
          padding: 3px;
          background: #d7dad5;
        }

        .fk-switch-knob {
          display: block;
          width: 14px;
          height: 14px;
          background: #fff;
          border-radius: 50%;
          transition: transform .2s ease;
        }

        .fk-switch-wrap.active .fk-switch {
          background: #f36d3b;
        }

        .fk-switch-wrap.active .fk-switch-knob {
          transform: translateX(14px);
        }

        .fk-full-orange {
          width: 100%;
          margin-top: 28px;
        }

        .fk-menu-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .fk-menu-item {
          background: #fff;
          border: 1px solid #deded9;
          border-radius: 17px;
          padding: 11px;
          display: grid;
          grid-template-columns: 90px minmax(0,1fr) auto;
          gap: 16px;
          align-items: center;
        }

        .fk-menu-thumb {
          width: 90px;
          height: 90px;
          border-radius: 13px;
          overflow: hidden;
          background: #f0ede8;
          color: #988f87;
          display: grid;
          place-items: center;
          position: relative;
        }

        .fk-menu-thumb img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .fk-camera-over {
          position: absolute;
          right: 4px;
          bottom: 4px;
          width: 31px;
          height: 31px;
          border-radius: 8px;
          background: #27352f;
          color: #fff;
          display: grid;
          place-items: center;
          cursor: pointer;
          margin: 0 !important;
        }

        .fk-menu-copy p {
          color: #6e7672;
          margin: 7px 0;
          font-size: 13px;
        }

        .fk-menu-copy small {
          color: #8b918e;
          font-size: 13px;
        }

        .fk-menu-name {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .fk-menu-name > span {
          color: #ee6938;
          background: #fff1ea;
          border: 1px solid #ffd1bd;
          border-radius: 999px;
          padding: 3px 8px;
          font-size: 10px;
        }

        .fk-trash {
          width: 38px;
          height: 38px;
          border-radius: 9px;
          border: 1px solid #eee;
          background: #fff;
          color: #b53c33;
          display: grid;
          place-items: center;
          cursor: pointer;
        }

        .fk-settings-card {
          max-width: 820px;
        }

        .fk-settings-account h2 {
          margin: 8px 0 6px;
        }

        .fk-settings-account p {
          margin: 0;
          color: #747c78;
          font-size: 14px;
        }

        .fk-settings-divider {
          height: 1px;
          background: #ecece8;
          margin: 28px 0;
        }

        .fk-settings-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
        }

        .fk-settings-row > div:first-child strong {
          display: block;
          font-size: 16px;
        }

        .fk-settings-row > div:first-child p {
          max-width: 540px;
          margin: 6px 0 0;
          color: #747c78;
          font-size: 13px;
          line-height: 1.55;
        }

        .fk-settings-actions {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
          margin-top: 32px;
          padding-top: 24px;
          border-top: 1px solid #ecece8;
        }

        .fk-settings-logout {
          min-height: 48px;
          padding: 0 20px;
          border: 1px solid #e7c7c1;
          border-radius: 12px;
          background: #fff;
          color: #a8382f;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          font-weight: 750;
          cursor: pointer;
        }

        .fk-settings-logout:hover {
          background: #fff6f4;
        }

        .fk-toast {
          position: fixed;
          left: 0;
          right: 18px;
          bottom: 0;
          z-index: 9999;
          min-height: 48px;
          padding: 11px 16px;
          display: flex;
          align-items: center;
          gap: 9px;
          color: #fff;
          font-size: 13px;
          font-weight: 700;
        }

        .fk-toast span {
          flex: 1;
        }

        .fk-toast button {
          border: 0;
          background: transparent;
          color: inherit;
          cursor: pointer;
        }

        .fk-toast.error {
          background: #aa2f2b;
        }

        .fk-toast.success {
          background: #1f6a43;
        }

        .fk-loading {
          min-height: 70vh;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
        }

        .fk-spin {
          animation: fk-spin .8s linear infinite;
        }

        @keyframes fk-spin {
          to { transform: rotate(360deg); }
        }

        @media (max-width: 900px) {
          .fk-studio {
            grid-template-columns: 1fr;
          }

          .fk-sidebar {
            position: static;
            min-height: auto;
            display: flex;
            flex-direction: row;
            gap: 7px;
            padding: 10px;
            overflow-x: auto;
          }

          .fk-sidebar-top,
          .fk-sidebar-bottom {
            display: flex;
            flex-direction: row;
            gap: 7px;
          }

          .fk-sidebar-bottom {
            margin-top: 0;
            padding-top: 0;
            border-top: 0;
          }

          .fk-nav-item {
            min-width: 150px;
            margin: 0;
          }

          .fk-settings-row {
            align-items: flex-start;
            flex-direction: column;
          }

          .fk-toggle-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .fk-main {
            padding: 24px 16px 60px;
          }

          .fk-cover-card,
          .fk-grid.two,
          .fk-grid.three {
            grid-template-columns: 1fr;
          }

          .fk-cover-copy {
            padding: 30px;
          }

          .fk-gallery-head {
            align-items: flex-start;
            flex-direction: column;
          }
        }

        @media (max-width: 650px) {
          .fk-toggle-grid {
            grid-template-columns: 1fr;
          }
        }
        /* Partner restaurant form only. Existing bookings, menu and photos retain their styles. */
        .fk-restaurant-page {
          max-width: 880px;
          padding-top: 22px;
        }
        .fk-restaurant-page .fk-page-heading { padding-bottom: 22px; }
        .fk-restaurant-page .fk-page-heading h1 {
          color: #152a22;
          font-size: clamp(27px, 3.1vw, 36px);
          font-weight: 750;
        }
        .fk-restaurant-page .fk-page-heading p { font-size: 15px; line-height: 1.55; }
        .fk-restaurant-form {
          padding: clamp(20px, 3vw, 34px);
          display: flex;
          flex-direction: column;
          gap: 25px;
          border-radius: 20px;
          box-shadow: 0 8px 28px rgba(28, 45, 34, .04);
        }
        .fk-restaurant-form .fk-required-note {
          margin: 0;
          color: #65736b;
          font-size: 13px;
        }
        .fk-restaurant-form .fk-required,
        .fk-restaurant-form .fk-required-note span { color: #b94e28; }
        .fk-restaurant-form .fk-form-section {
          padding: 0 0 23px;
          margin: 0;
          min-width: 0;
          border: 0;
          border-bottom: 1px solid #e9ebe5;
        }
        .fk-restaurant-form legend {
          display: flex;
          align-items: center;
          gap: 7px;
          margin: 0 0 16px;
          padding: 0;
          font-weight: 750;
          color: #173428;
          font-size: 18px;
        }
        .fk-restaurant-form .fk-grid { gap: 16px 18px; }
        .fk-restaurant-form label {
          font-size: 14px;
          font-weight: 650;
          color: #263a30;
          gap: 7px;
          margin: 0;
          min-width: 0;
        }
        .fk-restaurant-form input:not([type="checkbox"]),
        .fk-restaurant-form select,
        .fk-restaurant-form textarea {
          min-height: 46px;
          font-size: 15px;
          font-weight: 400;
          border-radius: 10px;
          width: 100%;
          min-width: 0;
        }
        .fk-restaurant-form textarea { resize: vertical; }
        .fk-restaurant-form input::placeholder,
        .fk-restaurant-form textarea::placeholder { color: #849087; opacity: 1; }
        .fk-restaurant-form .fk-location-details { margin-top: 12px; }
        .fk-restaurant-form .fk-location-details summary {
          width: fit-content;
          cursor: pointer;
          color: #8b3f25;
          font-size: 14px;
          font-weight: 650;
          padding: 9px 0;
        }
        .fk-restaurant-form .fk-location-details summary span { color: #69766d; font-weight: 400; }
        .fk-restaurant-form .fk-location-details .fk-grid { margin-top: 8px; }
        .fk-restaurant-form .fk-auto-location {
          margin-top: 18px; border: 1px solid #dce5dd; background: #f5f8f4;
          border-radius: 12px; padding: 16px; display: grid; gap: 12px;
        }
        .fk-restaurant-form .fk-auto-location-title { display:flex; align-items:center; gap:8px; color:#173428; flex-wrap:wrap; }
        .fk-restaurant-form .fk-auto-location-title span { margin-left:auto; color:#52665b; font-size:12px; font-weight:500; }
        .fk-restaurant-form .fk-auto-location input[readonly] { background:#fff; color:#2c4133; font-variant-numeric:tabular-nums; cursor:default; }
        .fk-restaurant-form .fk-location-status, .fk-restaurant-form .fk-location-match p {
          display:flex; gap:7px; align-items:center; margin:0; font-size:13px; line-height:1.5;
        }
        .fk-restaurant-form .fk-location-status { color:#5c6b61; }
        .fk-restaurant-form .fk-location-match { display:grid; gap:5px; color:#216043; }
        .fk-restaurant-form .fk-location-match .fk-location-label { color:#52665b; }
        .fk-restaurant-form .fk-location-match .fk-location-warning { color:#8c4a20; }
        .fk-restaurant-form .fk-location-error { color:#9b3123; font-size:13px; }
        .fk-restaurant-form .fk-location-error p { margin:0 0 8px; }
        .fk-restaurant-form .fk-location-retry { background:transparent; color:#8b3f25; padding:0; text-align:left; text-decoration:underline; border:0; cursor:pointer; font-weight:650; }
        .fk-restaurant-form .fk-field-help {
          color: #627168;
          font-size: 13px;
          line-height: 1.5;
          margin: 0 0 12px;
        }
        .fk-restaurant-form .fk-food-options { display: flex; gap: 12px; flex-wrap: wrap; }
        .fk-restaurant-form .fk-food-choice {
          display: flex;
          align-items: center;
          flex-direction: row;
          justify-content: flex-start;
          flex: 1 1 180px;
          min-height: 48px;
          border: 1px solid #dce1da;
          border-radius: 10px;
          padding: 10px 13px;
          cursor: pointer;
          background: #fff;
          gap: 8px;
        }
        .fk-restaurant-form .fk-food-choice.selected {
          background: #edf5ef;
          border-color: #64916e;
        }
        .fk-restaurant-form .fk-food-choice input[type="checkbox"] {
          display: inline-block;
          appearance: auto;
          width: 18px;
          height: 18px;
          padding: 0;
          margin: 0;
          flex: 0 0 auto;
          accent-color: #285b43;
        }
        .fk-diet-symbol {
          width: 15px;
          height: 15px;
          border: 1px solid currentColor;
          border-radius: 2px;
          display: grid;
          place-items: center;
          flex: 0 0 auto;
        }
        .fk-diet-symbol > span { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
        .fk-diet-veg { color: #397b3e; }
        .fk-diet-nonveg { color: #9b392c; }
        .fk-restaurant-form .fk-extra-section {
          border: 1px solid #dbe0d9;
          border-radius: 13px;
          background: #fbfcfa;
          overflow: hidden;
          margin: -9px 0 0;
        }
        .fk-restaurant-form .fk-extra-section > summary {
          display: flex;
          justify-content: space-between;
          align-items: center;
          min-height: 64px;
          padding: 14px 17px;
          cursor: pointer;
          list-style: none;
          gap: 12px;
        }
        .fk-restaurant-form .fk-extra-section > summary::-webkit-details-marker { display: none; }
        .fk-restaurant-form .fk-extra-section > summary:hover { background: #f3f5f0; }
        .fk-restaurant-form .fk-extra-copy { display: flex; flex-direction: column; gap: 4px; }
        .fk-restaurant-form .fk-extra-copy strong { color: #21382c; font-size: 15px; line-height: 1.4; }
        .fk-restaurant-form .fk-extra-copy small { color: #657168; font-size: 13px; line-height: 1.45; font-weight: 400; }
        .fk-restaurant-form .fk-extra-chevron { color: #4f6657; font-size: 24px; line-height: 1; transition: transform .15s ease; }
        .fk-restaurant-form .fk-extra-section[open] .fk-extra-chevron { transform: rotate(180deg); }
        .fk-restaurant-form .fk-extra-body {
          display: grid;
          gap: 16px;
          padding: 18px;
          border-top: 1px solid #e0e5de;
          background: #fff;
        }
        .fk-restaurant-form .fk-extra-body .fk-field-help { margin: 0; }
        .fk-restaurant-form .fk-restaurant-price { position: relative; }
        .fk-restaurant-form .fk-restaurant-price > span {
          position: absolute;
          top: 50%;
          left: 14px;
          transform: translateY(-50%);
          color: #657168;
          pointer-events: none;
        }
        .fk-restaurant-form .fk-restaurant-price input { padding-left: 32px; }
        .fk-restaurant-form .fk-form-subtitle { margin: 3px 0 0; font-size: 15px; color: #21382c; }
        .fk-restaurant-form .fk-restaurant-amenities {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          margin-bottom: 0;
          gap: 9px;
        }
        .fk-restaurant-form .fk-restaurant-amenities .fk-switch-wrap { font-size: 13px; color: #284235; }
        .fk-restaurant-form .fk-restaurant-save { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
        .fk-restaurant-form .fk-save-btn { min-height: 49px; min-width: 210px; font-size: 15px; background: #153b2b; }
        .fk-restaurant-form .fk-save-btn:hover:not(:disabled) { background: #24553d; }
        .fk-restaurant-form .fk-save-btn:disabled { cursor: wait; opacity: .6; }
        .fk-restaurant-form .fk-restaurant-save > p { margin: 0; font-size: 13px; color: #657168; line-height: 1.5; }
        .fk-restaurant-form .fk-restaurant-save .fk-restaurant-error { color: #9c2e22; font-weight: 600; }
        .fk-restaurant-form summary:focus-visible,
        .fk-restaurant-form button:focus-visible,
        .fk-restaurant-form input:focus-visible { outline: 2px solid #bc632f; outline-offset: 3px; }
        @media (max-width: 650px) {
          .fk-restaurant-page { padding-top: 0; }
          .fk-restaurant-form { gap: 23px; padding: 18px; }
          .fk-restaurant-form .fk-restaurant-amenities { grid-template-columns: 1fr; }
          .fk-restaurant-form .fk-save-btn { width: 100%; }
          .fk-restaurant-form .fk-food-choice { flex-basis: 100%; }
          .fk-restaurant-form .fk-extra-body { padding: 14px; }
        }

      `}</style>
    </div>
  );
}
