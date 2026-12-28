import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, MessageCircle, Search, Send, RefreshCw,
  SquarePen, UsersRound, X, LockKeyhole,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../api";
import "../styles/MessagingInbox.css";

const API_BASE = (import.meta.env.VITE_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const THREAD_REFRESH_MS = 5000;
const LIST_REFRESH_MS = 15000;

function messageError(error, fallback = "Something went wrong. Please try again.") {
  const data = error?.response?.data;
  return data?.detail || data?.text?.[0] || data?.user_id?.[0] ||
    (error?.response?.status === 403 ? "Messaging is unavailable for this account." : fallback);
}

async function fetchAllRows(endpoint) {
  const result = new Map();
  const seenPages = new Set();
  let params;
  while (true) {
    const { data } = await api.get(endpoint, params ? { params } : undefined);
    const batch = Array.isArray(data) ? data : data?.results;
    if (!Array.isArray(batch)) throw new Error("Unexpected messaging response.");
    batch.forEach(item => { if (item?.id != null) result.set(String(item.id), item); });
    if (Array.isArray(data) || !data.next) return [...result.values()];
    const next = new URL(data.next, "https://foodkindl.invalid");
    params = Object.fromEntries(next.searchParams.entries());
    const key = JSON.stringify(Object.entries(params).sort());
    if (!next.search || seenPages.has(key)) throw new Error("Invalid messaging pagination.");
    seenPages.add(key);
  }
}

function nameOf(member) {
  const name = String(member?.full_name || member?.profile?.full_name ||
    [member?.first_name, member?.last_name].filter(Boolean).join(" ") || "").trim();
  const username = String(member?.username || "").trim();
  return (name && !name.includes("@") ? name : "") ||
    (username && !username.includes("@") ? username : "") || "FoodKindl member";
}

function photoOf(member) {
  const photo = member?.profile?.profile_image_1_url || member?.profile?.profile_image_1 ||
    member?.profile_image_1_url || member?.profile_image_1;
  if (typeof photo !== "string" || !photo.trim()) return "";
  if (/^https?:\/\//i.test(photo) || photo.startsWith("/.netlify/")) return photo;
  return API_BASE + "/" + photo.replace(/^\/+/, "");
}

function isGroup(conversation) {
  return Boolean(conversation && conversation.conversation_type !== "direct");
}

function otherMember(conversation, userId) {
  return conversation?.other_user || conversation?.participants?.find(member =>
    member?.id != null && String(member.id) !== String(userId)) || null;
}

function conversationName(conversation, userId) {
  return isGroup(conversation) ? conversation.title || "FoodKindl group" : nameOf(otherMember(conversation, userId));
}

function readableDate(value, timeOnly = false) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date().toDateString() === date.toDateString();
  return date.toLocaleString("en-IN", timeOnly || today
    ? { hour: "numeric", minute: "2-digit" }
    : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function acceptedPeople(connections, userId) {
  const unique = new Map();
  for (const connection of connections) {
    if (connection.status && connection.status !== "accepted") continue;
    const senderId = String(connection?.sender?.id);
    const receiverId = String(connection?.receiver?.id);
    const member = senderId === String(userId) ? connection.receiver :
      receiverId === String(userId) ? connection.sender : null;
    if (member?.id == null || String(member.id) === String(userId)) continue;
    if ((member.profile?.account_type || member.account_type) === "partner") continue;
    unique.set(String(member.id), member);
  }
  return [...unique.values()].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
}

async function checkDirectAccess(memberId) {
  if (memberId == null) return { allowed: false, reason: "Recipient unavailable." };
  // Use the existing block status + profile access APIs. If unavailable,
  // do not send a message on the basis of stale or unknown access.
  try {
    const [block, member] = await Promise.all([
      api.get(`/auth/block-status/${encodeURIComponent(memberId)}/`),
      api.get(`/members/${encodeURIComponent(memberId)}/`),
    ]);
    if (block.data?.interaction_blocked !== false || block.data?.blocked_by_me === true) {
      return { allowed: false, reason: "Messaging is not available with this member." };
    }
    const profile = member.data || {};
    const visibility = String(profile.profile_visibility || profile.profile?.profile_visibility || "").toLowerCase();
    if (visibility === "public" || profile.connection_status === "connected") {
      return { allowed: true, reason: "" };
    }
    return { allowed: false, reason: "Connect with this private member before sending a message." };
  } catch {
    return { allowed: false, reason: "Messaging eligibility could not be verified. Try refreshing." };
  }
}

function InboxAvatar({ member, group = false, name = "" }) {
  const photo = group ? "" : photoOf(member);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photo]);
  if (photo && !failed) return <img className="fkmi-avatar" src={photo} alt="" onError={() => setFailed(true)} />;
  return <span className="fkmi-avatar fkmi-avatar-fallback" aria-hidden="true">
    {group ? <UsersRound size={21} /> : (name || nameOf(member)).charAt(0).toUpperCase()}
  </span>;
}

export default function MessagingInbox({ userId, onUnreadChanged }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get("conversation") || null;
  const [conversations, setConversations] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [contactQuery, setContactQuery] = useState("");
  const [messages, setMessages] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [listLoading, setListLoading] = useState(true);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [threadError, setThreadError] = useState("");
  const [composeError, setComposeError] = useState("");
  const [threadAccess, setThreadAccess] = useState({ allowed: false, reason: "" });
  const [sending, setSending] = useState(false);
  const [starting, setStarting] = useState(false);
  const mounted = useRef(false);
  const selectedRef = useRef(null);
  const listVersion = useRef(0);
  const threadVersion = useRef(0);
  const contactsVersion = useRef(0);
  const sendLock = useRef(false);
  const createLock = useRef(false);
  const threadBottom = useRef(null);
  const scrollRef = useRef(null);
  const scrollOnOpen = useRef(false);

  const selected = useMemo(() =>
    conversations.find(conversation => String(conversation.id) === selectedId) || null,
    [conversations, selectedId]);
  const selectedKey = selected?.id == null ? null : String(selected.id);
  const selectedOtherId = otherMember(selected, userId)?.id;
  const selectedGroup = isGroup(selected);
  const selectedActive = selected?.is_active !== false;

  const loadConversations = useCallback(async (foreground = false) => {
    if (userId == null) return;
    const version = ++listVersion.current;
    if (foreground) setListLoading(true);
    try {
      const rows = await fetchAllRows("/conversations/");
      if (!mounted.current || version !== listVersion.current) return;
      rows.sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));
      setConversations(rows);
      setListError("");
    } catch (error) {
      if (mounted.current && version === listVersion.current) setListError(messageError(error, "Conversations could not be loaded."));
    } finally {
      if (mounted.current && version === listVersion.current) setListLoading(false);
    }
  }, [userId]);

  const loadContacts = useCallback(async () => {
    if (userId == null) return [];
    const version = ++contactsVersion.current;
    setContactsLoading(true);
    setComposeError("");
    try {
      const result = acceptedPeople(await fetchAllRows("/connections/accepted/"), userId);
      if (mounted.current && version === contactsVersion.current) setContacts(result);
      return result;
    } catch (error) {
      if (mounted.current && version === contactsVersion.current) {
        setContacts([]);
        setComposeError(messageError(error, "Your connections could not be loaded."));
      }
      return [];
    } finally {
      if (mounted.current && version === contactsVersion.current) setContactsLoading(false);
    }
  }, [userId]);

  const loadThread = useCallback(async (id, foreground = false) => {
    if (id == null || selectedRef.current !== String(id)) return;
    const version = ++threadVersion.current;
    if (foreground) setThreadLoading(true);
    try {
      const result = await fetchAllRows(`/conversations/${encodeURIComponent(id)}/messages/`);
      if (!mounted.current || version !== threadVersion.current || selectedRef.current !== String(id)) return;
      result.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
      setMessages(result);
      setThreadError("");
      // The existing GET messages endpoint marks received messages as read.
      setConversations(current => current.map(conversation => String(conversation.id) === String(id)
        ? { ...conversation, unread_count: 0 } : conversation));
      onUnreadChanged?.();
    } catch (error) {
      if (mounted.current && version === threadVersion.current) setThreadError(messageError(error, "Messages could not be loaded."));
    } finally {
      if (mounted.current && version === threadVersion.current) setThreadLoading(false);
    }
  }, [onUnreadChanged]);

  useEffect(() => {
    mounted.current = true;
    loadConversations(true);
    const refreshVisible = () => {
      if (document.visibilityState === "visible") loadConversations();
    };
    const timer = window.setInterval(refreshVisible, LIST_REFRESH_MS);
    window.addEventListener("focus", refreshVisible);
    return () => {
      mounted.current = false;
      listVersion.current += 1;
      threadVersion.current += 1;
      contactsVersion.current += 1;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
    };
  }, [loadConversations]);

  useEffect(() => {
    if (!selectedKey) return;
    let cancelled = false;
    setThreadAccess({ allowed: false, reason: selectedGroup ? "" : "Checking messaging eligibility…" });
    async function refreshAccess() {
      const result = !selectedActive
        ? { allowed: false, reason: "This conversation no longer accepts messages." }
        : selectedGroup
          ? { allowed: true, reason: "" }
          : await checkDirectAccess(selectedOtherId);
      if (!cancelled && selectedRef.current === selectedKey) setThreadAccess(result);
    }
    refreshAccess();
    loadThread(selectedKey, true);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !sendLock.current) loadThread(selectedKey);
    }, THREAD_REFRESH_MS);
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        refreshAccess();
        loadThread(selectedKey);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      threadVersion.current += 1;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [selectedKey, selectedOtherId, selectedGroup, selectedActive, loadThread]);

  const lastMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (!selectedId) return;
    const el = scrollRef.current;
    if (el && messages.length > 0 && (scrollOnOpen.current || el.scrollHeight - el.scrollTop - el.clientHeight < 180)) {
      el.scrollTop = el.scrollHeight;
      scrollOnOpen.current = false;
    }
  }, [selectedId, lastMessageId, messages.length]);

  // Synchronize the URL with the active thread, including direct links from
  // MemberProfile. Only the authenticated conversation list supplies thread data.
  // When the list arrives, the existing selected memo resolves the requested ID.
  useEffect(() => {
    if (selectedRef.current === requestedId) return;
    selectedRef.current = requestedId;
    threadVersion.current += 1;
    scrollOnOpen.current = Boolean(requestedId);
    setSelectedId(requestedId);
    setMessages([]);
    setThreadError("");
    setThreadLoading(Boolean(requestedId));
    setThreadAccess({ allowed: false, reason: "" });
    if (requestedId) setComposeOpen(false);
  }, [requestedId]);

  function chooseConversation(conversation) {
    if (conversation?.id == null) return;
    setComposeOpen(false);
    const id = String(conversation.id);
    if (requestedId === id) return;
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.set("tab", "messages");
      next.set("conversation", id);
      return next;
    }, { replace: true });
  }

  function backToList() {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.set("tab", "messages");
      next.delete("conversation");
      return next;
    }, { replace: true });
  }

  async function startConversation(member) {
    if (createLock.current || member?.id == null) return;
    createLock.current = true;
    setStarting(true);
    setComposeError("");
    try {
      // A new conversation is offered from the user's actual accepted circle.
      const currentContacts = acceptedPeople(await fetchAllRows("/connections/accepted/"), userId);
      if (!currentContacts.some(contact => String(contact.id) === String(member.id))) {
        setComposeError("Connect with this member before starting a new conversation.");
        return;
      }
      const access = await checkDirectAccess(member.id);
      if (!access.allowed) {
        setComposeError(access.reason);
        return;
      }
      const { data } = await api.post("/conversations/", { user_id: member.id });
      if (!data?.id) throw new Error("Invalid conversation response.");
      if (!mounted.current) return;
      listVersion.current += 1;
      setListLoading(false);
      setConversations(previous => [data, ...previous.filter(item => String(item.id) !== String(data.id))]);
      chooseConversation(data);
      setContactQuery("");
      loadConversations();
    } catch (error) {
      if (mounted.current) setComposeError(messageError(error, "Unable to start conversation."));
    } finally {
      createLock.current = false;
      if (mounted.current) setStarting(false);
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    const conversation = selected;
    if (!conversation || sendLock.current || !threadAccess.allowed) return;
    const id = String(conversation.id);
    const text = String(drafts[id] || "").trim();
    if (!text || text.length > 3000 || selectedRef.current !== id) return;
    sendLock.current = true;
    setSending(true);
    setThreadError("");
    try {
      if (conversation.is_active === false) {
        setThreadAccess({ allowed: false, reason: "This conversation no longer accepts messages." });
        return;
      }
      if (!isGroup(conversation)) {
        const access = await checkDirectAccess(otherMember(conversation, userId)?.id);
        if (!access.allowed) {
          if (selectedRef.current === id) setThreadAccess(access);
          return;
        }
      }
      if (!mounted.current || selectedRef.current !== id) return;
      const { data } = await api.post(`/conversations/${encodeURIComponent(id)}/messages/`, { text });
      if (!mounted.current) return;
      setDrafts(previous => ({ ...previous, [id]: previous[id]?.trim() === text ? "" : previous[id] }));
      if (selectedRef.current === id) {
        threadVersion.current += 1;
        setMessages(previous => previous.some(message => String(message.id) === String(data?.id))
          ? previous : [...previous, data]);
        setThreadLoading(false);
        requestAnimationFrame(() => {
          if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        });
      }
      loadConversations();
    } catch (error) {
      if (mounted.current && selectedRef.current === id) setThreadError(messageError(error, "Your message could not be sent."));
    } finally {
      sendLock.current = false;
      if (mounted.current) setSending(false);
    }
  }

  const visibleConversations = conversations.filter(conversation => {
    if (onlyUnread && !(Number(conversation.unread_count) > 0)) return false;
    return (conversationName(conversation, userId) + " " + (conversation.last_message?.text || ""))
      .toLowerCase().includes(query.trim().toLowerCase());
  });
  const filteredContacts = contacts.filter(member => nameOf(member).toLowerCase().includes(contactQuery.trim().toLowerCase()));
  const activeDraft = selectedKey ? drafts[selectedKey] || "" : "";

  return (
    <section className="fkmi-inbox" aria-label="FoodKindl messaging">
      <header className="fkmi-heading">
        <div>
          <p className="fkmi-eyebrow">FoodKindl connections</p>
          <h1>Messaging</h1>
          <p>Keep in touch with your food community.</p>
        </div>
        <button type="button" className="fkmi-primary" onClick={() => {
          setComposeOpen(current => !current);
          if (!composeOpen) loadContacts();
        }}><SquarePen size={17} /> New message</button>
      </header>

      <div className={`fkmi-shell${selected ? " fkmi-thread-selected" : ""}${composeOpen ? " fkmi-compose-open" : ""}`}>
        <aside className="fkmi-list" aria-label="Conversations">
          <div className="fkmi-list-heading">
            <strong>Conversations</strong>
            <button type="button" className="fkmi-icon-btn" aria-label="Refresh conversations" disabled={listLoading} onClick={() => loadConversations(true)}><RefreshCw size={17} /></button>
          </div>
          <label className="fkmi-search"><Search size={17} /><input type="search" aria-label="Search conversations" placeholder="Search messages" value={query} onChange={event => setQuery(event.target.value)} /></label>
          <div className="fkmi-filters" aria-label="Conversation filters">
            <button type="button" aria-pressed={!onlyUnread} className={!onlyUnread ? "active" : ""} onClick={() => setOnlyUnread(false)}>All</button>
            <button type="button" aria-pressed={onlyUnread} className={onlyUnread ? "active" : ""} onClick={() => setOnlyUnread(true)}>Unread</button>
          </div>

          {composeOpen && (
            <section className="fkmi-compose-panel" aria-label="Start a conversation">
              <div className="fkmi-list-heading"><strong>New message</strong><button type="button" className="fkmi-icon-btn" onClick={() => setComposeOpen(false)} aria-label="Close new message"><X size={18} /></button></div>
              <label className="fkmi-search"><Search size={16} /><input type="search" aria-label="Search connections" placeholder="Search your connections" value={contactQuery} onChange={event => setContactQuery(event.target.value)} /></label>
              {composeError && <p className="fkmi-error" role="alert">{composeError}</p>}
              {contactsLoading ? <p className="fkmi-muted">Finding your connections…</p> : filteredContacts.length === 0 ? <p className="fkmi-muted">No matching connections. <Link to="/connect">Find people</Link></p> : (
                <div className="fkmi-contact-list">{filteredContacts.map(member =>
                  <button type="button" key={member.id} disabled={starting} className="fkmi-contact-row" onClick={() => startConversation(member)}>
                    <InboxAvatar member={member} /><span>{nameOf(member)}</span><MessageCircle size={17} />
                  </button>
                )}</div>
              )}
            </section>
          )}

          {listError && <p className="fkmi-error" role="alert">{listError}</p>}
          {requestedId && !conversations.some(item => String(item.id) === requestedId) && !listError && (
            listLoading
              ? <p className="fkmi-muted" role="status">Opening conversation…</p>
              : <p className="fkmi-error" role="alert">This conversation is unavailable. Refresh conversations or select another chat.</p>
          )}
          <div className="fkmi-conversation-list">
            {listLoading && !conversations.length ? <p className="fkmi-muted">Loading conversations…</p> :
              visibleConversations.length === 0 ? <p className="fkmi-muted">{onlyUnread ? "No unread messages." : "No conversations found."}</p> :
              visibleConversations.map(conversation => {
                const name = conversationName(conversation, userId);
                const unread = Number(conversation.unread_count) || 0;
                return <button
                  key={conversation.id}
                  type="button"
                  className={`fkmi-conversation-row${selectedId === String(conversation.id) ? " active" : ""}`}
                  aria-pressed={selectedId === String(conversation.id)}
                  onClick={() => chooseConversation(conversation)}
                >
                  <InboxAvatar member={otherMember(conversation, userId)} group={isGroup(conversation)} name={name} />
                  <span className="fkmi-row-copy"><strong>{name}</strong><small>{conversation.last_message?.text || "Start the conversation"}</small></span>
                  <span className="fkmi-row-meta"><small>{readableDate(conversation.last_message?.created_at || conversation.updated_at)}</small>{unread > 0 && <span className="fkmi-unread">{unread > 99 ? "99+" : unread}</span>}</span>
                </button>;
              })}
          </div>
        </aside>

        <section className="fkmi-thread" aria-label="Message thread">
          {!selected ? <div className="fkmi-empty-thread">
            <span className="fkmi-empty-icon"><MessageCircle size={35} /></span>
            <h2>Your conversations</h2><p>Select a conversation or start a new message with someone in your food circle.</p>
            <button type="button" className="fkmi-primary" onClick={() => { setComposeOpen(true); loadContacts(); }}><SquarePen size={17} /> New message</button>
          </div> : (
            <>
              <header className="fkmi-thread-heading">
                <button type="button" className="fkmi-icon-btn fkmi-back" aria-label="Back to conversations" onClick={backToList}><ArrowLeft size={21} /></button>
                <InboxAvatar member={otherMember(selected, userId)} group={selectedGroup} name={conversationName(selected, userId)} />
                <div className="fkmi-thread-person"><strong>{conversationName(selected, userId)}</strong><small>{selectedGroup ? "Group conversation" : "FoodKindl member"}</small></div>
                {!selectedGroup && selectedOtherId != null && <Link className="fkmi-profile-link" to={`/connect/member/${selectedOtherId}`}>View profile</Link>}
              </header>

              {threadError && <p className="fkmi-error" role="alert">{threadError}</p>}
              <div className="fkmi-message-list" ref={scrollRef} role="log" aria-label="Messages">
                {threadLoading && messages.length === 0 ? <p className="fkmi-muted">Loading messages…</p> : messages.length === 0 ? <p className="fkmi-muted">Say hello and start the conversation.</p> :
                  messages.map(message => {
                    const own = String(message?.sender?.id ?? message?.sender_id) === String(userId);
                    return <div key={message.id} className={`fkmi-message-row${own ? " own" : ""}`}>
                      {!own && <InboxAvatar member={message.sender} />}
                      <div className="fkmi-bubble">
                        {!own && selectedGroup && <strong className="fkmi-message-author">{nameOf(message.sender)}</strong>}
                        <p>{message.text}</p><small>{readableDate(message.created_at, false)}</small>
                      </div>
                    </div>;
                  })}
                <div ref={threadBottom} />
              </div>

              {!threadAccess.allowed && threadAccess.reason && <p className="fkmi-access-note"><LockKeyhole size={16} />{threadAccess.reason}{!selectedGroup && selectedActive && <button type="button" className="fkmi-recheck" onClick={async () => {
                const id = selectedKey;
                setThreadAccess({ allowed: false, reason: "Checking messaging eligibility…" });
                const access = await checkDirectAccess(selectedOtherId);
                if (mounted.current && selectedRef.current === id) setThreadAccess(access);
              }}>Check again</button>}</p>}
              <form className="fkmi-composer" onSubmit={sendMessage}>
                <textarea
                  value={activeDraft}
                  onChange={event => setDrafts(current => ({ ...current, [selectedKey]: event.target.value }))}
                  placeholder={threadAccess.allowed ? "Write a message…" : "Messaging unavailable"}
                  aria-label="Write a message"
                  maxLength={3000}
                  rows={2}
                  disabled={!threadAccess.allowed || sending}
                  onKeyDown={event => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <button type="submit" className="fkmi-primary fkmi-send" disabled={!activeDraft.trim() || !threadAccess.allowed || sending}>
                  <Send size={17} /> {sending ? "Sending…" : "Send"}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </section>
  );
}
