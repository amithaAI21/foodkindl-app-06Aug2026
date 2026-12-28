import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, Utensils, X } from "lucide-react";
import api from "../api";
import { useInvitationNotifications } from "./InvitationNotifications";
import "../styles/BookingNotifications.css";

const API = "/table-bookings/notifications/";
const PREFIX = "booking-confirmed-";
const Context = createContext(null);
const EMPTY = { notifications: [], unreadCount: 0 };

export function bookingDetailsPath(item) {
  return item?.dine_out_id != null
    ? "/dine-out/" + encodeURIComponent(item.dine_out_id)
    : "/notifications";
}

export function bookingStatusTitle(item) {
  return item?.booking_status === "confirmed"
    ? "Table confirmed"
    : "Table booking update";
}

export function bookingMessage(item) {
  const restaurant = item.restaurant_name || "Your restaurant";
  if (item.booking_status !== "confirmed") {
    return `${restaurant}: the booking is now ${String(item.booking_status || "updated").replaceAll("_", " ")}.`;
  }
  return `${restaurant} has confirmed your group's table for ${item.guest_count} ${Number(item.guest_count) === 1 ? "person" : "people"}.`;
}

export function formatBookingDate(item) {
  const date = item?.booking_date;
  const time = item?.booking_time;
  if (!date) return "Date not specified";
  const value = new Date(`${date}T${time ? time.slice(0, 5) : "00:00"}:00`);
  if (Number.isNaN(value.getTime())) return [date, time].filter(Boolean).join(" · ");
  return value.toLocaleString("en-IN", {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
    ...(time ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

export function normalizeBookingNotifications(data) {
  if (!Array.isArray(data?.results) ||
      !Number.isSafeInteger(data?.unread_count) || data.unread_count < 0) {
    throw new Error("Unexpected booking notification response.");
  }
  const rows = new Map();
  for (const item of data.results) {
    if (!item || !Number.isSafeInteger(Number(item.id)) || Number(item.id) < 1 ||
        typeof item.is_read !== "boolean") {
      throw new Error("Invalid booking notification.");
    }
    const key = PREFIX + item.id;
    rows.set(key, { ...item, key });
  }
  const notifications = [...rows.values()];
  // The API always returns every unread item. Never invent/inflate a badge.
  if (notifications.filter(item => !item.is_read).length !== data.unread_count) {
    throw new Error("Incomplete booking notifications.");
  }
  return { notifications, unreadCount: data.unread_count };
}

export function BookingNotificationsProvider({ userId, children }) {
  const location = useLocation();
  const [state, setState] = useState(EMPTY);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(userId != null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState([]);
  const mounted = useRef(false);
  const run = useRef(0);
  const request = useRef(null);
  const mutation = useRef(null);
  const seen = useRef(new Set());

  const apply = useCallback((data) => {
    const next = normalizeBookingNotifications(data);
    const unreadByKey = new Map(next.notifications
      .filter(item => !item.is_read).map(item => [item.key, item]));
    const newUnread = [...unreadByKey.values()].filter(item => !seen.current.has(item.key));
    for (const item of next.notifications) seen.current.add(item.key);
    setState(next);
    setFailed(false);
    setToast(previous => [...new Map([
      ...previous.map(item => unreadByKey.get(item.key)).filter(Boolean),
      ...newUnread,
    ].map(item => [item.key, item])).values()]);
  }, []);

  const refresh = useCallback(async (force = false) => {
    if (userId == null || !mounted.current || mutation.current) return;
    if (request.current && !force) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const serial = ++run.current;
    try {
      const { data } = await api.get(API, { signal: controller.signal, timeout: 12000 });
      if (mounted.current && serial === run.current && !controller.signal.aborted) {
        apply(data);
      }
    } catch (error) {
      if (!mounted.current || serial !== run.current || controller.signal.aborted) return;
      if ([401, 403].includes(error.response?.status)) {
        setState(EMPTY);
        setToast([]);
      }
      setFailed(true);
    } finally {
      if (request.current === controller) request.current = null;
      if (mounted.current && serial === run.current) setLoading(false);
    }
  }, [userId, apply]);

  useEffect(() => {
    mounted.current = true;
    if (userId == null) return () => { mounted.current = false; };
    refresh();
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    const interval = window.setInterval(onVisible, 15000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted.current = false;
      run.current += 1;
      request.current?.abort();
      request.current = null;
      mutation.current?.abort();
      mutation.current = null;
      window.clearInterval(interval);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, refresh]);

  useEffect(() => { refresh(); }, [location.pathname, refresh]);

  const changeRead = useCallback(async (payload) => {
    if (userId == null || !mounted.current || mutation.current) return false;
    request.current?.abort();
    request.current = null;
    const serial = ++run.current;
    const controller = new AbortController();
    mutation.current = controller;
    setBusy(true);
    try {
      const { data } = await api.post(API, payload, { signal: controller.signal, timeout: 12000 });
      if (!mounted.current || serial !== run.current || controller.signal.aborted) return false;
      apply(data);
      return true;
    } catch (error) {
      if (mounted.current && serial === run.current && !controller.signal.aborted) {
        if ([401, 403].includes(error.response?.status)) {
          setState(EMPTY);
          setToast([]);
        }
        setFailed(true);
      }
      return false;
    } finally {
      if (mutation.current === controller) mutation.current = null;
      if (mounted.current && serial === run.current) {
        setBusy(false);
        setLoading(false);
      }
    }
  }, [userId, apply]);

  const markRead = useCallback((keys) => {
    const ids = [...new Set((keys || [])
      .filter(key => typeof key === "string" && key.startsWith(PREFIX))
      .map(key => Number(key.slice(PREFIX.length)))
      .filter(id => Number.isSafeInteger(id) && id > 0))];
    if (!ids.length) return Promise.resolve(true);
    return changeRead({ ids });
  }, [changeRead]);
  const markAllRead = useCallback(() => changeRead({ all: true }), [changeRead]);
  const dismiss = useCallback(() => setToast([]), []);
  const unreadKeys = useMemo(() => new Set(
    state.notifications.filter(item => !item.is_read).map(item => item.key)
  ), [state.notifications]);

  const value = useMemo(() => ({
    ...state, unreadKeys, failed, loading, busy, refresh, markRead, markAllRead,
  }), [state, unreadKeys, failed, loading, busy, refresh, markRead, markAllRead]);

  return (
    <Context.Provider value={value}>
      {children}
      {userId != null && (
        <BookingToast items={toast} dismiss={dismiss} markRead={markRead} busy={busy} />
      )}
    </Context.Provider>
  );
}

function useBookingNotifications() {
  const value = useContext(Context);
  if (!value) throw new Error("BookingNotificationsProvider must wrap authenticated app pages.");
  return value;
}

// Use this combined hook in Notifications and the existing notification menu.
// InvitationNotifications.jsx is not replaced, so reminders/calendar survive.
export function useFoodKindlNotifications() {
  const existing = useInvitationNotifications();
  const booking = useBookingNotifications();
  const refresh = useCallback(async (force = false) => {
    await Promise.allSettled([existing.refresh(force), booking.refresh(force)]);
  }, [existing.refresh, booking.refresh]);

  const markRead = useCallback(async (keys) => {
    const bookingKeys = (keys || []).filter(key => String(key).startsWith(PREFIX));
    const otherKeys = (keys || []).filter(key => !String(key).startsWith(PREFIX));
    if (otherKeys.length) existing.markRead(otherKeys);
    return bookingKeys.length ? booking.markRead(bookingKeys) : true;
  }, [existing.markRead, booking.markRead]);

  const markAllRead = useCallback(async () => {
    existing.markAllRead();
    return booking.markAllRead();
  }, [existing.markAllRead, booking.markAllRead]);

  const unreadKeys = useMemo(() => new Set([
    ...(existing.unreadKeys || []), ...booking.unreadKeys,
  ]), [existing.unreadKeys, booking.unreadKeys]);

  return {
    ...existing,
    bookingNotifications: booking.notifications,
    bookingUnreadCount: booking.unreadCount,
    bookingFailed: booking.failed,
    bookingLoading: booking.loading,
    bookingBusy: booking.busy,
    unreadCount: (Number(existing.unreadCount) || 0) + booking.unreadCount,
    unreadKeys,
    refresh, markRead, markAllRead,
  };
}

function BookingToast({ items, dismiss, markRead, busy }) {
  const location = useLocation();
  const [paused, setPaused] = useState(false);
  const visible = items.length > 0 && location.pathname !== "/notifications" &&
    !location.pathname.startsWith("/partner");
  useEffect(() => {
    if (!visible || paused) return;
    const timeout = window.setTimeout(dismiss, 8000);
    return () => window.clearTimeout(timeout);
  }, [visible, items, paused, dismiss]);

  if (!visible) return null;
  const item = items[0];
  const multiple = items.length > 1;
  const Icon = multiple ? Bell : Utensils;

  return (
    <div className="fk-booking-toast"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}>
      <span className="fk-booking-toast-icon"><Icon size={22} aria-hidden="true" /></span>
      <div className="fk-booking-toast-copy" role="status" aria-live="polite">
        <strong>{multiple ? `${items.length} new table booking updates` : bookingStatusTitle(item) + "!"}</strong>
        <span>{multiple ? "Your restaurant reservations have been updated." : bookingMessage(item)}</span>
        {!multiple && <small>{formatBookingDate(item)}</small>}
        <Link
          to={multiple ? "/notifications" : bookingDetailsPath(item)}
          onClick={() => {
            if (!multiple && !busy) markRead([item.key]);
            dismiss();
          }}
        >
          {multiple ? "View notifications" : "View booking details"} →
        </Link>
      </div>
      <button type="button" className="fk-booking-toast-close" onClick={dismiss}
        aria-label="Dismiss booking alert"><X size={18} /></button>
    </div>
  );
}
