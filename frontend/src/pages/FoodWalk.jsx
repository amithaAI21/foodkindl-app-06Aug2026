import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useNavigate } from "react-router-dom";

import api from "../api";

import GoogleFoodWalkMap from "../components/GoogleFoodWalkMap";
import ShareExperience from "../components/ShareExperience";
import FoodWalkLiveJourney from "./FoodWalkLiveJourney";

import {
  createJourney,
  readSaved,
  saveJourney,
  clearSaved,
  point,
} from "./foodWalkJourneyState.mjs";

import "./FoodWalkDashboard.css";
import "./FoodWalkPremium.css";
import "./FoodWalkUX.css";

/* =========================================================
   HELPER FUNCTIONS
========================================================= */

const money = (n) =>
  "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");

const short = (name) =>
  String(name || "").split(",")[0];

const openPlaces = (list) =>
  (list || []).filter((place) => place.open_now === true);

const ROUTE_MODES = [
  {
    value: "walking",
    label: "🚶 Walk",
    mapsMode: "walking",
  },
  {
    value: "bike",
    label: "🏍️ Bike",
    mapsMode: "two-wheeler",
  },
  {
    value: "car",
    label: "🚗 Car",
    mapsMode: "driving",
  },
];

const FOOD_TYPES = [
  ["all", "🍽 All"],
  ["veg", "🥬 Vegetarian"],
  ["non-veg", "🍗 Non-Veg"],
];

const MEALS = [
  "Biryani",
  "Brunch",
  "Quick bites",
  "Coffee",
  "Snacks",
  "Vegetarian lunch",
];

function samePlace(a, b) {
  return String(a.id) === String(b.id);
}

/* =========================================================
   OPEN RESTAURANT RECOMMENDATIONS
========================================================= */

function openRecommendations(routeData, budget) {
  const entries = new Map();

  [
    ...(routeData.recommended_stops || []),
    ...(routeData.other_places || []),
    ...(routeData.places || []),
  ].forEach((p) => {
    if (p.id != null) {
      entries.set(String(p.id), p);
    }
  });

  const options = openPlaces([...entries.values()]);

  const selected = [];

  let remaining = Number(budget);

  const score = (p, target) =>
    Math.abs(Number(p.route_progress ?? 0) - target) +
    Number(p.distance_from_route_km ?? 0) * 20;

  for (const target of [5, 35, 65, 90]) {
    const eligible = options.filter(
      (p) =>
        !selected.some((s) => samePlace(s, p)) &&
        p.estimated_cost != null &&
        Number.isFinite(Number(p.estimated_cost)) &&
        Number(p.estimated_cost) >= 0 &&
        Number(p.estimated_cost) <= remaining
    );

    if (!eligible.length) break;

    eligible.sort(
      (a, b) => score(a, target) - score(b, target)
    );

    selected.push(eligible[0]);

    remaining -= Number(eligible[0].estimated_cost);
  }

  return selected.sort(
    (a, b) =>
      Number(a.route_progress || 0) -
      Number(b.route_progress || 0)
  );
}

/* =========================================================
   LOCATION INPUT
========================================================= */

function LocationInput({
  label,
  value,
  onChange,
  onChoose,
  disabled,
}) {
  const [suggestions, setSuggestions] = useState([]);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing || value.trim().length < 3) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        const response = await api.get(
          "/foodwalk/location-suggestions/",
          {
            params: {
              q: value.trim(),
            },
            signal: controller.signal,
            timeout: 15000,
          }
        );

        if (!controller.signal.aborted) {
          setSuggestions(
            Array.isArray(response.data)
              ? response.data
              : []
          );
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
        }
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value, editing]);

  return (
    <div className="fw-field">
      <label>
        {label}

        <input
          aria-label={label}
          value={value}
          autoComplete="off"
          disabled={disabled}
          required
          placeholder={
            label.toLowerCase().includes("destination")
              ? "Search destination"
              : "Search starting area or address"
          }
          onChange={(event) => {
            setEditing(true);
            onChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setEditing(false);
              setSuggestions([]);
            }
          }}
        />
      </label>

      {suggestions.length > 0 && (
        <div className="fw-autocomplete">
          {suggestions.map((suggestion, index) => (
            <button
              key={suggestion.id ?? index}
              type="button"
              onClick={() => {
                setEditing(false);
                setSuggestions([]);
                onChoose(suggestion);
              }}
            >
              {suggestion.display_name ||
                suggestion.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* =========================================================
   FOOD WALK COMPONENT
========================================================= */

export default function FoodWalk() {
  const navigate = useNavigate();

  /* LOCATION */

  const [start, setStart] = useState(
    "Indiranagar, Bengaluru"
  );

  const [end, setEnd] = useState(
    "Whitefield, Bengaluru"
  );

  const [gps, setGps] = useState(null);
  const [useGps, setUseGps] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsWarning, setGpsWarning] = useState("");

  const gpsWatchRef = useRef(null);
  const gpsTimerRef = useRef(null);
  const bestGpsRef = useRef(null);

  /* ROUTE */

  const [mode, setMode] = useState("walking");

  const [routeOptions, setRouteOptions] = useState({});

  const [selectedByMode, setSelectedByMode] =
    useState({});

  const [data, setData] = useState(null);

  const [selected, setSelected] = useState([]);

  const [focusedId, setFocusedId] = useState(null);

  /* FOOD PREFERENCES */

  const [diet, setDiet] = useState("all");

  const [budget, setBudget] = useState(1000);

  const [meal, setMeal] = useState("");

  const [wish, setWish] = useState("");

  const [restaurantQuery, setRestaurantQuery] =
    useState("");

  /* LOADING AND ERRORS */

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  const buildRequest = useRef(null);

  /* RESTAURANTS */

  const [browse, setBrowse] = useState("recommended");

  const [search, setSearch] = useState("");

  const [currentLocation, setCurrentLocation] =
    useState(null);

  const [startPreview, setStartPreview] = useState(null);

  const [startPlaces, setStartPlaces] = useState([]);

  const [startPlacesLoading, setStartPlacesLoading] =
    useState(false);

  const [categoryFilter, setCategoryFilter] =
    useState("all");

  const [onlyOpen, setOnlyOpen] = useState(false);

  const [sortBy, setSortBy] = useState("route");

  const [imageFailed, setImageFailed] = useState({});

  const [preview, setPreview] = useState(null);

  /* LIVE JOURNEY */

  const [liveJourney, setLiveJourney] = useState(null);

  const [savedJourney, setSavedJourney] = useState(
    () => readSaved()
  );

  const [resuming, setResuming] = useState(false);

  const [resumeError, setResumeError] = useState("");

  const resumeRequest = useRef(null);

  /* =========================================================
     FOOD WALK TESTIMONIAL
  ========================================================= */

  const [walkCompleted, setWalkCompleted] =
    useState(false);

  const [reviewEligible, setReviewEligible] =
    useState(false);

  const [reviewError, setReviewError] = useState("");

  const [reviewRetry, setReviewRetry] = useState(0);

  const accessToken =
    localStorage.getItem("foodkindl_access") ||
    localStorage.getItem("access") ||
    localStorage.getItem("access_token") ||
    "";

  /* =========================================================
     CHECK TESTIMONIAL ELIGIBILITY
  ========================================================= */

  useEffect(() => {
    setReviewEligible(false);
    setReviewError("");

    if (!walkCompleted || !accessToken) {
      return;
    }

    const controller = new AbortController();

    async function checkReviewEligibility() {
      try {
        const response = await api.get(
          "/testimonials/eligibility/",
          {
            signal: controller.signal,
            timeout: 15000,
          }
        );

        if (controller.signal.aborted) return;

        const completedFeatures = Array.isArray(
          response.data?.completed_features
        )
          ? response.data.completed_features
          : [];

        setReviewEligible(
          completedFeatures.includes("food_walk")
        );
      } catch (err) {
        if (controller.signal.aborted) return;

        console.error(
          "Food Walk testimonial eligibility error:",
          err.response?.status || err.message
        );

        setReviewEligible(false);

        setReviewError(
          "Could not load the review form."
        );
      }
    }

    checkReviewEligibility();

    return () => controller.abort();
  }, [walkCompleted, accessToken, reviewRetry]);

  function resetReview() {
    setWalkCompleted(false);
    setReviewEligible(false);
    setReviewError("");
  }

  /* =========================================================
     CLEANUP
  ========================================================= */

  useEffect(() => {
    return () => {
      resumeRequest.current?.abort();

      buildRequest.current?.abort();

      if (gpsWatchRef.current !== null) {
        navigator.geolocation?.clearWatch(
          gpsWatchRef.current
        );
      }

      if (gpsTimerRef.current !== null) {
        window.clearTimeout(gpsTimerRef.current);
      }
    };
  }, []);

  /* =========================================================
     START LOCATION PREVIEW
  ========================================================= */

  const previewPosition = useMemo(() => {
    if (useGps && gps) {
      return {
        latitude: gps.latitude,
        longitude: gps.longitude,
      };
    }

    if (
      startPreview?.latitude != null &&
      startPreview?.longitude != null
    ) {
      return {
        latitude: startPreview.latitude,
        longitude: startPreview.longitude,
      };
    }

    return null;
  }, [useGps, gps, startPreview]);

  /* =========================================================
     NEARBY RESTAURANTS
  ========================================================= */

  useEffect(() => {
    if (!previewPosition) {
      setStartPlaces([]);
      setStartPlacesLoading(false);
      return;
    }

    const controller = new AbortController();

    setStartPlacesLoading(true);

    api
      .get("/foodwalk/nearby-restaurants/", {
        params: previewPosition,
        signal: controller.signal,
        timeout: 20000,
      })
      .then((response) => {
        if (controller.signal.aborted) return;

        setStartPlaces(
          Array.isArray(response.data?.places)
            ? response.data.places
            : []
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStartPlaces([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setStartPlacesLoading(false);
        }
      });

    return () => controller.abort();
  }, [previewPosition]);

  /* =========================================================
     GPS
  ========================================================= */

  function stopGpsSearch() {
    if (gpsWatchRef.current !== null) {
      navigator.geolocation.clearWatch(
        gpsWatchRef.current
      );
    }

    if (gpsTimerRef.current !== null) {
      window.clearTimeout(gpsTimerRef.current);
    }

    gpsWatchRef.current = null;
    gpsTimerRef.current = null;

    setGpsLoading(false);
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setError(
        "Location is not supported by this browser."
      );

      return;
    }

    stopGpsSearch();

    bestGpsRef.current = null;

    setGpsWarning("");
    setError("");
    setGpsLoading(true);

    function accept(candidate) {
      setGps(candidate);
      setCurrentLocation(candidate);
      setStartPreview(candidate);

      setUseGps(true);
      setData(null);
      setSelected([]);
      setRouteOptions({});

      if (candidate.accuracy > 100) {
        setGpsWarning(
          `Your location is accurate to approximately ${Math.round(
            candidate.accuracy
          )} metres. Enter your starting point manually if needed.`
        );
      } else {
        setGpsWarning("");
      }
    }

    gpsWatchRef.current =
      navigator.geolocation.watchPosition(
        ({ coords }) => {
          const candidate = {
            latitude: Number(coords.latitude),
            longitude: Number(coords.longitude),
            accuracy: Number(coords.accuracy),
          };

          if (
            ![
              candidate.latitude,
              candidate.longitude,
              candidate.accuracy,
            ].every(Number.isFinite)
          ) {
            return;
          }

          if (
            candidate.accuracy <
            (bestGpsRef.current?.accuracy ?? Infinity)
          ) {
            bestGpsRef.current = candidate;
          }

          if (candidate.accuracy <= 75) {
            accept(candidate);
            stopGpsSearch();
          }
        },

        (err) => {
          stopGpsSearch();

          if (bestGpsRef.current) {
            accept(bestGpsRef.current);
          } else {
            setError(
              err.code === 1
                ? "Location permission denied. Enter your starting point manually."
                : "GPS unavailable. Please enter your starting point."
            );
          }
        },

        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 12000,
        }
      );

    gpsTimerRef.current = window.setTimeout(() => {
      stopGpsSearch();

      if (bestGpsRef.current) {
        accept(bestGpsRef.current);
      } else {
        setError(
          "Unable to find your location. Please try again."
        );
      }
    }, 12000);
  }

  /* =========================================================
     BUILD FOOD WALK
  ========================================================= */

  async function build(event) {
    event.preventDefault();

    if (loading || gpsLoading) return;

    if ((!useGps && !start.trim()) || !end.trim()) {
      setError(
        "Please enter your starting point and destination."
      );

      return;
    }

    buildRequest.current?.abort();

    const controller = new AbortController();

    buildRequest.current = controller;

    setError("");
    setLoading(true);
    setData(null);
    setRouteOptions({});
    setSelected([]);
    setSelectedByMode({});
    setFocusedId(null);
    setPreview(null);

    resetReview();

    try {
      const origin =
        useGps && gps
          ? `${gps.latitude},${gps.longitude}`
          : start.trim();

      const results = await Promise.allSettled(
        ROUTE_MODES.map(async (routeMode) => {
          const response = await api.post(
            "/foodwalk/build-food-walk/",
            {
              start: origin,
              end: end.trim(),
              travel_mode: routeMode.value,
              budget_per_person: Number(budget),
              food_type: diet,
              restaurant_query: restaurantQuery.trim(),
              food_wish: wish.trim(),
            },
            {
              signal: controller.signal,
              timeout: 55000,
            }
          );

          if (
            !response.data ||
            typeof response.data !== "object" ||
            response.data.error
          ) {
            throw new Error(
              response.data?.error ||
                "Invalid route response."
            );
          }

          return [routeMode.value, response.data];
        })
      );

      if (controller.signal.aborted) return;

      const availableRoutes = Object.fromEntries(
        results
          .filter(
            (result) => result.status === "fulfilled"
          )
          .map((result) => result.value)
      );

      const failedModes = results
        .map((result, index) =>
          result.status === "rejected"
            ? ROUTE_MODES[index].label
            : null
        )
        .filter(Boolean);

      if (!Object.keys(availableRoutes).length) {
        const failed = results.find(
          (result) => result.status === "rejected"
        )?.reason;

        throw (
          failed ||
          new Error("No routes were returned.")
        );
      }

      const selections = Object.fromEntries(
        Object.entries(availableRoutes).map(
          ([routeMode, routeData]) => [
            routeMode,

            onlyOpen
              ? openRecommendations(routeData, budget)
              : (routeData.recommended_stops || []).slice(
                  0,
                  4
                ),
          ]
        )
      );

      const initialMode = availableRoutes[mode]
        ? mode
        : Object.keys(availableRoutes)[0];

      setRouteOptions(availableRoutes);
      setSelectedByMode(selections);
      setMode(initialMode);
      setData(availableRoutes[initialMode]);
      setSelected(selections[initialMode] || []);

      setBrowse(onlyOpen ? "all" : "recommended");

      if (failedModes.length) {
        setError(
          `${failedModes.join(
            ", "
          )} unavailable. You can use the other available routes.`
        );
      }
    } catch (err) {
      if (controller.signal.aborted) return;

      setError(
        err.response?.data?.error ||
          err.response?.data?.detail ||
          err.message ||
          "Unable to build your Food Walk."
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }

  /* =========================================================
     CHANGE TRAVEL MODE
  ========================================================= */

  function selectTravelMode(nextMode) {
    const nextRoute = routeOptions[nextMode];

    if (!nextRoute) return;

    setMode(nextMode);
    setData(nextRoute);

    const nextSelected =
      selectedByMode[nextMode] ||
      (onlyOpen
        ? openRecommendations(nextRoute, budget)
        : nextRoute.recommended_stops || []);

    setSelected(
      onlyOpen
        ? openPlaces(nextSelected)
        : nextSelected
    );

    setFocusedId(null);
    setPreview(null);
  }

  /* =========================================================
     RESTAURANT LIST
  ========================================================= */

  const allPlaces = useMemo(() => {
    const unique = new Map();

    [
      ...startPlaces,
      ...(data?.recommended_stops || []),
      ...(data?.other_places || []),
      ...(data?.places || []),
    ].forEach((p) => {
      if (p.id == null) return;

      const key = String(p.id);

      const previous = unique.get(key) || {};

      unique.set(key, {
        ...previous,
        ...p,
        near_start: Boolean(
          p.near_start || previous.near_start
        ),
      });
    });

    return [...unique.values()];
  }, [data, startPlaces]);

  const visiblePlaces = useMemo(
    () => (onlyOpen ? openPlaces(allPlaces) : allPlaces),
    [allPlaces, onlyOpen]
  );

  /* =========================================================
     OPEN NOW FILTER
  ========================================================= */

  function changeOpenFilter(enabled) {
    setOnlyOpen(enabled);
    setFocusedId(null);
    setPreview(null);

    if (enabled) {
      setBrowse("all");

      setSelected((previous) =>
        openPlaces(previous)
      );

      setSelectedByMode((previous) =>
        Object.fromEntries(
          Object.entries(previous).map(
            ([key, stops]) => [
              key,
              openPlaces(stops),
            ]
          )
        )
      );
    }
  }

  /* =========================================================
     TOTAL FOOD COST
  ========================================================= */

  const total = selected.reduce(
    (sum, p) =>
      sum + Number(p.estimated_cost || 0),
    0
  );

  /* =========================================================
     SEARCH AND SORT RESTAURANTS
  ========================================================= */

  const showPlaces = visiblePlaces
    .filter((p) => {
      const fits =
        !search ||
        `${p.name || ""} ${p.category || ""} ${
          p.cuisine || ""
        }`
          .toLowerCase()
          .includes(search.toLowerCase());

      const category = String(p.category || "")
        .toLowerCase()
        .replaceAll("é", "e");

      const categoryOk =
        categoryFilter === "all" ||
        category.includes(categoryFilter);

      const isSelected = selected.some((s) =>
        samePlace(s, p)
      );

      const isRecommended =
        p.is_requested_stop ||
        p.matches_food_wish ||
        p.near_start ||
        (data?.recommended_stops || []).some((s) =>
          samePlace(s, p)
        );

      return (
        fits &&
        categoryOk &&
        (browse === "all" ||
          (browse === "selected" && isSelected) ||
          (browse === "recommended" && isRecommended))
      );
    })
    .sort((a, b) => {
      if (sortBy === "rating") {
        return (
          Number(b.rating || 0) -
          Number(a.rating || 0)
        );
      }

      if (sortBy === "detour") {
        return (
          Number(a.distance_from_route_km ?? 99) -
          Number(b.distance_from_route_km ?? 99)
        );
      }

      return (
        Number(a.route_progress || 0) -
        Number(b.route_progress || 0)
      );
    });

  /* =========================================================
     ADD OR REMOVE FOOD STOP
  ========================================================= */

  function toggleStop(p) {
    const selectedNow = selected.some((s) =>
      samePlace(s, p)
    );

    if (selectedNow) {
      const nextSelected = selected.filter(
        (s) => !samePlace(s, p)
      );

      setSelected(nextSelected);

      setSelectedByMode((items) => ({
        ...items,
        [mode]: nextSelected,
      }));

      setError("");

      return;
    }

    if (onlyOpen && p.open_now !== true) {
      setError(
        "This restaurant is not confirmed open."
      );

      return;
    }

    if (selected.length >= 4) {
      setError("Maximum four food stops per journey.");
      return;
    }

    if (
      total + Number(p.estimated_cost || 0) >
        Number(budget) &&
      !window.confirm(
        "Adding this stop exceeds your estimated budget. Continue?"
      )
    ) {
      return;
    }

    const nextSelected = [...selected, p].sort(
      (a, b) =>
        Number(a.route_progress || 0) -
        Number(b.route_progress || 0)
    );

    setSelected(nextSelected);

    setSelectedByMode((items) => ({
      ...items,
      [mode]: nextSelected,
    }));

    setError("");
  }

  /* =========================================================
     GOOGLE MAPS DIRECTIONS
  ========================================================= */

  function googleDirectionsUrl() {
    if (!data) return "#";

    const googleMode =
      ROUTE_MODES.find(
        (item) => item.value === mode
      )?.mapsMode || "walking";

    function locationText(place, fallback) {
      if (place?.place_id && place?.name) {
        return place.name;
      }

      if (
        place?.latitude != null &&
        place?.longitude != null
      ) {
        return `${place.latitude},${place.longitude}`;
      }

      return place?.name || fallback;
    }

    const params = new URLSearchParams({
      api: "1",

      origin:
        useGps && gps
          ? `${gps.latitude},${gps.longitude}`
          : locationText(data.start, start),

      destination: locationText(data.end, end),

      travelmode: googleMode,
    });

    if (!useGps && data.start?.place_id) {
      params.set(
        "origin_place_id",
        data.start.place_id
      );
    }

    if (data.end?.place_id) {
      params.set(
        "destination_place_id",
        data.end.place_id
      );
    }

    if (selected.length) {
      const ids = selected.map(
        (p) =>
          p.place_id ||
          (String(p.id).startsWith("google-")
            ? String(p.id).slice(7)
            : "")
      );

      const hasAllIds = ids.every(Boolean);

      params.set(
        "waypoints",
        selected
          .map((p) =>
            hasAllIds && p.name
              ? p.name
              : p.latitude != null &&
                  p.longitude != null
                ? `${p.latitude},${p.longitude}`
                : p.name
          )
          .join("|")
      );

      if (hasAllIds) {
        params.set(
          "waypoint_place_ids",
          ids.join("|")
        );
      }
    }

    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  /* =========================================================
     VIEW JOURNEY
  ========================================================= */

  function journey() {
    if (!data) return;

    const candidates = visiblePlaces.map((p) => ({
      ...p,

      routeMinutes: Math.round(
        (Number(p.route_progress || 0) *
          Number(data.duration_minutes || 0)) /
          100
      ),

      stopMinutes: 30,

      estimatedCost: p.estimated_cost,
    }));

    navigate("/food-walk/journey", {
      state: {
        foodJourney: {
          origin: data.start?.name || start,
          destination: data.end?.name || end,
          travelMinutes: data.duration_minutes,
          travelMode: data.travel_mode || mode,
          mealPreference: meal,
          foodWish: wish,
          places: candidates,

          routeCoordinates:
            data.route?.coordinates || [],

          selectedIds: selected.map((p) =>
            String(p.id)
          ),

          budget: Number(budget),
        },
      },
    });
  }

  /* =========================================================
     START LIVE JOURNEY
  ========================================================= */

  function startLiveJourney() {
    if (!data || !selected.length) {
      setError(
        "Please select at least one food stop."
      );

      return;
    }

    try {
      const next = createJourney({
        start: data.start,
        end: data.end,
        selected,
        travelMode: data.travel_mode || mode,
      });

      if (
        (savedJourney || readSaved()) &&
        !window.confirm(
          "Starting a new walk will replace your saved walk. Continue?"
        )
      ) {
        return;
      }

      resumeRequest.current?.abort();

      setResuming(false);
      setResumeError("");

      stopGpsSearch();

      saveJourney(next);

      setSavedJourney(next);

      resetReview();

      setLiveJourney(next);
    } catch (err) {
      setError(
        err.message || "Unable to start Food Walk."
      );
    }
  }

  /* =========================================================
     RESUME SAVED JOURNEY
  ========================================================= */

  async function resumeLiveJourney() {
    if (resuming) return;

    const saved =
      savedJourney?.stops?.every((p) => point(p)) &&
      savedJourney.expiresAt > Date.now()
        ? savedJourney
        : readSaved();

    if (!saved) {
      clearSaved();

      setSavedJourney(null);

      setResumeError(
        "Your saved walk has expired. Build a new walk."
      );

      return;
    }

    const controller = new AbortController();

    resumeRequest.current?.abort();

    resumeRequest.current = controller;

    setResuming(true);
    setResumeError("");

    try {
      let next = saved;

      if (!saved.stops.every((p) => point(p))) {
        const response = await api.post(
          "/foodwalk/journey-stops/",
          {
            ids: saved.stops.map((p) => p.id),
          },
          {
            signal: controller.signal,
            timeout: 22000,
          }
        );

        const byId = new Map(
          (response.data?.places || []).map((p) => [
            String(p.id),
            p,
          ])
        );

        const stops = saved.stops.map((p) =>
          byId.get(String(p.id))
        );

        if (stops.some((p) => !p || !point(p))) {
          throw new Error(
            "Some food stops could not be restored."
          );
        }

        next = {
          ...saved,
          stops,
        };
      }

      if (controller.signal.aborted) return;

      stopGpsSearch();

      resetReview();

      setLiveJourney(next);
      setSavedJourney(next);
    } catch (err) {
      if (!controller.signal.aborted) {
        setResumeError(
          err.response?.data?.error ||
            err.message ||
            "Could not restore your walk."
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setResuming(false);
      }
    }
  }

  /* =========================================================
     DISCARD SAVED WALK
  ========================================================= */

  function discardJourney() {
    if (!window.confirm("Discard your saved Food Walk?")) {
      return;
    }

    resumeRequest.current?.abort();

    clearSaved();

    setSavedJourney(null);
    setResuming(false);
    setResumeError("");

    resetReview();
  }

  /* =========================================================
     LIVE JOURNEY
  ========================================================= */

  const activeTravelMode = data?.travel_mode || mode;

  if (liveJourney) {
    return (
      <FoodWalkLiveJourney
        initialJourney={liveJourney}

        onPause={(current) => {
          if (current.expiresAt > Date.now()) {
            saveJourney(current);
            setSavedJourney(current);
          } else {
            clearSaved();
            setSavedJourney(null);
          }

          resetReview();

          setLiveJourney(null);
        }}

        onFinish={() => {
          clearSaved();

          setSavedJourney(null);
          setLiveJourney(null);

          // Trigger the testimonial eligibility check.
          setWalkCompleted(true);
        }}
      />
    );
  }

  /* =========================================================
     FOOD WALK DASHBOARD
  ========================================================= */

  return (
    <main className="foodwalk fw-v2 fw-premium">

      <aside className="fw-panel">

        <div className="fw-brand">
          ♨ FoodKindl
          <span>MEET PEOPLE THROUGH FOOD</span>
        </div>

        <h1>Plan a Food Walk</h1>

        {/* =============================================
            FOOD WALK COMPLETION
        ============================================= */}

        {walkCompleted && (
          <div
            className="fw-alert"
            role="status"
            style={{
              marginBottom: "16px",
              padding: "16px",
              borderRadius: "14px",
              background: "#183426",
              border: "1px solid #397853",
              color: "#c2f2ce",
            }}
          >
            <strong>✓ Food Walk completed!</strong>

            <p style={{ margin: "6px 0 0" }}>
              We hope you enjoyed your food journey.
            </p>
          </div>
        )}

        {/* =============================================
            SHARE EXPERIENCE — TESTIMONIAL
        ============================================= */}

        {walkCompleted &&
          reviewEligible &&
          accessToken && (
            <div
              style={{
                width: "100%",
                marginTop: "16px",
                marginBottom: "24px",
                boxSizing: "border-box",
              }}
            >
              <ShareExperience
                feature="food_walk"
                eligible={reviewEligible}
                accessToken={accessToken}
              />
            </div>
          )}

        {walkCompleted &&
          accessToken &&
          reviewError && (
            <div className="fw-alert" role="alert">
              <p>{reviewError}</p>

              <button
                type="button"
                onClick={() =>
                  setReviewRetry((previous) => previous + 1)
                }
              >
                Retry
              </button>
            </div>
          )}

        {/* SAVED JOURNEY */}

        {savedJourney && (
          <div
            className="fw-alert"
            role="region"
            aria-label="Saved Food Walk"
          >
            <b>Continue your saved Food Walk</b>

            <p>
              Your visited and skipped stops are saved
              on this browser for up to 24 hours.
            </p>

            <button
              className="fw-build"
              type="button"
              disabled={resuming || loading}
              onClick={resumeLiveJourney}
            >
              {resuming
                ? "Restoring…"
                : "Resume Food Walk →"}
            </button>

            <button
              type="button"
              onClick={discardJourney}
            >
              Discard saved walk
            </button>
          </div>
        )}

        {resumeError && (
          <p className="fw-error" role="alert">
            {resumeError}
          </p>
        )}

        <p className="fw-subtitle">
          Choose your route and discover food stops
          that suit your cravings and budget.
        </p>

        {/* =============================================
            ROUTE FORM
        ============================================= */}

        <form onSubmit={build}>

          <div className="fw-field-heading">
            <b>1. Choose your route</b>
          </div>

          <div className="fw-field-heading">
            <b>📍 Starting point</b>

            {useGps && (
              <span className="fw-gps-chip">
                ● GPS selected
              </span>
            )}
          </div>

          {useGps ? (
            <div className="fw-gps-selected">
              Current location
              {" "}
              (±{Math.round(gps?.accuracy || 0)} m)

              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  stopGpsSearch();
                  setUseGps(false);
                  setStartPreview(null);
                  setGpsWarning("");
                  setData(null);
                  setSelected([]);
                }}
              >
                Enter manually
              </button>
            </div>
          ) : (
            <LocationInput
              label="Starting area"
              value={start}
              disabled={loading || gpsLoading}

              onChange={(value) => {
                setStart(value);
                setStartPreview(null);
                setData(null);
                setSelected([]);
              }}

              onChoose={(value) => {
                setStart(
                  value.display_name ||
                    value.label ||
                    ""
                );

                setStartPreview(value);
                setUseGps(false);
                setData(null);
                setSelected([]);
              }}
            />
          )}

          <button
            className="fw-location-button"
            type="button"
            disabled={gpsLoading || loading}
            onClick={useMyLocation}
          >
            {gpsLoading
              ? "Finding your location…"
              : "⌖ Use my current location"}
          </button>

          {gpsWarning && (
            <p className="fw-alert" role="status">
              {gpsWarning}
            </p>
          )}

          <LocationInput
            label="📍 Destination"
            value={end}
            disabled={loading}

            onChange={(value) => {
              setEnd(value);
              setData(null);
              setSelected([]);
            }}

            onChoose={(value) => {
              setEnd(
                value.display_name ||
                  value.label ||
                  ""
              );

              setData(null);
              setSelected([]);
            }}
          />

          {/* TRAVEL MODE */}

          <p className="fw-filter-label">
            How are you travelling?
          </p>

          <div className="fw-chips fw-mode-chips">
            {ROUTE_MODES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() =>
                  data
                    ? selectTravelMode(value)
                    : setMode(value)
                }
                disabled={
                  loading ||
                  (Boolean(data) && !routeOptions[value])
                }
                className={
                  activeTravelMode === value
                    ? "active"
                    : ""
                }
                aria-pressed={activeTravelMode === value}
              >
                {label}

                {data && !routeOptions[value]
                  ? " — unavailable"
                  : ""}
              </button>
            ))}
          </div>

          {/* FOOD PREFERENCES */}

          <div className="fw-field-heading">
            <b>2. Set your preferences</b>
          </div>

          <p className="fw-filter-label">
            Food preference
          </p>

          <div className="fw-chips">
            {FOOD_TYPES.map(([value, label]) => (
              <button
                type="button"
                key={value}
                disabled={loading}
                className={diet === value ? "active" : ""}
                onClick={() => setDiet(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <p className="fw-help-text">
            Confirm dietary requirements directly
            with the restaurant.
          </p>

          {/* OPEN NOW */}

          <p className="fw-filter-label">
            Restaurant opening status
          </p>

          <div
            className="fw-chips"
            role="group"
            aria-label="Restaurant opening status"
          >
            <button
              type="button"
              disabled={loading}
              aria-pressed={!onlyOpen}
              className={!onlyOpen ? "active" : ""}
              onClick={() => changeOpenFilter(false)}
            >
              All restaurants
            </button>

            <button
              type="button"
              disabled={loading}
              aria-pressed={onlyOpen}
              className={onlyOpen ? "active" : ""}
              onClick={() => changeOpenFilter(true)}
            >
              {onlyOpen ? "✓ Open now" : "🟢 Open now"}
            </button>
          </div>

          {onlyOpen && (
            <p className="fw-help-text">
              Only restaurants currently reported
              open are shown.
            </p>
          )}

          {/* BUDGET */}

          <label className="fw-budget-label">
            <span>Budget per person</span>
            <b>{money(budget)}</b>
          </label>

          <input
            className="fw-budget-range"
            type="range"
            aria-label="Budget per person"
            min="200"
            max="2000"
            step="100"
            value={budget}
            disabled={loading}
            onChange={(event) =>
              setBudget(Number(event.target.value))
            }
          />

          <div className="fw-range-ends">
            <span>₹200</span>
            <span>₹2,000</span>
          </div>

          {/* CRAVINGS */}

          <p className="fw-filter-label">
            What are you craving?
            <small> (optional)</small>
          </p>

          <div className="fw-chips fw-meals">
            {MEALS.map((value) => (
              <button
                type="button"
                key={value}
                disabled={loading}
                className={meal === value ? "active" : ""}
                onClick={() => {
                  const next =
                    meal === value ? "" : value;

                  setMeal(next);
                  setWish(next);
                }}
              >
                {value}
              </button>
            ))}
          </div>

          <label className="fw-field">
            Other cravings

            <input
              value={wish}
              maxLength={120}
              disabled={loading}
              onChange={(event) => {
                setWish(event.target.value);
                setMeal("");
              }}
              placeholder="e.g. Kerala meals, shawarma"
            />
          </label>

          <label className="fw-field">
            Must-visit restaurant
            <small> (optional)</small>

            <input
              value={restaurantQuery}
              maxLength={120}
              disabled={loading}
              onChange={(event) =>
                setRestaurantQuery(event.target.value)
              }
              placeholder="e.g. Nandhana Palace, Nagasandra"
            />
          </label>

          <p className="fw-help-text">
            We’ll look for this restaurant near your
            route and show the detour.
          </p>

          <button
            type="submit"
            className="fw-build"
            disabled={loading || gpsLoading || resuming}
          >
            {loading
              ? "Finding delicious stops…"
              : "➤ Build My Food Walk →"}
          </button>

        </form>

        {error && (
          <p className="fw-error" role="alert">
            {error}
          </p>
        )}

        <div className="fw-privacy-note">
          🔒 GPS is optional. You can enter both
          locations manually.
        </div>

      </aside>

      {/* =============================================
          MAP AND RESTAURANTS
      ============================================= */}

      <section className="fw-content">

        {data && (
          <div
            className="fw-route-choice-panel"
            style={{
              display: "grid",
              gap: 14,
              marginBottom: 18,
              padding: 18,
              border: "1px solid #603522",
              borderRadius: 16,
              background:
                "linear-gradient(145deg,#28150e,#160c08)",
            }}
          >
            <div>
              <h2>Choose your route</h2>

              <p>
                Compare walking, motorbike and driving
                routes. Your stops are saved separately
                for each travel mode.
              </p>
            </div>

            <div
              className="fw-chips fw-mode-chips"
              role="group"
              aria-label="Travel route options"
            >
              {ROUTE_MODES.map(({ value, label }) => {
                const route = routeOptions[value];

                return (
                  <button
                    key={value}
                    type="button"
                    disabled={!route}
                    aria-pressed={mode === value}
                    onClick={() => selectTravelMode(value)}
                    className={
                      mode === value ? "active" : ""
                    }
                  >
                    <span style={{ display: "block" }}>
                      {label}
                    </span>

                    <small
                      style={{
                        display: "block",
                        marginTop: 5,
                      }}
                    >
                      {route
                        ? `${route.distance_km} km · ${route.duration_minutes} min`
                        : "Unavailable"}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* GOOGLE MAP */}

        <div className="fw-map-stage">

          <GoogleFoodWalkMap
            route={data?.route?.coordinates || []}
            start={data?.start || startPreview}
            end={data?.end}
            places={visiblePlaces}
            selected={selected}
            travelMode={activeTravelMode}
            onToggle={data ? toggleStop : undefined}
            focusedId={focusedId}
            currentLocation={
              useGps ? currentLocation : null
            }
          />

          <div className="fw-map-tip">
            {data
              ? "🗺 Tap a restaurant marker to add or remove a food stop."
              : startPlacesLoading
                ? "Finding nearby restaurants…"
                : startPlaces.length
                  ? "Showing restaurants near your starting point."
                  : "Select a starting point to discover nearby restaurants."}
          </div>

          {data && (
            <a
              className="fw-journey"
              href={googleDirectionsUrl()}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex",
                marginTop: 10,
              }}
            >
              Open directions in Google Maps ↗
            </a>
          )}

          {/* MAP METRICS */}

          {data && (
            <div className="fw-floating-metrics">

              <span>
                <b>{data.distance_km} km</b>
                <small>Distance</small>
              </span>

              <span>
                <b>{data.duration_minutes} min</b>
                <small>Travel time</small>
              </span>

              <span>
                <b>{money(total)}</b>
                <small>Est. food cost</small>
              </span>

              <span>
                <b>{selected.length}</b>
                <small>Stops</small>
              </span>

            </div>
          )}

          {/* ROUTE STRIP */}

          {data && (
            <div className="fw-route-strip">

              <span>
                🟢 {short(data.start?.name || start)}
              </span>

              {selected.map((p, index) => (
                <span
                  key={p.id}
                  className="fw-route-stop"
                >
                  ● {index + 1}. {short(p.name)}
                </span>
              ))}

              <span>
                📍 {short(data.end?.name || end)}
              </span>

            </div>
          )}

        </div>

        {/* =============================================
            FOOD STOP RESULTS
        ============================================= */}

        {data ? (
          <div className="fw-results-premium">

            {data.warning && (
              <p className="fw-alert">
                {data.warning}
              </p>
            )}

            {data.food_preference_note && (
              <p className="fw-alert">
                {data.food_preference_note}
              </p>
            )}

            {(restaurantQuery.trim() || wish.trim()) && (
              <p className="fw-alert">
                Check each restaurant’s location and
                detour before adding it to your journey.
              </p>
            )}

            <div className="fw-results-columns">

              <div className="fw-recommendations">

                <div className="fw-recommend-head">

                  <div>
                    <h2>3. Choose your food stops</h2>

                    <p>
                      Search and add up to four food stops.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={journey}
                    className="fw-journey"
                  >
                    View journey →
                  </button>

                </div>

                {/* FILTERS */}

                <div className="fw-filter-toolbar">

                  <div className="fw-chips">

                    {[
                      ["recommended", "Recommended"],
                      ["all", "All places"],
                      ["selected", "My stops"],
                    ].map(([value, label]) => (
                      <button
                        type="button"
                        key={value}
                        onClick={() => setBrowse(value)}
                        className={
                          browse === value ? "active" : ""
                        }
                      >
                        {label}
                      </button>
                    ))}

                  </div>

                  <input
                    aria-label="Search restaurants"
                    placeholder="Search restaurants…"
                    value={search}
                    onChange={(event) =>
                      setSearch(event.target.value)
                    }
                  />

                  <select
                    aria-label="Restaurant type"
                    value={categoryFilter}
                    onChange={(event) =>
                      setCategoryFilter(event.target.value)
                    }
                  >
                    <option value="all">All types</option>
                    <option value="restaurant">
                      Restaurants
                    </option>
                    <option value="cafe">Cafés</option>
                    <option value="bakery">Bakeries</option>
                  </select>

                  <select
                    aria-label="Sort stops"
                    value={sortBy}
                    onChange={(event) =>
                      setSortBy(event.target.value)
                    }
                  >
                    <option value="route">
                      Along route
                    </option>

                    <option value="rating">
                      Highest rated
                    </option>

                    <option value="detour">
                      Shortest detour
                    </option>
                  </select>

                  <button
                    type="button"
                    className={
                      onlyOpen
                        ? "fw-open-toggle active"
                        : "fw-open-toggle"
                    }
                    aria-pressed={onlyOpen}
                    onClick={() =>
                      changeOpenFilter(!onlyOpen)
                    }
                  >
                    {onlyOpen
                      ? "✓ Open now only"
                      : "🟢 Open now"}
                  </button>

                </div>

                {/* RESTAURANT CARDS */}

                <div className="fw-photo-grid">

                  {showPlaces.length ? (
                    showPlaces.map((p) => {
                      const chosen = selected.some((s) =>
                        samePlace(s, p)
                      );

                      const photo =
                        p.photo_url ||
                        p.image_url ||
                        p.photoUrl;

                      const recommended = (
                        data.recommended_stops || []
                      ).some((s) => samePlace(s, p));

                      return (
                        <article
                          className="fw-photo-card"
                          key={p.id}
                        >

                          <div className="fw-photo-frame">

                            {photo && !imageFailed[p.id] ? (
                              <img
                                src={photo}
                                loading="lazy"
                                alt={`${p.name} restaurant`}
                                onError={() =>
                                  setImageFailed((previous) => ({
                                    ...previous,
                                    [p.id]: true,
                                  }))
                                }
                              />
                            ) : (
                              <div className="fw-photo-fallback">
                                <span>🍽️</span>

                                <small>
                                  Restaurant photo unavailable
                                </small>
                              </div>
                            )}

                            <span className="fw-photo-badge">
                              {chosen
                                ? "✓ On your walk"
                                : p.is_requested_stop
                                  ? "Your searched restaurant"
                                  : p.matches_food_wish
                                    ? "Matches your craving"
                                    : recommended
                                      ? "Recommended"
                                      : "Along route"}
                            </span>

                          </div>

                          <div className="fw-photo-content">

                            <div className="fw-photo-title">

                              <b>{p.name}</b>

                              {p.rating != null && (
                                <span>★ {p.rating}</span>
                              )}

                            </div>

                            <p>
                              {p.category || "Food stop"}

                              {p.cuisine
                                ? ` · ${p.cuisine}`
                                : ""}
                            </p>

                            <div className="fw-place-stats">

                              <span>
                                📍 {p.distance_from_route_km ?? "—"} km detour
                              </span>

                              <span>
                                {p.estimated_cost != null
                                  ? `💰 ~${money(p.estimated_cost)}`
                                  : "Price unavailable"}
                              </span>

                            </div>

                            <p className="fw-hours">
                              {p.open_now === true
                                ? "● Open now"
                                : p.open_now === false
                                  ? "● Closed now"
                                  : "Hours unavailable"}
                            </p>

                            <div className="fw-photo-actions">

                              <button
                                type="button"
                                onClick={() => {
                                  setFocusedId({
                                    id: p.id,
                                    request: Date.now(),
                                  });

                                  setPreview(p);
                                }}
                              >
                                Preview on map
                              </button>

                              <button
                                type="button"
                                className={
                                  chosen ? "chosen" : "add"
                                }
                                onClick={() => toggleStop(p)}
                              >
                                {chosen
                                  ? "✓ Remove stop"
                                  : "+ Add stop"}
                              </button>

                            </div>

                          </div>

                        </article>
                      );
                    })
                  ) : (
                    <div className="fw-empty-photo">
                      {onlyOpen
                        ? "No confirmed open restaurants match. Try turning off Open now."
                        : "No restaurants match these filters. Try All places."}
                    </div>
                  )}

                </div>

              </div>

              {/* =========================================
                  YOUR FOOD WALK ITINERARY
              ========================================= */}

              <aside className="fw-itinerary">

                <h2>Your Food Walk</h2>

                <div className="fw-itinerary-row">
                  🟢 <b>Start</b>

                  <span>
                    {short(data.start?.name || start)}
                  </span>
                </div>

                {selected.map((p, index) => (
                  <div
                    className="fw-itinerary-row"
                    key={p.id}
                  >
                    <span className="fw-stop-number">
                      {index + 1}
                    </span>

                    <b>{p.name}</b>

                    <button
                      type="button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => toggleStop(p)}
                    >
                      ×
                    </button>

                  </div>
                ))}

                <div className="fw-itinerary-row">
                  📍 <b>End</b>

                  <span>
                    {short(data.end?.name || end)}
                  </span>
                </div>

                <div className="fw-trip-summary">

                  <h3>Trip Summary</h3>

                  <p>
                    {data.distance_km} km ·{" "}
                    {data.duration_minutes} min
                  </p>

                  <p>
                    {selected.length} food stops ·{" "}
                    ~{money(total)}
                  </p>

                  {selected.some(
                    (p) => p.estimated_cost == null
                  ) && (
                    <small>
                      Stops without pricing are excluded
                      from the estimate.
                    </small>
                  )}

                  <button
                    className="fw-build"
                    type="button"
                    disabled={
                      resuming || !selected.length
                    }
                    onClick={startLiveJourney}
                  >
                    Start Food Walk →
                  </button>

                </div>

              </aside>

            </div>

            {/* MAP PREVIEW */}

            {preview && (
              <div
                className="fw-preview-toast"
                role="status"
              >
                Showing <b>{preview.name}</b> on the map

                <button
                  type="button"
                  onClick={() => setPreview(null)}
                >
                  Dismiss
                </button>
              </div>
            )}

          </div>
        ) : (
          <div className="fw-start-empty">

            <h2>
              Your next food adventure starts here
            </h2>

            <p>
              Choose your start and destination, then
              click Build My Food Walk to discover
              restaurants and cafés along your route.
            </p>

            <div className="fw-start-empty-icon">
              🍜 ☕ 🥘
            </div>

          </div>
        )}

      </section>

    </main>
  );
}