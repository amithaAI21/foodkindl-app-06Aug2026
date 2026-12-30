
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  ChefHat,
  ChevronRight,
  CircleUserRound,
  Home,
  Leaf,
  MapPin,
  MessageCircle,
  Newspaper,
  RefreshCw,
  Plus,
  ShieldAlert,
  Sparkles,
  UserPlus,
  UsersRound,
  Utensils,
  X,
  ArrowRight
} from "lucide-react";

import { Link, useSearchParams } from "react-router-dom";
import api from "../api";
import { useFoodKindlNotifications } from "../context/BookingNotifications";
import { useAuth } from "../context/AuthContext";
import PublicPosts from "../components/PublicPosts";
import KindliAssistant from "../components/KindliAssistant";
import MessagingInbox from "./MessagingInbox";
import PartnerRestaurants from "./PartnerRestaurants";

import "../styles/connect_dashboard.css";

const API_BASE = (
  import.meta.env.VITE_BACKEND_URL ||
  "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const navigation = [
  { to: "/", name: "Home", Icon: Home },
  { to: "/discover", name: "Feeds", Icon: Newspaper },
  { to: "/connect", name: "Connect", Icon: UsersRound },
  {
    to: "/connect-dashboard?tab=messages",
    name: "Messaging",
    Icon: MessageCircle
  },
  { to: "/ai-kitchen", name: "AI Kitchen", Icon: Sparkles },
  { to: "/food-invites", name: "Food Invites", Icon: ChefHat },
  { to: "/calendar", name: "Calendar", Icon: CalendarDays },
  { to: "/notifications", name: "Notifications", Icon: Bell },
  {
    to: "/sos-safety",
    name: "SOS Alert",
    Icon: ShieldAlert,
    danger: true
  },
  { to: "/profile", name: "Profile", Icon: CircleUserRound }
];

const experiences = [
  {
    to: "/cook-together",
    name: "Cook Together",
    caption: "Cook with others",
    Icon: ChefHat,
    tone: "terracotta"
  },
  {
    to: "/dine-out",
    name: "Dine & Connect",
    caption: "Find your next table",
    Icon: Utensils,
    tone: "gold"
  },
  {
    to: "/food-walk",
    name: "Food Walk",
    caption: "Discover local flavours",
    Icon: MapPin,
    tone: "green"
  },
  {
    to: "/ai-kitchen",
    name: "AI Kitchen",
    caption: "Cook with what you have",
    Icon: Sparkles,
    tone: "violet"
  }
];

function rows(response) {
  const data = response?.data?.results ?? response?.data;
  return Array.isArray(data) ? data : [];
}

function nameOf(member) {
  const full = String(
    member?.full_name ||
    member?.profile?.full_name ||
    ""
  ).trim();

  const parts = [
    member?.first_name,
    member?.last_name
  ].filter(Boolean).join(" ").trim();

  const username = String(member?.username || "").trim();

  return (
    full ||
    parts ||
    (username && !username.includes("@") ? username : "") ||
    "FoodKindl Member"
  );
}

function locationOf(member) {
  return [
    member?.profile?.locality,
    member?.profile?.city
  ].filter(Boolean).join(", ");
}

function isPartner(member) {
  return String(
    member?.profile?.account_type ||
    member?.account_type ||
    ""
  ).toLowerCase() === "partner";
}

function photoOf(member) {
  const value =
    member?.profile?.profile_image_1_url ||
    member?.profile?.profile_image_1 ||
    member?.profile_image_1_url ||
    member?.profile_image_1 ||
    "";

  if (typeof value !== "string" || !value) return "";

  if (
    /^(https?:|blob:)/i.test(value) ||
    value.startsWith("/.netlify/")
  ) {
    return value;
  }

  return API_BASE + (
    value.startsWith("/") ? value : "/" + value
  );
}

function Avatar({ member, size = "normal" }) {
  const url = photoOf(member);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  return url && !failed ? (
    <img
      className={`fkd-avatar fkd-avatar--${size}`}
      src={url}
      alt={nameOf(member)}
      onError={() => setFailed(true)}
    />
  ) : (
    <span
      className={`fkd-avatar fkd-avatar--${size}`}
      aria-hidden="true"
    >
      {nameOf(member).charAt(0).toUpperCase()}
    </span>
  );
}

function greeting() {
  const hour = new Date().getHours();

  return hour < 12
    ? "Good morning"
    : hour < 17
      ? "Good afternoon"
      : "Good evening";
}

function errorText(error) {
  const data = error?.response?.data;

  return (
    typeof data === "string"
      ? data
      : data?.receiver_id?.[0] ||
        data?.non_field_errors?.[0] ||
        data?.detail ||
        data?.message ||
        "Please try again."
  );
}

export default function ConnectDashboard() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const showingMessages =
    searchParams.get("tab") === "messages";

  const {
    unreadCount,
    failedSources: invitationFailures,
    bookingFailed
  } = useFoodKindlNotifications();

  const [counts, setCounts] = useState({
    members: null,
    incoming: null,
    accepted: null
  });

  const [incoming, setIncoming] = useState([]);
  const [messageUnread, setMessageUnread] = useState(null);
  const [incomingError, setIncomingError] = useState("");
  const [failed, setFailed] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // Restaurant directory visibility
  const [
    showPartnerRestaurants,
    setShowPartnerRestaurants
  ] = useState(false);

  const messageRevision = useRef(0);
  const revision = useRef(0);
  const incomingRevision = useRef(0);
  const fullLoadingRef = useRef(false);
  const actionLock = useRef(false);

  const userId = user?.id;

  const load = useCallback(async () => {
    const current = ++revision.current;

    incomingRevision.current += 1;
    fullLoadingRef.current = true;

    setLoading(true);

    const endpoints = [
      "/members/",
      "/connections/incoming/",
      "/connections/accepted/"
    ];

    const results = await Promise.allSettled(
      endpoints.map(url => api.get(url))
    );

    if (current !== revision.current) return;

    const [members, requests, accepted] = results.map(
      result =>
        result.status === "fulfilled"
          ? rows(result.value)
          : null
    );

    const uniqueMembers = members && new Set(
      members
        .filter(
          member =>
            member?.id != null &&
            !isPartner(member)
        )
        .map(member => String(member.id))
    );

    const visibleConnections = accepted && accepted.filter(
      connection => {
        const other =
          Number(connection?.sender?.id) === Number(userId)
            ? connection?.receiver
            : connection?.sender;

        return other && !isPartner(other);
      }
    );

    setCounts({
      members: uniqueMembers?.size ?? null,
      incoming: requests?.length ?? null,
      accepted: visibleConnections?.length ?? null
    });

    setIncoming(requests || []);

    setIncomingError(
      results[1].status === "rejected"
        ? String(errorText(results[1].reason))
        : ""
    );

    setFailed(
      endpoints.filter(
        (_, index) => results[index].status === "rejected"
      )
    );

    fullLoadingRef.current = false;
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    setCounts({
      members: null,
      incoming: null,
      accepted: null
    });

    setIncoming([]);
    setIncomingError("");
    setFailed([]);

    if (userId != null) {
      load();
    } else {
      setLoading(false);
    }

    return () => {
      revision.current += 1;
      incomingRevision.current += 1;
      fullLoadingRef.current = false;
    };
  }, [load, userId]);

  const refreshIncoming = useCallback(async () => {
    if (
      userId == null ||
      fullLoadingRef.current ||
      actionLock.current ||
      document.visibilityState === "hidden"
    ) {
      return;
    }

    const current = ++incomingRevision.current;

    try {
      const response = await api.get(
        "/connections/incoming/"
      );

      if (
        current !== incomingRevision.current ||
        actionLock.current
      ) {
        return;
      }

      const data = response?.data;

      if (
        !Array.isArray(data) &&
        !Array.isArray(data?.results)
      ) {
        throw new Error(
          "Unexpected incoming requests response."
        );
      }

      const incomingRows = rows(response);

      setIncoming(incomingRows);

      setCounts(previous => ({
        ...previous,
        incoming: incomingRows.length
      }));

      setIncomingError("");

      setFailed(previous =>
        previous.filter(
          url => url !== "/connections/incoming/"
        )
      );
    } catch (err) {
      if (
        current !== incomingRevision.current ||
        actionLock.current
      ) {
        return;
      }

      setCounts(previous => ({
        ...previous,
        incoming: null
      }));

      setIncomingError(String(errorText(err)));

      setFailed(previous => [
        ...new Set([
          ...previous,
          "/connections/incoming/"
        ])
      ]);
    }
  }, [userId]);

  useEffect(() => {
    if (userId == null) return;

    const refreshVisible = () => {
      if (document.visibilityState === "visible") {
        refreshIncoming();
      }
    };

    window.addEventListener("focus", refreshVisible);

    document.addEventListener(
      "visibilitychange",
      refreshVisible
    );

    const timer = window.setInterval(
      refreshVisible,
      30000
    );

    return () => {
      window.removeEventListener(
        "focus",
        refreshVisible
      );

      document.removeEventListener(
        "visibilitychange",
        refreshVisible
      );

      window.clearInterval(timer);
    };
  }, [refreshIncoming, userId]);

  const refreshMessageCount = useCallback(async () => {
    if (
      userId == null ||
      document.visibilityState === "hidden"
    ) {
      return;
    }

    const current = ++messageRevision.current;

    try {
      const { data } = await api.get(
        "/conversations/unread-count/"
      );

      if (current !== messageRevision.current) return;

      const count = Number(data?.unread_count);

      setMessageUnread(
        Number.isFinite(count) && count >= 0
          ? count
          : null
      );
    } catch {
      if (current === messageRevision.current) {
        setMessageUnread(null);
      }
    }
  }, [userId]);

  useEffect(() => {
    setMessageUnread(null);

    if (userId == null) return;

    refreshMessageCount();

    const timer = window.setInterval(
      refreshMessageCount,
      15000
    );

    window.addEventListener(
      "focus",
      refreshMessageCount
    );

    document.addEventListener(
      "visibilitychange",
      refreshMessageCount
    );

    return () => {
      messageRevision.current += 1;

      window.clearInterval(timer);

      window.removeEventListener(
        "focus",
        refreshMessageCount
      );

      document.removeEventListener(
        "visibilitychange",
        refreshMessageCount
      );
    };
  }, [refreshMessageCount, userId]);

  async function respond(id, action) {
    if (
      id == null ||
      actionLock.current ||
      loading
    ) {
      return;
    }

    actionLock.current = true;
    incomingRevision.current += 1;

    setBusy(id);
    setFeedback(null);

    try {
      await api.post(
        `/connections/${id}/${action}/`
      );

      setFeedback({
        type: "success",
        text:
          action === "accept"
            ? "Connection request accepted."
            : "Connection request declined."
      });

      await load();
    } catch (err) {
      setFeedback({
        type: "error",
        text: String(errorText(err))
      });
    } finally {
      actionLock.current = false;
      setBusy(null);
    }
  }

  const firstName = user
    ? nameOf(user).split(" ")[0]
    : "there";

  const stats = [
    {
      to: "/connect?tab=connections",
      name: "Connections",
      value: counts.accepted
    },
    {
      to: "/connect?tab=requests",
      name: "Requests",
      value: counts.incoming
    },
    {
      to: "/connect?tab=discover",
      name: "Members",
      value: counts.members
    }
  ];

  return (
    <div className="fkd-app">
      <div
        className={`fkd-layout${
          showingMessages
            ? " fkd-layout--messaging"
            : ""
        }`}
      >
        {/* LEFT SIDEBAR */}
        <aside
          className="fkd-sidebar"
          aria-label="Main navigation"
        >
          <nav className="fkd-nav">
            {navigation.map(
              ({ to, name, Icon, danger }) => {
                const connectItem = to === "/connect";

                const notificationItem =
                  to === "/notifications";

                const messagingItem =
                  to ===
                  "/connect-dashboard?tab=messages";

                const activeItem = showingMessages
                  ? messagingItem
                  : to === "/discover";

                const badgeCount = connectItem
                  ? Number(counts.incoming || 0)
                  : messagingItem
                    ? Number(messageUnread || 0)
                    : notificationItem
                      ? Number(unreadCount || 0)
                      : 0;

                const hasBadge = badgeCount > 0;

                const destination =
                  connectItem && hasBadge
                    ? "/connect?tab=requests"
                    : to;

                const accessibleLabel = connectItem
                  ? `Connect${
                      hasBadge
                        ? `, ${badgeCount} pending connection request${
                            badgeCount === 1 ? "" : "s"
                          }`
                        : ""
                    }`
                  : messagingItem
                    ? `Messaging${
                        hasBadge
                          ? `, ${badgeCount} unread message${
                              badgeCount === 1 ? "" : "s"
                            }`
                          : ""
                      }`
                    : notificationItem
                      ? `Notifications${
                          hasBadge
                            ? `, ${badgeCount} unread notifications`
                            : ""
                        }${
                          invitationFailures.length ||
                          bookingFailed
                            ? ", some updates unavailable"
                            : ""
                        }`
                      : undefined;

                return (
                  <Link
                    key={to}
                    to={destination}
                    className={`fkd-nav-link${
                      activeItem
                        ? " fkd-nav-active"
                        : ""
                    }${
                      danger
                        ? " fkd-nav-danger"
                        : ""
                    }${
                      hasBadge
                        ? " fk-nav-unread"
                        : ""
                    }`}
                    aria-current={
                      activeItem ? "page" : undefined
                    }
                    aria-label={accessibleLabel}
                  >
                    <Icon
                      size={20}
                      aria-hidden="true"
                    />

                    <span>{name}</span>

                    {hasBadge && (
                      <span
                        className="fk-notification-badge"
                        aria-hidden="true"
                      >
                        {badgeCount > 99
                          ? "99+"
                          : badgeCount}
                      </span>
                    )}
                  </Link>
                );
              }
            )}
          </nav>

          <div className="fkd-sidebar-foot">
            <Leaf size={18} />
            <span>
              Where food connects people and planet.
            </span>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <main className="fkd-main">
          {showingMessages ? (
            <>
              <Link
                to="/connect-dashboard"
                className="fkmi-dashboard-back"
              >
                ‹ Back to dashboard
              </Link>

              <MessagingInbox
                key={String(userId)}
                userId={userId}
                onUnreadChanged={refreshMessageCount}
              />
            </>
          ) : (
            <>
              {/* TOP HEADER */}
              <header className="fkd-top">
                <div>
                  <p className="fkd-page-label">
                    {showPartnerRestaurants
                      ? "Restaurants"
                      : "Feeds"}
                  </p>

                  <h1>
                    {showPartnerRestaurants
                      ? "Discover Partner Restaurants"
                      : `${greeting()}, ${firstName}!`}
                  </h1>

                  <p>
                    {showPartnerRestaurants
                      ? "Discover restaurants and explore new food experiences."
                      : "What food moment will you share today?"}
                  </p>

                  {!showPartnerRestaurants && (
                    <Link
                      to="/discover?createPost=true"
                      className="fkd-create-post-btn"
                    >
                      <Plus size={20} aria-hidden="true" />
                      <span>Share a food moment</span>
                    </Link>
                  )}

                  </div>

                <div className="fkd-top-actions">
                  <Link
                    to="/connect"
                    className="fkd-find-people-btn"
                    onClick={() =>
                      setShowPartnerRestaurants(false)
                    }
                  >
                    <UsersRound size={15} />
                    Find People
                  </Link>

                  <button
                    type="button"
                    className="fkd-find-people-btn"
                    onClick={() =>
                      setShowPartnerRestaurants(true)
                    }
                  >
                    <Utensils size={15} />
                    Find Partner Restaurants
                  </button>
                </div>
              </header>

              {/* RESTAURANT DIRECTORY OR DASHBOARD */}
              {showPartnerRestaurants ? (
                <PartnerRestaurants
                  onBack={() =>
                    setShowPartnerRestaurants(false)
                  }
                />
              ) : (
                <>
                  {feedback && (
                    <div
                      className={`fkd-alert fkd-alert--${feedback.type}`}
                      role={
                        feedback.type === "error"
                          ? "alert"
                          : "status"
                      }
                    >
                      <span>{feedback.text}</span>

                      <button
                        type="button"
                        onClick={() => setFeedback(null)}
                        aria-label="Dismiss"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  )}

                  {/* FEATURE CARD */}
                  <section
                    className="fkd-feature-card"
                    aria-labelledby="fkd-feature-title"
                  >
                    <img
                      src="/images/fkd-shared-table-v3.webp"
                      alt="Friends sharing a colourful home-cooked meal"
                    />

                    <div className="fkd-feature-content">
                      <span className="fkd-feature-kicker">
                        <Utensils size={16} />
                        Shared experiences
                      </span>

                      <h2 id="fkd-feature-title">
                        Make room at the table.
                      </h2>

                      <p>
                        Good meals bring people together.
                        Find someone to cook with or meet
                        over a meal.
                      </p>

                      <div className="fkd-feature-actions">
                        <Link
                          to="/dine-out"
                          className="fkd-primary"
                        >
                          Explore Dine & Connect
                          <ArrowUpRight size={16} />
                        </Link>

                        <Link
                          to="/cook-together"
                          className="fkd-text-link"
                        >
                          Cook Together
                          <ChevronRight size={16} />
                        </Link>
                      </div>
                    </div>
                  </section>

                  {/* MOBILE STATS */}
                  <section
                    className="fkd-mobile-circle"
                    aria-label="Your food circle"
                  >
                    {stats.map(stat => (
                      <Link
                        key={stat.to}
                        to={stat.to}
                      >
                        <strong>
                          {loading || stat.value == null
                            ? "—"
                            : stat.value}
                        </strong>

                        <span>{stat.name}</span>
                      </Link>
                    ))}
                  </section>

                  {/* COMMUNITY STORIES AND RESTAURANT MENUS */}

                  <section
                    className="fkd-feed"
                    aria-label="Community stories and restaurant menus"
                  >
                    <div className="fkd-feed-heading">
                      <div>
                        <h2>Community Stories & Menus</h2>

                        <p>
                          Explore food moments from our community
                          and delicious dishes from FoodKindl
                          partner restaurants.
                        </p>
                      </div>

                      <Link
                        to="/discover"
                        className="fkd-view-all"
                        aria-label="View all community stories"
                      >
                        <span className="fkd-view-all-desktop">
                          View all stories
                        </span>

                        <span className="fkd-view-all-mobile">
                          View all
                        </span>

                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    </div>

                    <div className="fkd-feed-content">
                      <PublicPosts
                        key="dashboard-mixed-feed"
                        dashboardPreview={true}
                        randomLimit={5}
                        includePartnerMenus={true}
                      />
                    </div>
                  </section>
                </>
              )}
            </>
          )}
        </main>

        {/* RIGHT SIDEBAR */}
        {!showingMessages && (
          <aside
            className="fkd-right"
            aria-label="Your community and experiences"
          >
            <section className="fkd-panel">
              <Link
                to="/profile"
                className="fkd-profile"
              >
                <Avatar
                  member={user}
                  size="large"
                />

                <div>
                  <h2>{nameOf(user)}</h2>

                  <p>
                    {user?.profile?.role ||
                      "Food Explorer"}
                  </p>

                  {locationOf(user) && (
                    <span className="fkd-location">
                      <MapPin size={13} />
                      {locationOf(user)}
                    </span>
                  )}
                </div>

                <ChevronRight
                  size={17}
                  className="fkd-chevron"
                />
              </Link>

              <div className="fkd-stats">
                {stats.map(stat => (
                  <Link
                    key={stat.to}
                    to={stat.to}
                  >
                    <strong>
                      {loading || stat.value == null
                        ? "—"
                        : stat.value}
                    </strong>

                    <span>{stat.name}</span>
                  </Link>
                ))}
              </div>

              {failed.length > 0 && (
                <div className="fkd-small-error">
                  Some community data is unavailable.

                  <button
                    onClick={load}
                    disabled={loading}
                    type="button"
                  >
                    <RefreshCw size={14} />
                    Retry
                  </button>
                </div>
              )}
            </section>

            {/* RECENT REQUESTS */}
            <section className="fkd-panel">
              <div className="fkd-panel-heading">
                <h2>
                  <UserPlus size={18} />
                  Recent requests
                </h2>

                <Link to="/connect?tab=requests">
                  View all
                </Link>
              </div>

              {loading ? (
                <p className="fkd-empty">
                  Checking requests…
                </p>
              ) : counts.incoming == null ? (
                <p
                  className="fkd-empty"
                  role="alert"
                >
                  Requests could not be loaded.
                  {incomingError}
                </p>
              ) : incoming.length === 0 ? (
                <p className="fkd-empty">
                  No new connection requests.
                </p>
              ) : (
                <div className="fkd-request-list">
                  {incoming.slice(0, 4).map(
                    connection =>
                      connection?.sender && (
                        <div
                          key={connection.id}
                          className="fkd-request"
                        >
                          <Link
                            to={`/connect/member/${connection.sender.id}`}
                            className="fkd-request-member"
                          >
                            <Avatar
                              member={connection.sender}
                            />

                            <span>
                              <strong>
                                {nameOf(connection.sender)}
                              </strong>

                              <small>
                                {locationOf(
                                  connection.sender
                                ) || "FoodKindl Member"}
                              </small>
                            </span>
                          </Link>

                          <div className="fkd-request-actions">
                            <button
                              className="fkd-accept"
                              type="button"
                              aria-label={`Accept ${nameOf(connection.sender)}`}
                              disabled={
                                busy != null || loading
                              }
                              onClick={() =>
                                respond(
                                  connection.id,
                                  "accept"
                                )
                              }
                            >
                              <Check size={16} />
                            </button>

                            <button
                              type="button"
                              aria-label={`Decline ${nameOf(connection.sender)}`}
                              disabled={
                                busy != null || loading
                              }
                              onClick={() =>
                                respond(
                                  connection.id,
                                  "decline"
                                )
                              }
                            >
                              <X size={16} />
                            </button>
                          </div>
                        </div>
                      )
                  )}
                </div>
              )}
            </section>

            {/* EXPERIENCES */}
            <section className="fkd-panel fkd-discovery-panel">
              <div className="fkd-panel-heading">
                <h2>Explore experiences</h2>
              </div>

              <div className="fkd-experiences">
                {experiences.map(
                  ({ to, name, caption, Icon, tone }) => (
                    <Link
                      key={to}
                      to={to}
                      className={`fkd-experience fkd-experience--${tone}`}
                    >
                      <span className="fkd-experience-icon">
                        <Icon size={21} />
                      </span>

                      <span>
                        <strong>{name}</strong>
                        <small>{caption}</small>
                      </span>

                      <ChevronRight size={17} />
                    </Link>
                  )
                )}
              </div>
            </section>

            <section className="fkd-planet">
              <Leaf size={24} />

              <div>
                <h2>People &amp; planet</h2>
                <p>
                  Eat consciously. Connect meaningfully.
                </p>
              </div>
            </section>
          </aside>
        )}
      </div>

      {!showingMessages && <KindliAssistant />}
    </div>
  );
}
