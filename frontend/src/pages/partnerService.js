import api from "../api";
import { call as existingCall } from "./service";

import {
  point,
  makePartnerPlace,
  mergePlaces,
} from "./partnerLogic";

const endpoint = "/partner/foodwalk-menus/";

const localRouteStops =
  import.meta.env.VITE_FOODWALK_ALLOW_LOCAL_PARTNER_STOPS !== "false";

async function menuRecords(params, signal) {
  const { data } = await api.get(endpoint, {
    params,
    signal,
    timeout: 15000,
  });

  if (!Array.isArray(data?.results)) {
    throw new Error("Invalid partner menu response.");
  }

  return {
    records: data.results,
    partial: Boolean(data.partial),
  };
}

/* ============================================================
   RESTORE SAVED RESTAURANTS
============================================================ */

async function restore(body, signal) {
  const ids = Array.isArray(body?.ids) ? body.ids : [];

  const partnerIds = ids.filter((id) =>
    /^partner-\d+$/.test(String(id))
  );

  if (!partnerIds.length) {
    return existingCall("restore", body, signal);
  }

  const others = ids.filter(
    (id) => !partnerIds.includes(id)
  );

  const [locals, google] = await Promise.all([
    menuRecords(
      {
        ids: partnerIds.map((id) => id.slice(8)).join(","),
      },
      signal
    ),

    others.length
      ? existingCall(
          "restore",
          { ...body, ids: others },
          signal
        )
      : Promise.resolve({ places: [] }),
  ]);

  const records = locals.records
    .map((record) =>
      makePartnerPlace(record, { restoring: true })
    )
    .filter(Boolean);

  const byId = new Map([
    ...(google.places || []).map((p) => [p.id, p]),

    ...records.map((p) => [
      "partner-" + p.partner_id,
      p,
    ]),
  ]);

  const places = ids
    .map((id) => byId.get(id))
    .filter(Boolean);

  if (places.length !== ids.length) {
    throw new Error(
      "One or more saved stops are no longer available."
    );
  }

  return {
    ...google,
    places,
  };
}

/* ============================================================
   FOOD WALK PARTNER API
============================================================ */

export async function call(action, body = {}, signal) {
  if (action === "restore") {
    return restore(body, signal);
  }

  if (
    action === "details" &&
    String(body.id).startsWith("partner-")
  ) {
    return {
      phone: "",
      opening_hours: [],
      website: "",
      review_count: null,
      menu_items: body.menu_items || [],
    };
  }

  if (action !== "find") {
    return existingCall(action, body, signal);
  }

  const {
    partnersOnly,
    partnerBudget,
    routeSearch,
    ...request
  } = body;

  const response = await existingCall(
    "find",
    request,
    signal
  );

  if (signal?.aborted) {
    return response;
  }

  const center =
    point(response.center) ||
    point(request.center);

  const radius = Math.min(
    10,
    Math.max(0.1, Number(request.radius) || 3)
  );

  if (!center) {
    return {
      ...response,
      partner_partial: true,
    };
  }

  try {
    const { records, partial } = await menuRecords(
      {
        lat: center.latitude,
        lng: center.longitude,
        radius,
      },
      signal
    );

    const places = mergePlaces(
      response.places,
      records,
      {
        ...request,
        center,
        radius,
        budget: partnerBudget ?? request.budget,

        routeSearch: Boolean(routeSearch),

        allowLocalRouteStops: localRouteStops,
      }
    );

    return {
      ...response,
      places,
      partner_partial: partial,
    };
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }

    console.warn(
      "FoodKindl partner search unavailable:",
      err?.response?.status || err?.message
    );

    // Normal restaurant search continues even if
    // the partner API is temporarily unavailable.

    return {
      ...response,
      partner_partial: true,
    };
  }
}