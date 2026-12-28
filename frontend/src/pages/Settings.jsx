
import {
  ArrowLeft,
  Bell,
  Globe2,
  ShieldCheck,
  Trash2,
  UserRoundX,
  Accessibility,
  Mail,
  CalendarDays,
  MessageCircle,
  LockKeyhole,
  X,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
} from "lucide-react";

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";
import "./Settings.css";

/* =========================================================
   LOCAL SETTINGS HELPERS
========================================================= */

const readSetting = (key, fallback) => {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
};

const saveSetting = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error("Unable to save setting:", error);
  }
};

const getErrorMessage = (error) => {
  const data = error?.response?.data;

  if (typeof data?.detail === "string") return data.detail;
  if (typeof data?.message === "string") return data.message;

  if (data && typeof data === "object") {
    const firstValue = Object.values(data)[0];

    if (Array.isArray(firstValue)) {
      return firstValue[0];
    }

    if (typeof firstValue === "string") {
      return firstValue;
    }
  }

  return "Something went wrong. Please try again.";
};

const getDeletionDate = (data) => {
  return (
    data?.deletion_at ||
    data?.scheduled_deletion_at ||
    data?.cancel_until ||
    data?.grace_period_ends_at ||
    data?.scheduled_for ||
    null
  );
};

const formatDate = (date) => {
  if (!date) return "";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) return "";

  return parsed.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

/* =========================================================
   CLEAR AUTHENTICATION SESSION
========================================================= */

const clearAuthSession = () => {
  const authKeys = [
    "access",
    "refresh",
    "token",
    "accessToken",
    "refreshToken",
    "access_token",
    "refresh_token",
    "user",
    "currentUser",
    "foodkindl_user",
  ];

  authKeys.forEach((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });

  // Remove any additional session-only authentication data.
  sessionStorage.clear();
};

/* =========================================================
   SETTINGS PAGE
========================================================= */

export default function Settings() {
  const navigate = useNavigate();

  /* -------------------------------------------------------
     ACCESSIBILITY
  ------------------------------------------------------- */

  const [reducedMotion, setReducedMotion] = useState(() =>
    readSetting("foodkindl_reduced_motion", false)
  );

  const [largeText, setLargeText] = useState(() =>
    readSetting("foodkindl_large_text", false)
  );

  /* -------------------------------------------------------
     NOTIFICATIONS
  ------------------------------------------------------- */

  const [emailNotifications, setEmailNotifications] = useState(() =>
    readSetting("foodkindl_email_notifications", true)
  );

  const [messageNotifications, setMessageNotifications] = useState(() =>
    readSetting("foodkindl_message_notifications", true)
  );

  const [gatheringNotifications, setGatheringNotifications] = useState(() =>
    readSetting("foodkindl_gathering_notifications", true)
  );

  const [bookingNotifications, setBookingNotifications] = useState(() =>
    readSetting("foodkindl_booking_notifications", true)
  );

  /* -------------------------------------------------------
     PRIVACY
  ------------------------------------------------------- */

  const [profileVisibility, setProfileVisibility] = useState(() =>
    readSetting("foodkindl_profile_visibility", "community")
  );

  const [locationVisibility, setLocationVisibility] = useState(() =>
    readSetting("foodkindl_location_visibility", "approximate")
  );

  const [whoCanMessage, setWhoCanMessage] = useState(() =>
    readSetting("foodkindl_who_can_message", "connections")
  );

  /* -------------------------------------------------------
     ACCOUNT ACTIONS
  ------------------------------------------------------- */

  const [modal, setModal] = useState(null);
  const [requestReason, setRequestReason] = useState("");
  const [requestSubmitted, setRequestSubmitted] = useState(false);

  const [loading, setLoading] = useState(false);
  const [accountMessage, setAccountMessage] = useState("");
  const [accountError, setAccountError] = useState("");

  const [pendingDeletion, setPendingDeletion] = useState(() =>
    readSetting("foodkindl_pending_deletion", null)
  );

  /* =======================================================
     SAVE ACCESSIBILITY SETTINGS
  ======================================================= */

  useEffect(() => {
    saveSetting("foodkindl_reduced_motion", reducedMotion);

    document.documentElement.classList.toggle(
      "reduced-motion",
      reducedMotion
    );
  }, [reducedMotion]);

  useEffect(() => {
    saveSetting("foodkindl_large_text", largeText);

    document.documentElement.classList.toggle(
      "large-text",
      largeText
    );
  }, [largeText]);

  /* =======================================================
     SAVE NOTIFICATION SETTINGS
  ======================================================= */

  useEffect(() => {
    saveSetting("foodkindl_email_notifications", emailNotifications);
  }, [emailNotifications]);

  useEffect(() => {
    saveSetting("foodkindl_message_notifications", messageNotifications);
  }, [messageNotifications]);

  useEffect(() => {
    saveSetting("foodkindl_gathering_notifications", gatheringNotifications);
  }, [gatheringNotifications]);

  useEffect(() => {
    saveSetting("foodkindl_booking_notifications", bookingNotifications);
  }, [bookingNotifications]);

  /* =======================================================
     SAVE PRIVACY SETTINGS
  ======================================================= */

  useEffect(() => {
    saveSetting("foodkindl_profile_visibility", profileVisibility);
  }, [profileVisibility]);

  useEffect(() => {
    saveSetting("foodkindl_location_visibility", locationVisibility);
  }, [locationVisibility]);

  useEffect(() => {
    saveSetting("foodkindl_who_can_message", whoCanMessage);
  }, [whoCanMessage]);

  /* =======================================================
     MODAL HELPERS
  ======================================================= */

  const openRequest = (type) => {
    setRequestReason("");
    setRequestSubmitted(false);
    setAccountMessage("");
    setAccountError("");
    setModal(type);
  };

  const closeModal = () => {
    if (loading) return;

    setModal(null);
    setRequestReason("");
    setRequestSubmitted(false);
    setAccountError("");
  };

  /* =======================================================
     DEACTIVATE ACCOUNT

     POST /api/account/deactivate/

     On success:
     1. Clear authentication.
     2. Clear session.
     3. Redirect to login page.
  ======================================================= */

  const deactivateAccount = async () => {
    setLoading(true);
    setAccountError("");
    setAccountMessage("");

    try {
      const response = await api.post("/account/deactivate/", {
        reason: requestReason.trim(),
      });

      console.log(
        "Account deactivated:",
        response?.data
      );

      // Clear login session only after backend confirms success.
      clearAuthSession();

      // Redirect to login page.
      window.location.replace("/login");

    } catch (error) {
      console.error(
        "Account deactivation error:",
        error?.response?.data || error
      );

      setAccountError(getErrorMessage(error));
      setLoading(false);
    }
  };

  /* =======================================================
     REQUEST PERMANENT DELETION

     POST /api/account/delete/request/
  ======================================================= */

  const requestAccountDeletion = async () => {
    setLoading(true);
    setAccountError("");
    setAccountMessage("");

    try {
      const response = await api.post(
        "/account/delete/request/",
        {
          reason: requestReason.trim(),
        }
      );

      const responseData = response?.data || {};
      const deletionDate = getDeletionDate(responseData);

      const deletionDetails = {
        requestedAt: new Date().toISOString(),
        deletionAt: deletionDate,
        message:
          responseData.message ||
          "Your account deletion request has been received.",
      };

      setPendingDeletion(deletionDetails);

      saveSetting(
        "foodkindl_pending_deletion",
        deletionDetails
      );

      setRequestSubmitted(true);
      setAccountMessage(deletionDetails.message);

    } catch (error) {
      console.error(
        "Account deletion request error:",
        error?.response?.data || error
      );

      setAccountError(getErrorMessage(error));

    } finally {
      setLoading(false);
    }
  };

  /* =======================================================
     CANCEL ACCOUNT DELETION

     POST /api/account/delete/cancel/
  ======================================================= */

  const cancelAccountDeletion = async () => {
    const confirmed = window.confirm(
      "Do you want to cancel your account deletion request?"
    );

    if (!confirmed) return;

    setLoading(true);
    setAccountError("");
    setAccountMessage("");

    try {
      const response = await api.post(
        "/account/delete/cancel/"
      );

      setPendingDeletion(null);

      localStorage.removeItem(
        "foodkindl_pending_deletion"
      );

      setAccountMessage(
        response?.data?.message ||
        "Your account deletion request has been cancelled."
      );

    } catch (error) {
      console.error(
        "Cancel deletion error:",
        error?.response?.data || error
      );

      setAccountError(getErrorMessage(error));

    } finally {
      setLoading(false);
    }
  };

  /* =======================================================
     SUBMIT ACCOUNT REQUEST
  ======================================================= */

  const submitAccountRequest = () => {
    if (modal === "deactivate") {
      deactivateAccount();
      return;
    }

    if (modal === "delete") {
      requestAccountDeletion();
    }
  };

  /* =======================================================
     PAGE
  ======================================================= */

  return (
    <main className="settings-page">

      {/* TOP BAR */}

      <div className="settings-topbar">
        <Link
          to="/dashboard"
          className="settings-back-link"
        >
          <ArrowLeft size={18} />
          Back to Dashboard
        </Link>
      </div>

      {/* HERO */}

      <section className="settings-hero">
        <div className="settings-pill">
          <ShieldCheck size={16} />
          YOUR ACCOUNT, YOUR CHOICES
        </div>

        <h1>
          Your <span>Settings</span>
        </h1>

        <p>
          Manage your privacy, notifications, accessibility
          and FoodKindl account preferences.
        </p>
      </section>

      <div className="settings-layout">

        {/* LANGUAGE */}

        <section className="settings-card">

          <div className="settings-card-header">
            <div className="settings-icon">
              <Globe2 size={24} />
            </div>

            <div>
              <h2>Language</h2>
              <p>
                Choose your FoodKindl interface language.
              </p>
            </div>
          </div>

          <SettingSelect
            title="Display language"
            description="Currently available language."
            value="en"
            onChange={() => {}}
            options={[
              { value: "en", label: "English" },
            ]}
          />

        </section>

        {/* ACCOUNT MANAGEMENT */}

        <section className="settings-card">

          <div className="settings-card-header">
            <div className="settings-icon">
              <UserRoundX size={24} />
            </div>

            <div>
              <h2>Account Management</h2>
              <p>
                Take a break or permanently delete your FoodKindl
                account.
              </p>
            </div>
          </div>

          {accountMessage && !modal && (
            <div className="settings-inline-success">
              <CheckCircle2 size={18} />
              <span>{accountMessage}</span>
            </div>
          )}

          {accountError && !modal && (
            <div className="settings-inline-error">
              <AlertTriangle size={18} />
              <span>{accountError}</span>
            </div>
          )}

          {/* PENDING DELETION */}

          {pendingDeletion && (
            <div className="settings-pending-deletion">

              <div className="settings-pending-heading">
                <Clock size={20} />

                <div>
                  <strong>Account deletion requested</strong>
                  <span>
                    Your account deletion request is pending.
                  </span>
                </div>
              </div>

              {pendingDeletion.deletionAt && (
                <p>
                  Scheduled deletion / grace-period deadline:{" "}
                  <strong>
                    {formatDate(pendingDeletion.deletionAt)}
                  </strong>
                </p>
              )}

              <p>
                You can cancel the request during the 30-minute
                grace period. The server determines whether the
                request is still eligible for cancellation.
              </p>

              <button
                type="button"
                className="settings-cancel-deletion"
                onClick={cancelAccountDeletion}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <RefreshCw size={16} className="settings-spinner" />
                    Processing...
                  </>
                ) : (
                  "Cancel deletion request"
                )}
              </button>

            </div>
          )}

          {/* DEACTIVATE */}

          <div className="settings-danger-row">

            <div>
              <strong>Temporarily deactivate account</strong>

              <span>
                Deactivate your account immediately and hide
                your profile. You can return later.
              </span>
            </div>

            <button
              type="button"
              className="settings-outline-action"
              onClick={() => openRequest("deactivate")}
              disabled={loading || !!pendingDeletion}
            >
              Deactivate
            </button>

          </div>

          {/* DELETE */}

          <div className="settings-danger-row">

            <div>
              <strong>Permanently delete account</strong>

              <span>
                Request permanent deletion. You will have a
                30-minute grace period to cancel the request.
              </span>
            </div>

            <button
              type="button"
              className="settings-delete-action"
              onClick={() => openRequest("delete")}
              disabled={loading || !!pendingDeletion}
            >
              <Trash2 size={16} />
              Delete account
            </button>

          </div>

          {pendingDeletion && (
            <p className="settings-account-note">
              A deletion request is already pending. Cancel it
              before making another account request.
            </p>
          )}

        </section>

      </div>

      {/* ACCOUNT REQUEST MODAL */}

      {modal && (
        <div
          className="settings-modal-overlay"
          onClick={closeModal}
        >

          <div
            className="settings-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-request-title"
            onClick={(event) => event.stopPropagation()}
          >

            <button
              type="button"
              className="settings-modal-close"
              onClick={closeModal}
              aria-label="Close dialog"
              disabled={loading}
            >
              <X size={20} />
            </button>

            {!requestSubmitted ? (
              <>

                <div className="settings-modal-icon">
                  {modal === "delete" ? (
                    <Trash2 size={27} />
                  ) : (
                    <AlertTriangle size={27} />
                  )}
                </div>

                <h2 id="account-request-title">
                  {modal === "delete"
                    ? "Delete your account?"
                    : "Deactivate your account?"}
                </h2>

                <p>
                  {modal === "delete"
                    ? "Your account will be scheduled for permanent deletion. You will have 30 minutes to cancel this request. After the grace period, deletion will proceed according to FoodKindl's deletion policy and applicable data-retention requirements."
                    : "Your account will be deactivated immediately. You will be logged out and redirected to the login page. You can return later and follow FoodKindl's account reactivation process."}
                </p>

                <label className="settings-modal-label">
                  Reason (optional)
                </label>

                <textarea
                  value={requestReason}
                  onChange={(event) =>
                    setRequestReason(event.target.value)
                  }
                  placeholder="Tell us why you want to make this request..."
                  rows={3}
                  disabled={loading}
                />

                {accountError && (
                  <div className="settings-inline-error">
                    <AlertTriangle size={18} />
                    <span>{accountError}</span>
                  </div>
                )}

                <div className="settings-modal-actions">

                  <button
                    type="button"
                    className="settings-modal-cancel"
                    onClick={closeModal}
                    disabled={loading}
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    className={
                      modal === "delete"
                        ? "settings-modal-delete"
                        : "settings-modal-submit"
                    }
                    onClick={submitAccountRequest}
                    disabled={loading}
                  >
                    {loading ? (
                      <>
                        <RefreshCw
                          size={16}
                          className="settings-spinner"
                        />
                        Processing...
                      </>
                    ) : modal === "delete" ? (
                      "Confirm deletion request"
                    ) : (
                      "Deactivate now"
                    )}
                  </button>

                </div>

              </>
            ) : (

              <div className="settings-request-success">

                <CheckCircle2 size={42} />

                <h2>Deletion request received</h2>

                <p>{accountMessage}</p>

                <p>
                  Your 30-minute cancellation period is
                  controlled by the server. You can cancel
                  the request from Account Management.
                </p>

                {pendingDeletion?.deletionAt && (
                  <p>
                    Deadline:{" "}
                    <strong>
                      {formatDate(pendingDeletion.deletionAt)}
                    </strong>
                  </p>
                )}

                <button
                  type="button"
                  className="settings-modal-submit"
                  onClick={() => {
                    setModal(null);
                    setRequestSubmitted(false);
                  }}
                >
                  Done
                </button>

              </div>

            )}

          </div>

        </div>
      )}

    </main>
  );
}

/* ============================================================
   SELECT COMPONENT
============================================================ */

function SettingSelect({
  title,
  description,
  value,
  onChange,
  options,
}) {
  return (
    <label className="settings-select-row">

      <div>
        <strong>{title}</strong>
        <span>{description}</span>
      </div>

      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option
            key={option.value}
            value={option.value}
          >
            {option.label}
          </option>
        ))}
      </select>

    </label>
  );
}

/* ============================================================
   TOGGLE COMPONENT
============================================================ */

function SettingToggle({
  title,
  description,
  enabled,
  onChange,
  icon,
}) {
  return (
    <div className="settings-toggle-row">

      <div className="settings-toggle-content">

        {icon && (
          <span className="settings-toggle-icon">
            {icon}
          </span>
        )}

        <div>
          <strong>{title}</strong>
          <span>{description}</span>
        </div>

      </div>

      <button
        type="button"
        className={
          enabled
            ? "settings-toggle enabled"
            : "settings-toggle"
        }
        onClick={() => onChange(!enabled)}
        aria-pressed={enabled}
        aria-label={`${title}: ${enabled ? "on" : "off"}`}
      >
        <span />
      </button>

    </div>
  );
}
