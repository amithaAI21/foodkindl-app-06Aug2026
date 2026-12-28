import React, { useState } from "react";
import { MapPin, Utensils, ChevronDown, ChevronUp } from "lucide-react";
import { Photo, price } from "./Shared";
import { publicImage, foodKind, number } from "./partnerLogic";
import "./foodwalk-partner.css";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export function PartnerBadge({ p }) {
  if (!p?.is_foodkindl_partner) return null;
  return (
    <span style={{
      display: "inline-flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 6,
      maxWidth: "100%",
    }}>
      <span className="fw-partner-badge">
        <Utensils size={12} /> FoodKindl Partner
      </span>
      <span style={{
        display: "inline-block",
        color: "#a5d7a3",
        background: "rgba(79, 153, 81, .12)",
        border: "1px solid rgba(165, 215, 163, .45)",
        borderRadius: 7,
        padding: "4px 7px",
        fontSize: 11,
        fontWeight: 700,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
      }}>
        Immediate table reservations
      </span>
    </span>
  );
}

export function PartnerPhoto({ p }) {
  const [failed, setFailed] = useState(false);
  const src = p?.partner_image_url || p?.partner_restaurant_image_url;
  if (p?.is_foodkindl_partner && src && !failed) {
    return <img className="fw-partner-photo" src={src} alt={p.matched_dish?.name || p.name}
      loading="lazy" onError={() => setFailed(true)} />;
  }
  if (p?.is_foodkindl_partner && !String(p.id || "").startsWith("google-")) {
    return <div className="fw-partner-photo fw-photo-placeholder"><Utensils size={25} /></div>;
  }
  return <Photo p={p} />;
}

export function PartnerMenuLine({ p }) {
  if (!p?.is_foodkindl_partner) return null;
  const item = p.matched_dish;
  return item ? (
    <span className="fw-menu-line">{item.name}
      {number(item.price) != null && <> · {money.format(Number(item.price))}</>}
    </span>
  ) : <span className="fw-menu-line">Menu available</span>;
}

function Dish({ item }) {
  const [failed, setFailed] = useState(false);
  const src = publicImage(item.image_url);
  const type = foodKind(item.food_type);
  return (
    <div className="fw-dish">
      {src && !failed && <img src={src} alt={item.name} loading="lazy" onError={() => setFailed(true)} />}
      <div className="fw-dish-copy">
        <strong>{item.name}</strong>
        {item.description && <small>{item.description}</small>}
        {type && <span className={"fw-food-type " + type}>{type === "veg" ? "● Vegetarian" : "● Non-vegetarian"}</span>}
      </div>
      {number(item.price) != null && <strong className="fw-menu-price">{money.format(Number(item.price))}</strong>}
    </div>
  );
}

export function PartnerMenuPreview({ p }) {
  const [expanded, setExpanded] = useState(false);
  if (!p?.is_foodkindl_partner || !p.menu_items?.length) return null;
  const initial = p.matched_dish || p.menu_items[0];
  const items = expanded ? p.menu_items : [initial];
  return (
    <section className="fw-menu-preview" aria-label="Restaurant menu">
      <strong>Restaurant menu</strong>
      <small style={{ color: "#a5d7a3" }}>
        Immediate table reservations at FoodKindl Partner restaurants. Prices shown before discount.
      </small>
      {items.map(item => <Dish item={item} key={item.id} />)}
      {p.menu_items.length > 1 && <button type="button" className="fw-menu-toggle"
        onClick={() => setExpanded(v => !v)} aria-expanded={expanded}>
        {expanded ? "Show less" : "View full menu"} {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>}
    </section>
  );
}

export function PartnerResults({ rows, focus, page, setPage, onFocus }) {
  const visible = rows.slice(page * 5, page * 5 + 5);
  const pages = Math.ceil(rows.length / 5);
  return (
    <>
      <div className="fw-results">
        {visible.map(p => (
          <button type="button" key={p.id} className={"fw-result" + (focus?.id === p.id ? " fw-selected" : "")}
            onClick={() => onFocus(p)} aria-pressed={focus?.id === p.id}>
            <div className="fw-result-image"><PartnerPhoto p={p} key={p.id + (p.partner_image_url || "")} /></div>
            <div className="fw-result-content">
              <strong>{p.name}</strong>
              <PartnerBadge p={p} />
              <PartnerMenuLine p={p} />
              <span className="fw-result-details">
                {number(p.km) != null && <span><MapPin size={13} /> {Number(p.km).toFixed(1)} km</span>}
                {number(p.rating) > 0 && <span>★ {p.rating}</span>}
                {!p.is_foodkindl_partner && <span>{price(p)}</span>}
              </span>
              {p.address && <small className="fw-result-address">{p.address}</small>}
              {p.credits?.map((credit, index) => credit?.provider && (
                <small key={index} className="fw-result-address">{credit.provider}</small>
              ))}
            </div>
          </button>
        ))}
      </div>
      {pages > 1 && <div className="wrow fw-pages">
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>‹ Previous</button>
        <small>{page + 1} / {pages}</small>
        <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
      </div>}
    </>
  );
}
