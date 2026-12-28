
import {
  ArrowRight,
  ChefHat,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
  UserRoundCheck,
} from "lucide-react";

import { useEffect, useState } from "react";

import {
  Link,
  useNavigate,
  useLocation,
} from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import api from "../api";

import "../styles/login.css";

/* =========================================================
   ERROR MESSAGE
========================================================= */

function errorMessage(err, fallback) {
  const data = err?.response?.data;

  for (const key of [
    "detail",
    "error",
    "message",
    "non_field_errors",
    "email",
    "password",
  ]) {
    if (typeof data?.[key] === "string") {
      return data[key];
    }

    if (Array.isArray(data?.[key]) && data[key].length) {
      return String(data[key][0]);
    }
  }

  if (err?.message === "Network Error") {
    return "Unable to connect to the FoodKindl server.";
  }

  return err?.message && !err?.response
    ? err.message
    : fallback;
}

/* =========================================================
   ALLOWED EXPERIENCE ROUTES
========================================================= */

const ALLOWED_EXPERIENCE_ROUTES = new Set([
  "/cook-together",
  "/dine-out",
]);

/* =========================================================
   DETERMINE DASHBOARD
========================================================= */

function getLoginDestination(user, requestedDestination) {
  const accountType =
    user?.profile?.account_type ??
    user?.account_type ??
    user?.user?.profile?.account_type ??
    user?.user?.account_type;

  if (accountType === "partner") {
    return "/partner/dashboard";
  }

  if (accountType === "member") {
    return ALLOWED_EXPERIENCE_ROUTES.has(requestedDestination)
      ? requestedDestination
      : "/dashboard";
  }

  throw new Error(
    "Unable to identify your account type. Please contact support."
  );
}

/* =========================================================
   LOGIN COMPONENT
========================================================= */

export default function Login() {
  const {
    login,
    reloadUser,
  } = useAuth();

  const navigate = useNavigate();
  const location = useLocation();

  const requestedDestination = location.state?.from;

  const [form, setForm] = useState({
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);

  // NEW: Deactivated account state
  const [accountDeactivated, setAccountDeactivated] =
    useState(false);

  const email = form.email.trim().toLowerCase();

  /* =======================================================
     REMEMBER EMAIL
  ======================================================= */

  useEffect(() => {
    const saved = localStorage.getItem(
      "foodkindl_remembered_email"
    );

    if (saved) {
      setForm((previous) => ({
        ...previous,
        email: saved,
      }));

      setRememberMe(true);
    }
  }, []);

  /* =======================================================
     UPDATE FORM
  ======================================================= */

  function updateField(field, value) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setError("");

    // Hide reactivation prompt if credentials are changed.
    setAccountDeactivated(false);
  }

  /* =======================================================
     SAVE REMEMBER EMAIL
  ======================================================= */

  function saveRememberedEmail() {
    if (rememberMe) {
      localStorage.setItem(
        "foodkindl_remembered_email",
        email
      );
    } else {
      localStorage.removeItem(
        "foodkindl_remembered_email"
      );
    }
  }

  /* =======================================================
     FINISH LOGIN
  ======================================================= */

  async function finishLogin(loggedInUser = null) {
    let currentUser = loggedInUser;

    if (
      !currentUser?.profile?.account_type &&
      !currentUser?.account_type
    ) {
      currentUser = await reloadUser();
    }

    if (!currentUser) {
      throw new Error(
        "Login succeeded, but account information could not be loaded."
      );
    }

    const destination = getLoginDestination(
      currentUser,
      requestedDestination
    );

    saveRememberedEmail();

    navigate(destination, {
      replace: true,
    });
  }

  /* =======================================================
     REACTIVATE ACCOUNT
  ======================================================= */

  async function reactivateAccount() {
    if (submitting) return;

    if (!email || !form.password) {
      setError("Please enter your email and password.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const response = await api.post(
        "/auth/reactivate/",
        {
          email,
          password: form.password,
        }
      );

      // Save tokens using FoodKindl's existing access key.
      localStorage.setItem(
        "foodkindl_access",
        response.data.access
      );

      localStorage.setItem(
        "foodkindl_refresh",
        response.data.refresh
      );

      setAuthenticated(true);
      setAccountDeactivated(false);

      // Load the newly reactivated user's profile.
      let currentUser = response.data.user;

      if (
        !currentUser?.profile?.account_type &&
        !currentUser?.account_type
      ) {
        currentUser = await reloadUser();
      }

      if (!currentUser) {
        throw new Error(
          "Account reactivated, but profile information could not be loaded. Please try logging in again."
        );
      }

      // Redirect to member or partner dashboard.
      await finishLogin(currentUser);

    } catch (err) {
      console.error(
        "FoodKindl account reactivation error:",
        err?.response?.data || err
      );

      setError(
        errorMessage(
          err,
          "Unable to reactivate your account. Please try again."
        )
      );

    } finally {
      setSubmitting(false);
    }
  }

  /* =======================================================
     SUBMIT LOGIN
  ======================================================= */

  async function submit(event) {
    event.preventDefault();

    if (submitting) return;

    setSubmitting(true);
    setError("");
    setAccountDeactivated(false);

    let loggedIn = authenticated;

    try {
      let currentUser = null;

      if (!loggedIn) {
        if (!email || !form.password) {
          throw new Error(
            "Enter your email and password."
          );
        }

        currentUser = await login(
          email,
          form.password
        );

        if (
          !localStorage.getItem("foodkindl_access")
        ) {
          throw new Error(
            "Login could not establish an authenticated session."
          );
        }

        loggedIn = true;
        setAuthenticated(true);
      }

      await finishLogin(currentUser);

    } catch (err) {
      console.error("FoodKindl login error:", {
        status: err?.response?.status,
        data: err?.response?.data,
        message: err?.message,
      });

      // Detect deactivated account response.
      if (
        err?.response?.data?.code === "account_deactivated"
      ) {
        setAccountDeactivated(true);
        setAuthenticated(false);

        setError(
          "Your FoodKindl account is deactivated. You can reactivate it below."
        );

      } else if (
        loggedIn &&
        (
          err?.response?.status === 401 ||
          err?.response?.status === 403
        )
      ) {
        setAuthenticated(false);

        setError(
          "Your session was rejected. Please log in again."
        );

      } else {
        setError(
          errorMessage(
            err,
            loggedIn
              ? "You are logged in, but account information could not be loaded. Click Continue to retry."
              : "Unable to log in. Check your details and try again."
          )
        );
      }

    } finally {
      setSubmitting(false);
    }
  }

  /* =======================================================
     JSX
  ======================================================= */

  return (
    <main className="foodkindl-login-page">

      <div className="login-background-glow login-background-glow-one" />
      <div className="login-background-glow login-background-glow-two" />

      <section className="login-shell">

        {/* LEFT PANEL */}

        <aside className="login-community-panel">
          <div className="login-community-content">

            <div className="login-story-pill">
              <Sparkles size={14} />
              YOUR FOOD COMMUNITY IS WAITING
            </div>

            <h1>
              Welcome back to your{" "}
              <span>food community.</span>
            </h1>

            <p className="login-community-description">
              Continue conversations, discover nearby
              members, respond to Food Invites and
              create your next shared food experience.
            </p>

            <div className="login-community-image-card">
              <img
                src="/images/dynamic.webp"
                alt="People connecting over food with FoodKindl"
                loading="eager"
                decoding="async"
              />
            </div>

          </div>
        </aside>

        {/* RIGHT PANEL */}

        <section className="login-form-panel">
          <div className="login-form-card">

            <div className="login-form-header">

              <div className="login-form-icon">
                <ChefHat size={24} />
              </div>

              <div className="login-eyebrow">
                FOODKINDL CONNECT
              </div>

              <h2>Welcome back</h2>

              <p>
                Log in to continue discovering people,
                Food Invites and shared food experiences.
              </p>

            </div>

            {/* LOGIN FORM */}

            <form onSubmit={submit}>

              <label>
                Email address

                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={form.email}
                  disabled={submitting || authenticated}
                  onChange={(event) =>
                    updateField("email", event.target.value)
                  }
                  placeholder="you@example.com"
                />
              </label>

              <label>
                Password

                <div className="login-password-field">

                  <input
                    type={showPassword ? "text" : "password"}
                    required={!authenticated}
                    disabled={submitting || authenticated}
                    autoComplete="current-password"
                    value={form.password}
                    onChange={(event) =>
                      updateField("password", event.target.value)
                    }
                    placeholder="Enter your password"
                  />

                  <button
                    type="button"
                    className="login-password-toggle"
                    onClick={() =>
                      setShowPassword((current) => !current)
                    }
                    aria-label={
                      showPassword
                        ? "Hide password"
                        : "Show password"
                    }
                  >
                    {showPassword ? (
                      <EyeOff size={17} />
                    ) : (
                      <Eye size={17} />
                    )}
                  </button>

                </div>
              </label>

              {/* REMEMBER / FORGOT */}

              <div className="login-form-options">

                <label className="login-remember-option">

                  <input
                    type="checkbox"
                    className="login-remember-checkbox"
                    checked={rememberMe}
                    disabled={submitting}
                    onChange={(event) =>
                      setRememberMe(event.target.checked)
                    }
                  />

                  <span className="login-remember-text">
                    Remember my email
                  </span>

                </label>

                <Link to="/forgot-password">
                  Forgot password?
                </Link>

              </div>

              {/* ERROR */}

              {error && (
                <div
                  className="login-error"
                  role="alert"
                >
                  {error}
                </div>
              )}

              {/* REACTIVATE ACCOUNT */}

              {accountDeactivated && (
                <div className="reactivate-section">

                  <div className="reactivate-icon">
                    <UserRoundCheck size={25} />
                  </div>

                  <h3>Reactivate your account</h3>

                  <p>
                    Your FoodKindl account is currently
                    deactivated. Would you like to restore
                    your account and continue using FoodKindl?
                  </p>

                  <button
                    type="button"
                    className="reactivate-button"
                    onClick={reactivateAccount}
                    disabled={submitting}
                  >
                    {submitting
                      ? "Reactivating..."
                      : "Reactivate Account"}
                  </button>

                </div>
              )}

              {/* SUBMIT */}

              <button
                type="submit"
                className="login-submit-button"
                disabled={submitting}
              >
                {submitting
                  ? "Please wait..."
                  : authenticated
                    ? "Continue"
                    : (
                      <>
                        Login to FoodKindl
                        <ArrowRight size={17} />
                      </>
                    )
                }
              </button>

            </form>

            {/* REGISTER */}

            {/* REGISTER */}

            <div className="login-register">

              <span>New to FoodKindl?</span>

              <Link to="/register">
                Create an account
              </Link>

            </div>

            {/* RESTAURANT PARTNER LOGIN */}

            <div className="login-partner-link">

              <span>Are you a restaurant owner?</span>

              <Link to="/partners">
                Restaurant Partner Login
                <ArrowRight size={15} />
              </Link>

            </div>

            {/* SECURITY */}

            <div className="login-security-note">
              <ShieldCheck size={13} />

              <span>
                Keep your password private.
              </span>
            </div>

          </div>
        </section>

      </section>
    </main>
  );
}
