import {
  ArrowLeft,
  CircleHelp,
  HeartHandshake,
  Mail,
  MapPin,
  Send,
  ShieldAlert,
  CheckCircle2,
} from "lucide-react";

import { useState, useRef } from "react";

import { Link } from "react-router-dom";

import api from "../api";


/* ============================================================
   CONTACT CONFIGURATION
============================================================ */

const SUPPORT_EMAIL = "foodkindl74@gmail.com";


/* ============================================================
   INITIAL FORM
============================================================ */

const initialForm = {
  full_name: "",
  email: "",
  reason: "",
  message: "",
};


/* ============================================================
   ENQUIRY TYPES
============================================================ */

const enquiryTypes = [
  {
    value: "general",
    label: "General enquiry",
  },
  {
    value: "account_support",
    label: "Account support",
  },
  {
    value: "safety",
    label: "Safety concern",
  },
  {
    value: "report",
    label: "Report a user or content",
  },
  {
    value: "partnership",
    label: "Partnership",
  },
  {
    value: "creator",
    label: "Creator collaboration",
  },
  {
    value: "careers",
    label: "Careers",
  },
  {
    value: "media",
    label: "Media enquiry",
  },
];


/* ============================================================
   CONTACT COMPONENT
============================================================ */

export default function Contact() {

  const [form, setForm] = useState(initialForm);

  const [submitting, setSubmitting] =
    useState(false);

  const [statusMessage, setStatusMessage] =
    useState("");

  const [error, setError] = useState("");

  const busy = useRef(false);


  /* ==========================================================
     HANDLE FORM CHANGES
  ========================================================== */

  function handleChange(event) {

    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));

    setError("");
    setStatusMessage("");
  }


  /* ==========================================================
     SUBMIT CONTACT FORM
  ========================================================== */

  async function handleSubmit(event) {

  event.preventDefault();

  if (busy.current) return;

  const fullName = form.full_name.trim();
  const email = form.email.trim().toLowerCase();
  const message = form.message.trim();

  if (
    !fullName ||
    !email ||
    !form.reason ||
    !message
  ) {
    setError("Please fill in all required fields.");
    return;
  }

  if (fullName.length < 2) {
    setError("Please enter your full name.");
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setError("Please enter a valid email address.");
    return;
  }

  busy.current = true;

  setSubmitting(true);
  setError("");
  setStatusMessage("");

  try {

    const response = await api.post(
      "/website/contact/",
      {
        name: fullName,
        email,
        subject: form.reason,
        message,
      },
      {
        timeout: 15000,
      }
    );

    if (response.data?.success !== true) {
      setError(
        "Unable to confirm message delivery."
      );
      return;
    }

    setStatusMessage(
      "Thank you for reaching out! Your message has been received."
    );

    setForm(initialForm);

  } catch (err) {

    const status = err.response?.status;
    const data = err.response?.data;

    console.error("Contact API error:", {
      status,
      url: err.config?.url,
      baseURL: err.config?.baseURL,
    });

    if (status === 404) {

      setError(
        "Contact service is currently unavailable."
      );

    } else if (status === 400) {

      const errors = Object.values(
        data || {}
      )
        .flat()
        .join(" ");

      setError(
        errors || "Please check your details."
      );

    } else if (status === 429) {

      setError(
        "Too many requests. Please try again later."
      );

    } else if (status === 503) {

      setError(
        "Unable to send your message. Please email foodkindl74@gmail.com directly."
      );

    } else if (
      err.code === "ECONNABORTED"
    ) {

      setError(
        "The request timed out. We couldn't confirm delivery."
      );

    } else {

      setError(
        "Unable to send your message. Please try again."
      );
    }

  } finally {

    busy.current = false;
    setSubmitting(false);
  }
}


  /* ==========================================================
     CONTACT PAGE
  ========================================================== */

  return (

    <main className="fk-contact">


      {/* =====================================================
          HEADER
      ===================================================== */}

      <header className="fkc-header">

        <Link
          to="/"
          className="fkc-back"
        >
          <ArrowLeft size={17} />

          Back to Homepage
        </Link>


        <div className="fkc-heading">

          <HeartHandshake size={32} />

          <h1>
            Contact <span>Us</span>
          </h1>

          <p>
            We'd love to hear from you.
          </p>

        </div>

      </header>


      {/* =====================================================
          MAIN CONTACT GRID
      ===================================================== */}

      <section className="fkc-grid">


        {/* ===================================================
            LEFT PANEL — CONTACT INFORMATION
        =================================================== */}

        <aside className="fkc-panel fkc-contact-info">

          <h2>Get in touch</h2>

          <p className="fkc-description">
            Have a question, suggestion or partnership
            opportunity? We're here to help.
          </p>


          {/* EMAIL */}

          <div className="fkc-info">

            <div className="fkc-icon">
              <Mail size={21} />
            </div>

            <div className="fkc-info-content">

              <small>Email address</small>

              <a href={`mailto:${SUPPORT_EMAIL}`}>
                {SUPPORT_EMAIL}
              </a>

            </div>

          </div>


          {/* LOCATION */}

          <div className="fkc-info">

            <div className="fkc-icon">
              <MapPin size={21} />
            </div>

            <div className="fkc-info-content">

              <small>Location</small>

              <span>Bengaluru, India</span>

            </div>

          </div>


          {/* RESPONSE TIME */}

          <div className="fkc-info">

            <div className="fkc-icon">
              <CircleHelp size={21} />
            </div>

            <div className="fkc-info-content">

              <small>Response time</small>

              <span>
                Usually within 2 business days
              </span>

            </div>

          </div>


          {/* SAFETY NOTICE */}

          <div className="fkc-notice">

            <ShieldAlert size={20} />

            <p>
              For emergencies, please contact your
              local emergency services. FoodKindl
              is not an emergency service.
            </p>

          </div>

        </aside>


        {/* ===================================================
            RIGHT PANEL — CONTACT FORM
        =================================================== */}

        <section className="fkc-panel">

          <h2>Send a message</h2>

          <p className="fkc-description">
            Fill in your details and we'll get back
            to you soon.
          </p>


          <form
            onSubmit={handleSubmit}
            aria-busy={submitting}
          >


            {/* FULL NAME AND EMAIL */}

            <div className="fkc-fields">


              {/* FULL NAME */}

              <label htmlFor="contact-name">

                Full name

                <span className="fkc-required">
                  {" "}*
                </span>

                <input
                  id="contact-name"
                  type="text"
                  name="full_name"
                  value={form.full_name}
                  onChange={handleChange}
                  autoComplete="name"
                  placeholder="Enter your full name"
                  maxLength={150}
                  disabled={submitting}
                  required
                />

              </label>


              {/* EMAIL ADDRESS */}

              <label htmlFor="contact-email">

                Email address

                <span className="fkc-required">
                  {" "}*
                </span>

                <input
                  id="contact-email"
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  autoComplete="email"
                  placeholder="you@example.com"
                  disabled={submitting}
                  required
                />

              </label>

            </div>


            {/* ENQUIRY TYPE */}

            <label htmlFor="contact-reason">

              Enquiry type

              <span className="fkc-required">
                {" "}*
              </span>

              <select
                id="contact-reason"
                name="reason"
                value={form.reason}
                onChange={handleChange}
                disabled={submitting}
                required
              >

                <option value="">
                  Select a category
                </option>

                {enquiryTypes.map((item) => (

                  <option
                    key={item.value}
                    value={item.value}
                  >
                    {item.label}
                  </option>

                ))}

              </select>

            </label>


            {/* MESSAGE */}

            <label htmlFor="contact-message">

              Message

              <span className="fkc-required">
                {" "}*
              </span>

              <textarea
                id="contact-message"
                name="message"
                value={form.message}
                onChange={handleChange}
                placeholder="How can we help you?"
                rows={5}
                maxLength={2000}
                disabled={submitting}
                required
              />

              <small className="fkc-character-count">
                {form.message.length} / 2000
              </small>

            </label>


            {/* ERROR MESSAGE */}

            {error && (

              <div
                role="alert"
                className="fkc-error"
              >
                <ShieldAlert size={18} />

                <span>{error}</span>
              </div>

            )}


            {/* SUCCESS MESSAGE */}

            {statusMessage && (

              <div
                role="status"
                className="fkc-success"
              >
                <CheckCircle2 size={18} />

                <span>{statusMessage}</span>
              </div>

            )}


            {/* SUBMIT BUTTON */}

            <button
              type="submit"
              className="fkc-submit"
              disabled={submitting}
            >

              {submitting ? (

                "Sending..."

              ) : (

                <>
                  Send Message

                  <Send size={17} />
                </>

              )}

            </button>

          </form>

        </section>

      </section>


      {/* =====================================================
          CONTACT PAGE CSS
      ===================================================== */}

      <style>{`

        /* ===================================================
           MAIN PAGE
        =================================================== */

        .fk-contact {
          box-sizing: border-box;
          width: 100%;
          max-width: 1120px;
          margin: 0 auto;
          padding: 20px 24px 24px;
          color: #fff5eb;
          font-family: inherit;
          line-height: 1.5;
          font-size: 15px;
          color-scheme: dark;
        }

        .fk-contact * {
          box-sizing: border-box;
        }


        /* ===================================================
           HEADER
        =================================================== */

        .fk-contact .fkc-header {
          display: grid;
          grid-template-columns: 1fr 2fr 1fr;
          align-items: start;
          text-align: center;
          margin: 0 0 24px;
          padding: 0;
          background: none;
        }

        .fk-contact .fkc-heading {
          grid-column: 2;
          text-align: center;
        }

        .fk-contact .fkc-heading svg {
          color: #ff873e;
        }

        .fk-contact .fkc-heading h1 {
          font-size: clamp(28px, 3vw, 38px);
          font-weight: 700;
          line-height: 1.2;
          margin: 6px 0;
          color: #fff5eb;
          letter-spacing: -0.6px;
        }

        .fk-contact .fkc-heading h1 span {
          color: #ff873e;
        }

        .fk-contact .fkc-heading p {
          margin: 6px 0;
          color: #d4c5b8;
          font-size: 15px;
        }


        /* BACK BUTTON */

        .fk-contact .fkc-back {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          color: #ffad76;
          text-decoration: none;
          font-size: 14px;
          justify-self: start;
          padding: 8px 0;
          white-space: nowrap;
          transition: color 0.2s ease;
        }

        .fk-contact .fkc-back:hover {
          color: #ff873e;
        }


        /* ===================================================
           CONTACT GRID
        =================================================== */

        .fk-contact .fkc-grid {
          display: grid;
          grid-template-columns:
            minmax(0, 0.85fr)
            minmax(0, 1.35fr);

          gap: 20px;
          align-items: stretch;
        }


        /* ===================================================
           CONTACT PANELS
        =================================================== */

        .fk-contact .fkc-panel {
          min-width: 0;
          padding: 26px;
          background:
            linear-gradient(
              145deg,
              #25190f,
              #17110d
            );

          border: 1px solid #62402b;
          border-radius: 18px;

          box-shadow:
            0 8px 24px rgba(0, 0, 0, 0.12);
        }

        .fk-contact .fkc-panel h2 {
          font-size: 22px;
          font-weight: 700;
          color: #fff5eb;
          margin: 0 0 8px;
          line-height: 1.3;
        }

        .fk-contact .fkc-description {
          color: #cbb9aa;
          font-size: 14px;
          line-height: 1.6;
          margin: 0 0 18px;
        }


        /* ===================================================
           CONTACT INFORMATION
        =================================================== */

        .fk-contact .fkc-info {
          display: flex;
          gap: 14px;
          align-items: center;
          padding: 16px 0;
          border-bottom: 1px solid #493427;
          overflow-wrap: anywhere;
        }

        .fk-contact .fkc-icon {
          width: 42px;
          height: 42px;
          min-width: 42px;
          border-radius: 12px;

          display: flex;
          align-items: center;
          justify-content: center;

          background: rgba(255, 135, 62, 0.1);
          border: 1px solid rgba(255, 135, 62, 0.2);
          color: #ff873e;
        }

        .fk-contact .fkc-info-content {
          display: grid;
          gap: 4px;
          min-width: 0;
        }

        .fk-contact .fkc-info-content small {
          color: #c5b4a5;
          font-size: 12px;
          font-weight: 500;
        }

        .fk-contact .fkc-info-content a,
        .fk-contact .fkc-info-content span {
          color: #fff5eb;
          font-size: 14px;
          font-weight: 500;
          text-decoration: none;
        }

        .fk-contact .fkc-info-content a:hover {
          color: #ff873e;
          text-decoration: underline;
        }


        /* ===================================================
           SAFETY NOTICE
        =================================================== */

        .fk-contact .fkc-notice {
          display: flex;
          gap: 12px;
          align-items: flex-start;
          margin-top: 22px;
          padding: 15px;
          border-radius: 12px;

          background: #332218;
          border: 1px solid #59402e;

          color: #e7cbb5;
        }

        .fk-contact .fkc-notice svg {
          color: #ff873e;
          flex-shrink: 0;
        }

        .fk-contact .fkc-notice p {
          margin: 0;
          font-size: 13px;
          line-height: 1.6;
        }


        /* ===================================================
           FORM
        =================================================== */

        .fk-contact form {
          display: grid;
          gap: 16px;
          margin: 0;
        }

        .fk-contact .fkc-fields {
          display: grid;
          grid-template-columns:
            repeat(2, minmax(0, 1fr));
          gap: 14px;
        }

        .fk-contact label {
          display: block;
          color: #fff5eb;
          font-size: 14px;
          font-weight: 600;
          margin: 0;
        }

        .fk-contact .fkc-required {
          color: #ff873e;
        }


        /* INPUT FIELDS */

        .fk-contact input,
        .fk-contact select,
        .fk-contact textarea {
          display: block;

          width: 100%;
          min-width: 0;

          margin: 6px 0 0;
          padding: 12px 14px;

          border: 1px solid #62402b;
          border-radius: 10px;

          background: #120e0b;
          color: #fff5eb;

          font-family: inherit;
          font-size: 14px;
          font-weight: 400;

          line-height: 1.4;

          transition:
            border-color 0.2s ease,
            box-shadow 0.2s ease;
        }

        .fk-contact input,
        .fk-contact select {
          min-height: 46px;
        }

        .fk-contact textarea {
          resize: vertical;
          min-height: 120px;
        }

        .fk-contact input::placeholder,
        .fk-contact textarea::placeholder {
          color: #b8a99c;
        }

        .fk-contact input:focus,
        .fk-contact select:focus,
        .fk-contact textarea:focus {
          outline: none;
          border-color: #ff873e;

          box-shadow:
            0 0 0 3px rgba(255, 135, 62, 0.12);
        }

        .fk-contact :focus-visible {
          outline: 2px solid #ffad76;
          outline-offset: 3px;
        }

        .fk-contact select option {
          background: #21150f;
          color: #fff5eb;
        }


        /* CHARACTER COUNT */

        .fk-contact .fkc-character-count {
          display: block;
          text-align: right;
          margin-top: 5px;
          color: #bba797;
          font-size: 11px;
          font-weight: 400;
        }


        /* ===================================================
           SEND MESSAGE BUTTON
        =================================================== */

        .fk-contact .fkc-submit {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;

          width: 100%;
          min-height: 48px;

          border: 0;
          border-radius: 10px;

          background: #ff873e;
          color: #201007;

          font-family: inherit;
          font-size: 15px;
          font-weight: 700;

          padding: 13px;

          cursor: pointer;

          transition:
            background 0.2s ease,
            transform 0.2s ease;
        }

        .fk-contact .fkc-submit:hover:not(:disabled) {
          background: #ff9c60;
          transform: translateY(-1px);
        }

        .fk-contact .fkc-submit:disabled {
          opacity: 0.6;
          cursor: wait;
        }


        /* ===================================================
           SUCCESS AND ERROR MESSAGES
        =================================================== */

        .fk-contact .fkc-error,
        .fk-contact .fkc-success {
          display: flex;
          gap: 10px;
          align-items: center;

          margin: 0;
          padding: 12px 14px;

          border-radius: 10px;
          font-size: 13px;
          overflow-wrap: anywhere;
        }

        .fk-contact .fkc-error {
          background: rgba(220, 70, 70, 0.12);
          color: #ffb3a7;
          border: 1px solid rgba(220, 70, 70, 0.3);
        }

        .fk-contact .fkc-success {
          background: rgba(70, 180, 95, 0.12);
          color: #b8e7b0;
          border: 1px solid rgba(70, 180, 95, 0.3);
        }

        .fk-contact .fkc-error svg,
        .fk-contact .fkc-success svg {
          flex-shrink: 0;
        }


        /* ===================================================
           TABLET AND MOBILE
        =================================================== */

        @media (max-width: 760px) {

          .fk-contact {
            padding: 12px 16px 0;
            margin-bottom: 0;
            min-height: auto;
          }

          .fk-contact .fkc-header {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
            margin-bottom: 18px;
          }

          .fk-contact .fkc-back {
            align-self: flex-start;
          }

          .fk-contact .fkc-grid {
            grid-template-columns: 1fr;
            gap: 14px;
            margin-bottom: 0;
          }

          .fk-contact .fkc-panel {
            padding: 18px;
            margin-bottom: 0;
          }

          .fk-contact .fkc-heading h1 {
            font-size: 29px;
          }

          .fk-contact .fkc-panel h2 {
            font-size: 20px;
          }

          .fk-contact input,
          .fk-contact select,
          .fk-contact textarea {
            font-size: 16px;
          }

          .fk-contact .fkc-info {
            padding: 13px 0;
          }

        }


        /* ===================================================
           SMALL MOBILE DEVICES
        =================================================== */

        @media (max-width: 480px) {

          .fk-contact .fkc-fields {
            grid-template-columns: 1fr;
            gap: 14px;
          }

          .fk-contact .fkc-panel {
            padding: 16px;
          }

          .fk-contact .fkc-description {
            font-size: 13px;
          }

          .fk-contact .fkc-notice p {
            font-size: 12px;
          }

          .fk-contact .fkc-heading h1 {
            font-size: 27px;
          }

          .fk-contact .fkc-info-content a,
          .fk-contact .fkc-info-content span {
            font-size: 13px;
          }

        }

      `}</style>

    </main>
  );
}