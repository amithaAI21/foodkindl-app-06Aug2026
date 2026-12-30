
import {
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";

import {
  Globe2,
  Heart,
  MessageCircle,
  RefreshCw,
  ArrowRight,
  MapPin,
  Image as ImageIcon,
} from "lucide-react";

import { Link } from "react-router-dom";

import api from "../api";
import "../styles/public_posts.css";

// ============================================================
// CONFIGURATION
// ============================================================

const API_BASE = (
  import.meta.env.VITE_BACKEND_URL ||
  "https://foodkindl-25aug-uns4.onrender.com"
).replace(/\/+$/, "");

const REFRESH_INTERVAL = 30000;
const MAX_POSTS = 6;
const LATEST_POSTS = 2;

// ============================================================
// MEDIA URL
// ============================================================

function truncatePostText(value, limit = 150) {
  const text = String(value ?? "").trim();

  if (text.length <= limit) {
    return {
      text,
      truncated: false,
    };
  }

  return {
    text: text.slice(0, limit).trimEnd(),
    truncated: true,
  };
}

function getMediaUrl(path) {
  if (!path || typeof path !== "string") {
    return "";
  }

  const value = path.trim();

  if (!value) return "";

  if (/^(https?:|blob:|data:)/i.test(value)) {
    return value;
  }

  if (value.startsWith("/.netlify/")) {
    return `${window.location.origin}${value}`;
  }

  return `${API_BASE}/${value.replace(/^\/+/, "")}`;
}

// ============================================================
// NORMALISE API RESPONSE
// Supports standard arrays and common DRF response formats.
// ============================================================

function extractPosts(data) {
  if (Array.isArray(data)) {
    return data;
  }

  if (Array.isArray(data?.results)) {
    return data.results;
  }

  if (Array.isArray(data?.posts)) {
    return data.posts;
  }

  if (Array.isArray(data?.data?.results)) {
    return data.data.results;
  }

  if (Array.isArray(data?.data)) {
    return data.data;
  }

  return [];
}

// ============================================================
// AUTHOR NAME
// ============================================================

function getAuthorName(author) {
  const fullName = [
    author?.first_name,
    author?.last_name,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    author?.full_name ||
    author?.profile?.full_name ||
    fullName ||
    author?.username ||
    "FoodKindl Member"
  );
}

// ============================================================
// AUTHOR PROFILE IMAGE
// ============================================================

function getAuthorImage(author) {
  return getMediaUrl(
    author?.profile?.profile_image_1_url ||
    author?.profile?.profile_image_1 ||
    author?.profile_image_1_url ||
    author?.profile_image_1 ||
    ""
  );
}

// ============================================================
// POST DATE
// ============================================================

function getPostDate(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// ============================================================
// SHUFFLE POSTS
// ============================================================

function shufflePosts(posts) {
  const shuffled = [...posts];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(
      Math.random() * (i + 1)
    );

    [shuffled[i], shuffled[j]] = [
      shuffled[j],
      shuffled[i],
    ];
  }

  return shuffled;
}

// ============================================================
// SELECT DASHBOARD POSTS
// Latest 2 + random remaining posts
// ============================================================

function selectFeedPosts(
  posts,
  previousPostIds = [],
  limit = MAX_POSTS
) {
  const uniquePosts = [
    ...new Map(
      posts
        .filter(
          (post) =>
            post &&
            post.id != null
        )
        .map((post) => [
          String(post.id),
          post,
        ])
    ).values(),
  ];

  const sortedPosts = uniquePosts.sort(
    (a, b) =>
      new Date(b.created_at || 0) -
      new Date(a.created_at || 0)
  );

  const safeLimit = Math.max(
    1,
    Number(limit) || MAX_POSTS
  );

  const latestPosts = sortedPosts.slice(
    0,
    Math.min(LATEST_POSTS, safeLimit)
  );

  const remainingPosts = sortedPosts.slice(
    latestPosts.length
  );

  const previousIds = previousPostIds.map(
    String
  );

  const freshPosts = remainingPosts.filter(
    (post) =>
      !previousIds.includes(String(post.id))
  );

  const previouslyShownPosts =
    remainingPosts.filter(
      (post) =>
        previousIds.includes(String(post.id))
    );

  const randomPosts = [
    ...shufflePosts(freshPosts),
    ...shufflePosts(previouslyShownPosts),
  ].slice(
    0,
    safeLimit - latestPosts.length
  );

  return [
    ...latestPosts,
    ...randomPosts,
  ];
}

// ============================================================
// AUTHOR AVATAR
// ============================================================

function AuthorAvatar({ author }) {
  const authorName = getAuthorName(author);
  const authorImage = getAuthorImage(author);

  const [imageFailed, setImageFailed] =
    useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [authorImage]);

  if (!authorImage || imageFailed) {
    return (
      <div className="cd-feed-avatar-fallback">
        {authorName.charAt(0).toUpperCase()}
      </div>
    );
  }

  return (
    <img
      src={authorImage}
      alt={authorName}
      className="cd-feed-avatar"
      loading="lazy"
      onError={() => setImageFailed(true)}
    />
  );
}

// ============================================================
// PUBLIC POSTS COMPONENT
// ============================================================

export default function PublicPosts({
  dashboardPreview = false,
  randomLimit,
}) {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] =
    useState(null);

  const displayLimit =
    Number.isFinite(Number(randomLimit)) &&
    Number(randomLimit) > 0
      ? Number(randomLimit)
      : dashboardPreview
        ? 5
        : MAX_POSTS;

  // ==========================================================
  // REFERENCES
  // ==========================================================

  const feedRef = useRef(null);
  const isInteracting = useRef(false);
  const isFetching = useRef(false);
  const isMounted = useRef(false);
  const previousPostIds = useRef([]);
  const requestRef = useRef(null);

  // ==========================================================
  // CHECK WHETHER USER IS INTERACTING
  // ==========================================================

  const shouldPauseRefresh = useCallback(() => {
    if (document.hidden) {
      return true;
    }

    if (isInteracting.current) {
      return true;
    }

    if (
      feedRef.current?.contains(
        document.activeElement
      )
    ) {
      return true;
    }

    const videos =
      feedRef.current?.querySelectorAll("video") ||
      [];

    return Array.from(videos).some(
      (video) =>
        !video.paused && !video.ended
    );
  }, []);

  // ==========================================================
  // LOAD PUBLIC POSTS
  // ==========================================================

  const loadPosts = useCallback(
    async (silent = false) => {
      if (
        !isMounted.current ||
        isFetching.current
      ) {
        return;
      }

      if (
        silent &&
        shouldPauseRefresh()
      ) {
        return;
      }

      const controller = new AbortController();

      requestRef.current = controller;
      isFetching.current = true;

      if (!silent) {
        setLoading(true);
        setError("");
      }

      try {
        const response = await api.get(
          "/posts/",
          {
            signal: controller.signal,
          }
        );

        const postList = extractPosts(
          response.data
        );

        if (
          !isMounted.current ||
          controller.signal.aborted
        ) {
          return;
        }

        if (
          silent &&
          shouldPauseRefresh()
        ) {
          return;
        }

        // Keep only posts with valid IDs.
        // The public API should already return
        // published and publicly visible posts.

        const validPosts = postList.filter(
          (post) =>
            post &&
            post.id != null
        );

        const selectedPosts =
          selectFeedPosts(
            validPosts,
            previousPostIds.current,
            displayLimit
          );

        previousPostIds.current =
          selectedPosts.map(
            (post) => post.id
          );

        setPosts(selectedPosts);
        setLastUpdated(new Date());
        setError("");

        console.log(
          "FoodKindl public posts loaded:",
          {
            received: validPosts.length,
            displayed: selectedPosts.length,
          }
        );
      } catch (err) {
        if (
          controller.signal.aborted ||
          err?.code === "ERR_CANCELED"
        ) {
          return;
        }

        console.error(
          "Public posts error:",
          err
        );

        if (
          isMounted.current &&
          !silent
        ) {
          setError(
            "Unable to load food stories. Please try again."
          );
        }
      } finally {
        if (
          requestRef.current === controller
        ) {
          isFetching.current = false;
          requestRef.current = null;

          if (isMounted.current) {
            setLoading(false);
          }
        }
      }
    },
    [
      shouldPauseRefresh,
      displayLimit,
    ]
  );

  // ==========================================================
  // INITIAL LOAD + AUTOMATIC REFRESH
  // ==========================================================

  useEffect(() => {
    isMounted.current = true;

    loadPosts(false);

    const interval = window.setInterval(() => {
      loadPosts(true);
    }, REFRESH_INTERVAL);

    function handleVisibilityChange() {
      if (!document.hidden) {
        loadPosts(true);
      }
    }

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    return () => {
      isMounted.current = false;

      window.clearInterval(interval);

      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );

      requestRef.current?.abort();

      requestRef.current = null;
      isFetching.current = false;
    };
  }, [loadPosts]);

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <section className="cd-public-posts">

      {/* SECTION HEADER
          Hidden in dashboard preview because
          ConnectDashboard already has its own header.
      */}

      {!dashboardPreview && (
        <div className="cd-public-posts-header">
          <div>
            <span className="cd-posts-eyebrow">
              FOOD STORIES & COMMUNITY
            </span>

            <h2>Food Stories</h2>

            <p>
              Discover food experiences shared
              by FoodKindl members.
            </p>

            <div className="cd-feed-live-status">
              <span className="cd-feed-live-dot" />

              <span>Community feed</span>

              <span className="cd-feed-status-divider">
                ·
              </span>

              <span>Refreshes every 30s</span>
            </div>
          </div>

          <div className="cd-feed-header-actions">
            <button
              type="button"
              className="cd-feed-refresh-button"
              onClick={() => loadPosts(false)}
              disabled={loading}
              title={
                lastUpdated
                  ? `Last updated at ${lastUpdated.toLocaleTimeString()}`
                  : "Refresh food stories"
              }
              aria-label="Refresh food stories"
            >
              <RefreshCw
                size={17}
                className={
                  loading
                    ? "cd-post-spinner"
                    : ""
                }
              />
            </button>

            <Link
              to="/discover"
              className="cd-posts-view-all"
            >
              View all
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      )}

      {/* ERROR MESSAGE */}

      {error && (
        <div className="cd-post-error">
          {error}

          <button
            type="button"
            onClick={() => loadPosts(false)}
          >
            <RefreshCw size={15} />
            Retry
          </button>
        </div>
      )}

      {/* LOADING STATE */}

      {loading && posts.length === 0 ? (
        <div className="cd-post-loading">
          <RefreshCw
            size={22}
            className="cd-post-spinner"
          />

          Loading food stories...
        </div>
      ) : posts.length === 0 ? (
        /* EMPTY STATE */

        <div className="cd-post-empty">
          <ImageIcon size={30} />

          <h3>No public food stories yet</h3>

          <p>
            Public posts shared by FoodKindl
            members will appear here.
          </p>

          <button
            type="button"
            onClick={() => loadPosts(false)}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      ) : (
        /* PUBLIC FEED */

        <div
          ref={feedRef}
          className="cd-public-feed"
          onMouseEnter={() => {
            isInteracting.current = true;
          }}
          onMouseLeave={() => {
            isInteracting.current = false;
          }}
          onTouchStart={() => {
            isInteracting.current = true;
          }}
          onTouchEnd={() => {
            isInteracting.current = false;
          }}
        >
          {posts.map((post) => {
            const author = post.author || {};

            const authorName =
              getAuthorName(author);

            const image = getMediaUrl(
              post.image_url || post.image
            );

            const video = getMediaUrl(
              post.video_url || post.video
            );

            const postPreview = truncatePostText(post.text, 150);

            return (
              <article
                className="cd-public-feed-card"
                key={post.id}
              >
                {/* AUTHOR INFORMATION */}

                <div className="cd-feed-author">
                  <AuthorAvatar author={author} />

                  <div className="cd-feed-author-info">
                    <strong>{authorName}</strong>

                    <span>
                      {getPostDate(post.created_at)}

                      <Globe2 size={12} />

                      Public
                    </span>
                  </div>
                </div>

                {/* POST LOCATION */}

                {post.location_name && (
                  <div className="cd-feed-location">
                    <MapPin size={13} />

                    {post.location_name}
                  </div>
                )}

                {/* POST TITLE */}

                {post.title && (
                  <h3 className="cd-feed-title">
                    {post.title}
                  </h3>
                )}

                {/* POST DESCRIPTION */}

                
                  {/* POST DESCRIPTION */}

                  {postPreview.text && (
                    <p className="cd-feed-text">
                      {postPreview.text}
                      {postPreview.truncated && (
                        <span className="cd-feed-read-more-group">
                          {"… "}
                          <Link
                            to={`/community/post/${post.id}`}
                            className="cd-feed-read-more"
                          >
                            Read more
                          </Link>
                        </span>
                      )}
                    </p>
                  )}


                {/* POST IMAGE */}

                {image && (
                  <img
                    src={image}
                    alt={
                      post.title ||
                      "Food experience"
                    }
                    className="cd-feed-image"
                    loading="lazy"
                    onError={(event) => {
                      console.error(
                        "Food story image failed:",
                        image
                      );

                      event.currentTarget.style.display =
                        "none";
                    }}
                  />
                )}

                {/* POST VIDEO */}

                {video && (
                  <video
                    key={video}
                    src={video}
                    controls
                    playsInline
                    preload="metadata"
                    className="cd-feed-image"
                    onError={() => {
                      console.error(
                        "Food story video failed:",
                        video
                      );
                    }}
                  >
                    Your browser does not support video playback.
                  </video>
                )}

                {/* POST FOOTER */}

                <div className="cd-feed-footer">
                  <div className="cd-feed-counts">
                    <span>
                      <Heart size={16} />

                      {post.reaction_count || 0}
                    </span>

                    <span>
                      <MessageCircle size={16} />

                      {post.comment_count || 0}
                    </span>
                  </div>

                  <Link
                    to={`/community/post/${post.id}`}
                    className="cd-feed-details"
                  >
                    View post

                    <ArrowRight size={14} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
