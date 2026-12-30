import React, {
  useState,
  useEffect,
  useRef,
} from "react";

import {
  Utensils,
  Bookmark,
  MapPin,
  Map as MapIcon,
  Search,
  Navigation,
  Share2,
} from "lucide-react";

import {
  errorText,
  mapsLink,
} from "./service";
import { call } from "./partnerService";
import { point, number } from "./partnerLogic";
import {
  PartnerBadge,
  PartnerPhoto,
  PartnerMenuLine,
  PartnerMenuPreview,
  PartnerResults,
} from "./PartnerCards";

import WalkMap from "./WalkMaps";
import WalkLoader from "./WalkLoader";
import Planner from "./Planner.jsx";

import "./walk.css";

import {
  Select,
  GPS,
  Results,
  share,
  price,
} from "./Shared";


/* ============================================================
   RESTAURANT PREVIEW
============================================================ */

function Preview({ p, save }) {
  const [details, set] = useState();
  const [err, warn] = useState("");

  return (
    <section className="wbox">

      <div className="wrow">

        <PartnerPhoto p={p} key={p.id + (p.partner_image_url || "")} />

        <div className="grow">

          <h2>{p.name}</h2>
          <PartnerBadge p={p} />
          <PartnerMenuLine p={p} />

          <p>
            {p.opened == null
              ? "Hours unknown"
              : p.opened
              ? "Open now"
              : "Closed now"}{" "}
            {number(p.km) != null ? ` · ${Number(p.km).toFixed(1)} km` : ""}
            {p.cost_source !== "dish" ? ` · ${price(p)}` : ""}
          </p>

                    {p.is_foodkindl_partner && p.opening_hours && (
            <p style={{
              color: "#e9b98f",
              fontSize: "14px",
              margin: "6px 0"
            }}>
              {p.opening_hours}
            </p>
          )}

          <small>{p.address}</small>

        </div>

      </div>


      {/* FoodKindl partner's own menu, without Google details lookups. */}
      <PartnerMenuPreview p={p} />

      {/* RESTAURANT DETAILS */}

      {!String(p.id).startsWith("partner-") && (
      <details
        onToggle={async (e) => {
          if (!e.target.open || details) return;

          try {
            set(await call("details", p));
            warn("");
          } catch (e) {
            warn(errorText(e));
          }
        }}
      >
        <summary>View details</summary>

        {err ||
          (!details ? (
            "Loading…"
          ) : (
            <>
              <p>
                {details.phone} ·{" "}
                {details.review_count ?? "—"} ratings
              </p>

              {details.opening_hours?.map((x) => (
                <div key={x}>{x}</div>
              ))}

              {/^https?:/.test(details.website) && (
                <a
                  href={details.website}
                  target="_blank"
                  rel="noreferrer"
                >
                  Restaurant website
                </a>
              )}
            </>
          ))}
      </details>
      )}


      {/* RESTAURANT ACTIONS */}

      <div className="wrow">

        <button onClick={() => save([p])}>
          <Bookmark />
          Save
        </button>

        <button onClick={() => share(mapsLink(p))}>
          <Share2 />
          Share
        </button>

        <a
          className="wcta"
          href={mapsLink(p)
            .replace("/search/", "/dir/")
            .replace("query=", "destination=")
            .replace(
              "query_place_id",
              "destination_place_id"
            )}
          target="_blank"
          rel="noreferrer"
        >
          <Navigation />
          Directions
        </a>

      </div>

    </section>
  );
}


/* ============================================================
   DEFAULT RESTAURANT FILTERS
============================================================ */

const defaults = {
  radius: 3,
  diet: "all",
  open: false,
  kind: "All",
  rating: 0,
  budget: 0,
  partnersOnly: false,
};


/* ============================================================
   NEAR ME
============================================================ */

function Nearby({ save }) {
  const [location, loc] = useState("");
  const [term, type] = useState("");

  const [f, filter] = useState(defaults);
  const [data, result] = useState();

  const [msg, warn] = useState("");
  const [busy, loading] = useState(false);

  const [sort, order] = useState("Nearest");
  const [page, setPage] = useState(0);

  const [id, pick] = useState();

  const request = useRef();


  /* ==========================================================
     RESET SEARCH
  ========================================================== */

  function reset() {
    request.current?.abort();

    loading(false);
    result(null);
    warn("");

    setPage(0);
    pick(null);
  }


  useEffect(() => {
    return () => request.current?.abort();
  }, []);


  /* ==========================================================
     FIND NEARBY RESTAURANTS
  ========================================================== */

  async function find(
    q = term,
    opts = f,
    center = location
  ) {
    reset();

    if (!center.trim()) {
      return warn("Use GPS or enter an area and city.");
    }

    const c = new AbortController();

    request.current = c;

    loading(true);

    try {
      const r = await call(
        "find",
        {
          center,
          term: q,
          ...opts,
        },
        c.signal
      );

      if (!c.signal.aborted) {
        result(r);

        if (r.partner_partial) {
          warn("Some partner matches could not be loaded. Regular results are still available.");
        } else if (r.partial) {
          warn("Some matches could not be loaded.");
        }
      }
    } catch (e) {
      if (!c.signal.aborted) {
        warn(errorText(e));
      }
    } finally {
      if (!c.signal.aborted) {
        loading(false);
      }
    }
  }


  /* ==========================================================
     APPLY RESTAURANT FILTERS
  ========================================================== */

  const rows = (data?.places || []).filter(
    (p) =>
      (!f.partnersOnly || p.is_foodkindl_partner === true) &&
      (!+f.rating || (number(p.rating) != null && Number(p.rating) >= +f.rating)) &&
      (!+f.budget || (number(p.cost) != null && Number(p.cost) <= +f.budget)) &&
      (f.kind === "All" || p.kind === f.kind)
  );


  /* ==========================================================
     SORT RESTAURANTS
  ========================================================== */

  if (sort === "Nearest") {
    rows.sort((a, b) => (number(a.km) ?? Infinity) - (number(b.km) ?? Infinity));
  }

  if (sort === "Rating") {
    rows.sort((a, b) => (number(b.rating) ?? -1) - (number(a.rating) ?? -1));
  }

  if (sort === "Price") {
    rows.sort(
      (a, b) =>
        (number(a.cost) ?? Infinity) -
        (number(b.cost) ?? Infinity)
    );
  }


  /* ==========================================================
     PAGINATION - MAXIMUM FIVE RESTAURANTS
  ========================================================== */

  const visible = rows.slice(
    page * 5,
    page * 5 + 5
  );

  const focus =
    visible.find((p) => p.id === id) ||
    visible[0];


  /* ==========================================================
     UPDATE FILTERS
  ========================================================== */

  function update(k, v) {
    const next = {
      ...f,
      [k]: v,
    };

    filter(next);
    setPage(0);
    pick(null);

    if (
      (data || busy) &&
      ["radius", "diet", "open", "budget"].includes(k)
    ) {
      find(term, next);
    }
  }


  const control = (k, title, options) => (
    <Select
      title={title}
      options={options}
      value={f[k]}
      onChange={(v) => update(k, v)}
    />
  );


  return (
    <>

      {/* ======================================================
          SEARCH SECTION
      ====================================================== */}

      <form
        className="wbox"
        onSubmit={(e) => {
          e.preventDefault();
          find();
        }}
      >

        <div className="wrow">

          <h1>Find food nearby</h1>


          {/* CURRENT LOCATION */}

          <GPS
            onSet={(v) => {
              loc(v);
              find(term, f, v);
            }}
          />


          {/* LOCATION INPUT */}

          <input
            className="grow"
            aria-label="Area"
            placeholder="Area or city"
            value={location}
            onChange={(e) => {
              reset();
              loc(e.target.value);
            }}
          />


          {/* FOOD CRAVING */}

          <input
            className="grow"
            aria-label="Craving"
            placeholder="Dish or restaurant"
            value={term}
            onChange={(e) => {
              reset();
              type(e.target.value);
            }}
          />


          {/* SEARCH BUTTON */}

          <button
            className="wcta"
            disabled={busy}
          >
            <Search />
            Find food
          </button>

        </div>


        {/* POPULAR FOOD OPTIONS */}

        <div className="wrow chips">

          Popular{" "}

          {[
            "Shawarma",
            "Biryani",
            "Dosa",
            "Coffee",
            "Pizza",
          ].map((x) => (
            <button
              type="button"
              key={x}
              aria-pressed={term === x}
              onClick={() => {
                type(x);
                find(x);
              }}
            >
              {x}
            </button>
          ))}

        </div>

      </form>


      {/* ======================================================
          NEAR ME MAIN LAYOUT
      ====================================================== */}

      <div className="wnear">


        {/* ====================================================
            LEFT SIDE FILTERS
        ==================================================== */}

        <aside className="wbox filters">

          <h2>Filters</h2>


          {/* SEARCH RADIUS */}

          {control("radius", "Radius", {
            1: "1 km",
            3: "3 km",
            5: "5 km",
            10: "10 km",
          })}


          {/* BUDGET */}

        {control("budget", "Budget\u00A0per\u00A0person\u00A0₹", {
            0: "Any budget",
            150: "₹150",
            200: "₹200",
            300: "₹300",
            500: "₹500",
            1000: "₹1,000",
          })}


          {/* FOOD PREFERENCE */}

          {control("diet", "Food preference", {
            all: "All food",
            veg: "Vegetarian",
            "non-veg": "Non-vegetarian",
          })}


          {/* RESTAURANT RATING */}

          {control("rating", "Rating", {
            0: "Any rating",
            3: "3★ & up",
            4: "4★ & up",
            4.5: "4.5★ & up",
          })}


          {/* RESTAURANT TYPE */}

          {control("kind", "Restaurant type", {
            All: "All places",
            Restaurant: "Restaurant",
            Cafe: "Café",
            Bakery: "Bakery",
          })}


          {/* OPEN NOW */}

          <label>
            <input
              type="checkbox"
              checked={f.open}
              onChange={(e) =>
                update("open", e.target.checked)
              }
            />{" "}
            Open now
          </label>


          
                {/* FOODKINDL PARTNER FILTER */}

                <label className="walk-partner-filter">
                  <input
                    type="checkbox"
                    checked={f.partnersOnly}
                    onChange={(e) =>
                      update("partnersOnly", e.target.checked)
                    }
                  />

                  <span>FoodKindl partners only</span>
                </label>


          {/* RESET FILTERS */}

          <button
            onClick={() => {
              filter(defaults);

              if (data || busy) {
                find(term, defaults);
              }
            }}
          >
            Reset filters
          </button>

        </aside>


        {/* ====================================================
            CENTER RESTAURANT RESULTS
        ==================================================== */}

        <section className="wbox">

          <div className="wrow">

            <h2 className="grow">
              {term || "Food"} nearby
            </h2>


            {/* SORT OPTIONS */}

            <Select
              title="Sort by"
              options={{
                Nearest: "Nearest",
                Relevance: "Relevance",
                Rating: "Rating",
                Price: "Price",
              }}
              value={sort}
              onChange={(v) => {
                order(v);
                pick(null);
                setPage(0);
              }}
            />

          </div>


          {/* LOADING AND ERROR MESSAGE */}

          <p role="status">
            {busy ? "Searching…" : msg}
          </p>


          {/* RESTAURANT LIST */}

          {data ? (
            <>

              {rows.some(p => p.is_foodkindl_partner) ? (
                <PartnerResults
                  rows={rows}
                  focus={focus}
                  page={page}
                  setPage={setPage}
                  onFocus={(p) => pick(p.id)}
                />
              ) : (
                <Results
                  rows={rows}
                  focus={focus}
                  page={page}
                  setPage={setPage}
                  onFocus={(p) => pick(p.id)}
                />
              )}


              {/* NO MATCHING RESTAURANTS */}

              {!rows.length && (
                <div className="wrow">

                  {+f.radius < 10 && (
                    <button
                      onClick={() =>
                        update(
                          "radius",
                          +f.radius < 5 ? 5 : 10
                        )
                      }
                    >
                      Expand search
                    </button>
                  )}

                  <button
                    onClick={() => {
                      type("");
                      filter(defaults);
                      find("", defaults);
                    }}
                  >
                    All nearby places
                  </button>

                </div>
              )}

            </>
          ) : (
            !busy && (
              <p>
                Choose your location and search for a dish.
              </p>
            )
          )}

        </section>


        {/* ====================================================
            RIGHT SIDE GOOGLE MAP
        ==================================================== */}

        <div>

          <WalkMap
            center={data?.center}
            places={visible}
            radius={+f.radius}
            active={focus?.id}
            onPick={(p) => pick(p.id)}
          />


          {/* SELECTED RESTAURANT PREVIEW */}

          {focus && (
            <Preview
              key={focus.id}
              p={focus}
              save={save}
            />
          )}

        </div>

      </div>

    </>
  );
}


/* ============================================================
   LOCAL STORAGE
============================================================ */

const storeKey = "foodkindl.walk.ids.v3";


/* ============================================================
   FOOD WALK DASHBOARD
============================================================ */

export default function FoodWalkDashboard() {
  const [visited, visit] = useState(false);
  const [plan, set] = useState(false);

  const [saved, show] = useState(false);

  const [status, note] = useState("");

  const [list, replace] = useState(() => {
    try {
      return (
        JSON.parse(
          localStorage.getItem(storeKey)
        ) || []
      );
    } catch {
      return [];
    }
  });


  /* ==========================================================
     SAVE JOURNEYS ON DEVICE
  ========================================================== */

  function persist(next) {
    try {
      localStorage.setItem(
        storeKey,
        JSON.stringify(next)
      );

      replace(next);

      note("Updated on this device.");
    } catch {
      note("Device storage unavailable.");
    }
  }


  /* ==========================================================
     SAVE RESTAURANT OR MULTIPLE STOPS
  ========================================================== */

  function save(places, mode = "walking", end, start) {
    const ids = places.map((p) => p.id);

    persist(
      [
        {
          ids,
          mode,
          originId: start?.place_id || undefined,
          destinationId: end?.place_id || undefined,
        },

        ...list.filter(
          (x) => x.ids.join() !== ids.join()
        ),
      ].slice(0, 20)
    );
  }


  /* ==========================================================
     RESTORE SAVED JOURNEY
  ========================================================== */

  async function restore(x) {
    try {
      const { places } = await call("restore", {
        ids: x.ids,
      });

      if (!places.length) throw new Error("No saved stops found.");

      function coordinate(p) {
        const location = point(p);
        if (!location) throw new Error("A saved stop has no valid location.");
        return `${location.latitude},${location.longitude}`;
      }

      const googleId = (p) => p.place_id ||
        (String(p.id).startsWith("google-") ? p.id.slice(7) : "");
      const travelmode = {
        car: "driving",
        walking: "walking",
        bike: "two-wheeler",
      }[x.mode] || "walking";

      if (x.destinationId) {
        const ids = places.map(googleId);
        const allGoogle = ids.every(Boolean);
        const params = new URLSearchParams({
          api: "1",
          destination: "place_id:" + x.destinationId,
          destination_place_id: x.destinationId,
          ...(x.originId ? {
            origin: "place_id:" + x.originId,
            origin_place_id: x.originId,
          } : {}),
          waypoints: places.map(p => allGoogle ? (p.name || coordinate(p)) : coordinate(p)).join("|"),
          travelmode,
          ...(allGoogle ? { waypoint_place_ids: ids.join("|") } : {}),
        });
        window.location.assign("https://www.google.com/maps/dir/?" + params);
        return;
      }

      if (places.length === 1) {
        window.location.assign(mapsLink(places[0]));
        return;
      }

      const destination = places.at(-1);
      const waypoints = places.slice(0, -1);
      const ids = waypoints.map(googleId);
      const allGoogle = ids.every(Boolean);
      const destId = googleId(destination);
      const params = new URLSearchParams({
        api: "1",
        destination: destId ? (destination.name || coordinate(destination)) : coordinate(destination),
        ...(destId ? { destination_place_id: destId } : {}),
        waypoints: waypoints.map(p => allGoogle ? (p.name || coordinate(p)) : coordinate(p)).join("|"),
        ...(allGoogle ? { waypoint_place_ids: ids.join("|") } : {}),
        travelmode,
      });
      window.location.assign("https://www.google.com/maps/dir/?" + params);
    } catch (e) {
      note(errorText(e));
    }
  }


  /* ==========================================================
     MAIN DASHBOARD UI
  ========================================================== */

  return (
    <main className="foodwalk3">

      <div className="wwrap">


        {/* ====================================================
            HEADER
        ==================================================== */}

        <header className="wrow">


          {/* EXISTING FOODKINDL LOGO */}

          <a
            href="/"
            className="brand grow"
          >
            <img
              src="/images/icon.png"
              alt="FoodKindl"
              style={{
                height: 44,
                maxWidth: 150,
                objectFit: "contain",
              }}
              onError={(e) => {
                e.currentTarget.style.display = "none";

                e.currentTarget.nextElementSibling.hidden =
                  false;
              }}
            />

            <span hidden>
              <Utensils />
              FoodKindl
            </span>

          </a>


          {/* SAVED JOURNEYS */}

          <button onClick={() => show(!saved)}>
            <Bookmark />
            Saved journeys
          </button>

        </header>


        {/* ====================================================
            STATUS MESSAGE
        ==================================================== */}

        {status && (
          <button onClick={() => note("")}>
            {status} ×
          </button>
        )}


        {/* ====================================================
            SAVED JOURNEYS LIST
        ==================================================== */}

        {saved && (
          <section className="wbox">

            Saved food stops on this device · excludes
            private start and end locations

            {list.map((x, i) => (
              <div
                className="wrow"
                key={i}
              >

                <button onClick={() => restore(x)}>
                  Open #{i + 1} · {x.ids.length} stop(s)
                  in Google Maps
                </button>

                <button
                  onClick={() =>
                    persist(
                      list.filter((y) => x !== y)
                    )
                  }
                >
                  Remove
                </button>

              </div>
            ))}

          </section>
        )}


        {/* ====================================================
            NAVIGATION TABS
        ==================================================== */}

        <nav className="wrow">


          {/* NEAR ME */}

          <button
            aria-pressed={!plan}
            onClick={() => set(false)}
          >
            <MapPin />
            Near me
          </button>


          {/* PLAN A FOOD WALK */}

          <button
            aria-pressed={plan}
            onClick={() => { visit(true); set(true); }}
          >
            <MapIcon />
            Food Trails
          </button>

        </nav>


        {/* ====================================================
            NEAR ME CONTENT
        ==================================================== */}

        <div hidden={plan}>

          <Nearby save={save} />

        </div>


        {/* ====================================================
            PLAN A FOOD WALK WITH KINDLI
        ==================================================== */}

        <div hidden={!plan}>

          {visited && (
            <WalkLoader title="Food Trails">
              <Planner save={save} active={plan} />
            </WalkLoader>
          )}

        </div>

      </div>

    </main>
  );
}