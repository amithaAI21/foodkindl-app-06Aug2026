/* ============================================================
   BASIC HELPERS
============================================================ */

export const text = (value) =>
  Array.isArray(value)
    ? value.join(" ")
    : String(value ?? "").trim();

export function number(value) {
  if (value == null || text(value) === "") {
    return null;
  }

  const n = Number(value);

  return Number.isFinite(n) ? n : null;
}

/* ============================================================
   LOCATION COORDINATES
============================================================ */

export function point(value) {
  if (!value) return null;

  if (typeof value === "string") {
    const parts = value.trim().split(",");

    if (parts.length !== 2) return null;

    value = {
      latitude: parts[0],
      longitude: parts[1],
    };
  }

  const latitude = number(
    value.latitude ?? value.lat
  );

  const longitude = number(
    value.longitude ?? value.lng ?? value.lon
  );

  if (
    latitude == null ||
    longitude == null ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180 ||
    (!latitude && !longitude)
  ) {
    return null;
  }

  return {
    latitude,
    longitude,
  };
}

/* ============================================================
   DISTANCE CALCULATION
============================================================ */

export function kmBetween(a, b) {
  a = point(a);
  b = point(b);

  if (!a || !b) return Infinity;

  const rad = Math.PI / 180;

  const x =
    (b.latitude - a.latitude) * rad;

  const y =
    (b.longitude - a.longitude) * rad;

  const h =
    Math.sin(x / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(y / 2) ** 2;

  return (
    6371.0088 *
    2 *
    Math.asin(
      Math.sqrt(Math.max(0, Math.min(1, h)))
    )
  );
}

const normalized = (value) =>
  text(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/* ============================================================
   FOOD TYPE
============================================================ */

export function foodKind(value) {
  const v = normalized(value);

  if (
    [
      "non veg",
      "non vegetarian",
      "nonvegetarian",
      "nonveg",
      "meat",
      "chicken",
      "fish",
    ].includes(v)
  ) {
    return "non-veg";
  }

  if (
    ["veg", "vegetarian", "vegan"].includes(v)
  ) {
    return "veg";
  }

  return "";
}

function placeKind(value) {
  const v = normalized(value);

  if (
    v === "cafe" ||
    v === "café" ||
    v === "coffee shop"
  ) {
    return "Cafe";
  }

  if (v === "bakery") {
    return "Bakery";
  }

  if (
    v.includes("restaurant") ||
    v === "hotel" ||
    v === "diner"
  ) {
    return "Restaurant";
  }

  return text(value) || "Other";
}

/* ============================================================
   PARTNER IMAGE URL
============================================================ */

export function publicImage(value) {
  const path = text(value);

  if (!path) return "";

  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  if (path.startsWith("/.netlify/")) {
    return path;
  }

  if (
    /^[a-z][a-z0-9+.-]*:/i.test(path) ||
    path.startsWith("//")
  ) {
    return "";
  }

  const base = (
    import.meta.env.VITE_BACKEND_URL ||
    "https://foodkindl-25aug-uns4.onrender.com"
  )
    .replace(/\/+$/, "")
    .replace(/\/api$/i, "");

  return base + "/" + path.replace(/^\/+/, "");
}

/* ============================================================
   AVAILABLE MENU ITEMS
============================================================ */

function availableItems(record) {
  return (
    Array.isArray(record.menu_items)
      ? record.menu_items
      : []
  )
    .filter(
      (item) =>
        item && item.is_available !== false
    )
    .map((item) => ({
      ...item,
      price: number(item.price),
    }));
}

/* ============================================================
   MATCH FOOD CRAVINGS AND MENU ITEMS
============================================================ */

export function menuMatches(
  record,
  query,
  diet = "all"
) {
  const words = normalized(query)
    .split(" ")
    .filter(Boolean);

  const general = new Set([
    "food",
    "restaurants",
    "restaurant",
    "places",
    "nearby",
    "and",
  ]);

  const placeTerms = new Set([
    "cafes",
    "cafe",
    "café",
    "bakery",
    "bakeries",
  ]);

  const kind = placeKind(record.restaurant_type);

  const wantsCafe = words.some((word) =>
    ["cafes", "cafe", "café"].includes(word)
  );

  const wantsRestaurant = words.some((word) =>
    ["restaurants", "restaurant"].includes(word)
  );

  const wantsBakery = words.some((word) =>
    ["bakeries", "bakery"].includes(word)
  );

  if (
    wantsCafe ||
    wantsBakery ||
    wantsRestaurant
  ) {
    if (
      !(
        (wantsCafe && kind === "Cafe") ||
        (wantsRestaurant &&
          kind === "Restaurant") ||
        (wantsBakery && kind === "Bakery")
      )
    ) {
      return [];
    }
  }

  const terms = words.filter(
    (word) =>
      !general.has(word) &&
      !placeTerms.has(word)
  );

  const business = normalized(
    [
      record.name,
      record.cuisine,
      record.description,
      record.locality,
      record.city,
      record.restaurant_type,
    ]
      .map(text)
      .join(" ")
  );

  const meals = new Set([
    "lunch",
    "dinner",
    "breakfast",
    "brunch",
    "snacks",
    "snack",
  ]);

  return availableItems(record)
    .filter((item) => {
      if (
        diet !== "all" &&
        diet &&
        foodKind(item.food_type) !== diet
      ) {
        return false;
      }

      const itemText = normalized(
        [
          item.name,
          item.description,
          item.category,
          item.food_type,
        ]
          .map(text)
          .join(" ")
      );

      return terms.every((word) => {
        if (
          word === "lunch" ||
          word === "dinner"
        ) {
          return (
            itemText.includes(word) ||
            normalized(item.category) ===
              "main course"
          );
        }

        if (
          word === "breakfast" ||
          word === "brunch"
        ) {
          return (
            itemText.includes(word) ||
            /\b(dosa|idli|appam|puttu|upma|poha|vada|toast|porridge)\b/.test(
              itemText
            ) ||
            (
              word === "brunch" &&
              normalized(item.category) ===
                "main course"
            )
          );
        }

        if (
          word === "snacks" ||
          word === "snack"
        ) {
          return /\b(snack|snacks|starter|starters|tea|coffee|samosa|pakora|momos)\b/.test(
            itemText
          );
        }

        if (meals.has(word)) {
          return itemText.includes(word);
        }

        return (
          business + " " + itemText
        ).includes(word);
      });
    })
    .sort(
      (a, b) =>
        Number(Boolean(b.is_popular)) -
          Number(Boolean(a.is_popular)) ||
        (a.price ?? Infinity) -
          (b.price ?? Infinity)
    );
}

/* ============================================================
   GOOGLE PLACE ID
============================================================ */

function googleId(p) {
  const value = text(
    p.place_id ||
      p.google_place_id ||
      (
        text(p.id).startsWith("google-")
          ? text(p.id).slice(7)
          : ""
      )
  );

  return /^[\w-]+$/.test(value)
    ? value
    : "";
}

/* ============================================================
   ROUTE POSITION AND DISTANCE FROM ROUTE
============================================================ */

export function routeProjection(place, line) {
  const here = point(place);

  if (
    !here ||
    !Array.isArray(line) ||
    line.length < 2
  ) {
    return null;
  }

  const pts = line
    .map((pair) =>
      Array.isArray(pair)
        ? point({
            latitude: pair[1],
            longitude: pair[0],
          })
        : point(pair)
    )
    .filter(Boolean);

  if (pts.length < 2) return null;

  const rad = Math.PI / 180;

  const scaleX =
    6371.0088 *
    rad *
    Math.cos(here.latitude * rad);

  const scaleY = 6371.0088 * rad;

  const segments = [];

  let total = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];

    const ax =
      (a.longitude - here.longitude) * scaleX;

    const ay =
      (a.latitude - here.latitude) * scaleY;

    const dx =
      (b.longitude - a.longitude) * scaleX;

    const dy =
      (b.latitude - a.latitude) * scaleY;

    const len = Math.hypot(dx, dy);

    if (len === 0) continue;

    segments.push({
      ax,
      ay,
      dx,
      dy,
      len,
      start: total,
    });

    total += len;
  }

  if (!total) return null;

  let best = null;

  for (const segment of segments) {
    const {
      ax,
      ay,
      dx,
      dy,
      len,
      start,
    } = segment;

    const raw =
      -(ax * dx + ay * dy) / (len * len);

    const t = Math.max(0, Math.min(1, raw));

    const offset = Math.hypot(
      ax + dx * t,
      ay + dy * t
    );

    if (!best || offset < best.offset) {
      best = {
        offset,

        progress:
          (start + len * t) / total,

        outside:
          (start === 0 && raw < 0) ||
          (start + len === total && raw > 1),
      };
    }
  }

  return best;
}

/* ============================================================
   RESTAURANT OPENING AND CLOSING HOURS
============================================================ */

function timeToMinutes(value) {
  if (
    typeof value !== "string" ||
    !/^\d{1,2}:\d{2}(?::\d{2})?$/.test(value)
  ) {
    return null;
  }

  const [hours, minutes] = value
    .split(":")
    .map(Number);

  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  return hours * 60 + minutes;
}

/* ============================================================
   CHECK WHETHER PARTNER RESTAURANT IS OPEN
============================================================ */

export function partnerOpenAt(
  record,
  timestamp = Date.now()
) {
  const opening = timeToMinutes(
    record.opening_time
  );

  const closing = timeToMinutes(
    record.closing_time
  );

  if (
    opening === null ||
    closing === null ||
    opening === closing
  ) {
    return null;
  }

  const parts = new Intl.DateTimeFormat(
    "en-GB",
    {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }
  ).formatToParts(new Date(timestamp));

  const hours = Number(
    parts.find(
      (p) => p.type === "hour"
    ).value
  );

  const minutes = Number(
    parts.find(
      (p) => p.type === "minute"
    ).value
  );

  const current = hours * 60 + minutes;

  // Restaurant closes after midnight.
  // Example: 10:00 AM to 12:30 AM.

  if (closing < opening) {
    return (
      current >= opening ||
      current < closing
    );
  }

  return (
    current >= opening &&
    current < closing
  );
}

/* ============================================================
   CONVERT 24-HOUR TIME TO AM / PM
============================================================ */

export function formatPartnerTime(value) {
  const minutes = timeToMinutes(value);

  if (minutes === null) return "";

  const hour = Math.floor(minutes / 60);

  const minute = minutes % 60;

  return `${hour % 12 || 12}:${String(
    minute
  ).padStart(2, "0")} ${
    hour >= 12 ? "PM" : "AM"
  }`;
}

/* ============================================================
   CREATE PARTNER RESTAURANT RESULT
============================================================ */

export function makePartnerPlace(
  record,
  context = {},
  google = null
) {
  const coords =
    point(google) || point(record);

  if (!coords || !record.id) {
    return null;
  }

  const all = availableItems(record);

  const matches = menuMatches(
    record,
    context.term,
    context.diet || "all"
  );

  if (
    !google &&
    !matches.length &&
    !context.restoring
  ) {
    return null;
  }

  const exact = normalized(context.term)
    .split(" ")
    .filter(Boolean)
    .some(
      (word) =>
        ![
          "food",
          "restaurant",
          "restaurants",
          "places",
          "nearby",
          "cafes",
          "cafe",
          "café",
          "bakery",
          "bakeries",
          "and",
        ].includes(word)
    );

  const matchingDish = matches[0] || null;

  const priced = matches.filter(
    (x) => x.price != null && x.price >= 0
  );

  const affordable = number(context.budget);

  const budgetMatch =
    affordable > 0
      ? priced.find(
          (item) => item.price <= affordable
        )
      : null;

  const selectedDish =
    budgetMatch || matchingDish;

  const gId =
    googleId(google || {}) ||
    googleId(record);

  const partnerId = String(record.id);

  const estimated = number(
    record.average_cost_for_two
  );

  const existingCost = number(google?.cost);

  const dishPrice = exact
    ? number(selectedDish?.price)
    : null;

  const cost =
    dishPrice ??
    existingCost ??
    (estimated > 0 ? estimated / 2 : null);

  /* ROUTE FILTER */

  const projection = routeProjection(
    coords,
    context.line
  );

  if (
    !google &&
    Array.isArray(context.line) &&
    context.line.length > 1 &&
    (
      !projection ||
      projection.outside ||
      projection.offset >
        Number(context.radius || 3)
    )
  ) {
    return null;
  }

  /* RESTAURANT OPEN STATUS */

  const opened =
    partnerOpenAt(record) ??
    google?.opened ??
    null;

  if (context.open && opened !== true) {
    return null;
  }

  /* RESTAURANT IMAGE */

  const image =
    publicImage(selectedDish?.image_url) ||
    publicImage(record.image_url);

  /* FINAL RESTAURANT OBJECT */

  return {
    ...(google || {}),

    ...coords,

    id:
      google?.id ||
      (
        gId
          ? "google-" + gId
          : "partner-" + partnerId
      ),

    ...(gId ? { place_id: gId } : {}),

    partner_id: record.id,

    is_foodkindl_partner: true,

    name:
      record.name ||
      google?.name ||
      "Restaurant",

    address:
      record.address ||
      google?.address ||
      [record.locality, record.city]
        .filter(Boolean)
        .join(", "),

    kind:
      google?.kind ||
      placeKind(record.restaurant_type),

    rating:
      number(google?.rating) ??
      number(record.rating),

    km:
      number(google?.km) ??
      number(record.km) ??
      (
        point(context.center)
          ? kmBetween(context.center, coords)
          : null
      ),

    cost,

    cost_source:
      dishPrice != null
        ? "dish"
        : "estimate",

    /* OPENING AND CLOSING HOURS */

    opened,

    opening_time: record.opening_time || null,

    closing_time: record.closing_time || null,

    opening_hours:
      timeToMinutes(record.opening_time) !== null &&
      timeToMinutes(record.closing_time) !== null
        ? `${formatPartnerTime(
            record.opening_time
          )} – ${formatPartnerTime(
            record.closing_time
          )}`
        : null,

    periods: google?.periods || [],

    veg:
      google?.veg ??
      (
        matches.some(
          (x) => foodKind(x.food_type) === "veg"
        )
          ? true
          : null
      ),

    /* ROUTE POSITION */

    ...(
      projection &&
      (!google || number(google.progress) == null)
        ? {
            progress: projection.progress,

            offset: +projection.offset.toFixed(2),
          }
        : {}
    ),

    /* RESTAURANT MENU */

    menu_items: all,

    matching_menu_items: matches,

    matched_dish: selectedDish,

    partner_image_url: image,

    partner_restaurant_image_url:
      publicImage(record.image_url),
  };
}

/* ============================================================
   MERGE GOOGLE AND FOODKINDL PARTNER RESTAURANTS
============================================================ */

export function mergePlaces(
  normal,
  partners,
  context = {}
) {
  const places = [
    ...(Array.isArray(normal) ? normal : []),
  ];

  const matched = new Set();

  for (const record of partners || []) {
    const pCoords = point(record);

    if (!pCoords) continue;

    const gId = googleId(record);

    const index = places.findIndex(
      (item, i) =>
        !matched.has(i) &&
        !item.is_foodkindl_partner &&
        (
          (gId && googleId(item) === gId) ||
          (
            normalized(item.name) &&
            normalized(item.name) ===
              normalized(record.name) &&
            kmBetween(item, record) <= 0.075
          )
        )
    );

    if (index >= 0) {
      const merged = makePartnerPlace(
        record,
        context,
        places[index]
      );

      if (merged) {
        places[index] = merged;

        matched.add(index);
      }

      continue;
    }

    if (
      (context.routeSearch ||
        context.line?.length > 1) &&
      !gId &&
      !context.allowLocalRouteStops
    ) {
      continue;
    }

    const local = makePartnerPlace(
      record,
      context
    );

    if (
      local &&
      !places.some(
        (item) => item.id === local.id
      )
    ) {
      places.push(local);
    }
  }

  return places;
}