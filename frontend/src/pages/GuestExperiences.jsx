import React from "react";
import { Link } from "react-router-dom";
import trail from "../assets/trail.webp";
import paneer from "../assets/palak.webp";
import "./GuestCards.css";

export default function GuestExperiences({
  foodWalkTo = "/food-walk",
  aiKitchenTo = "/ai-kitchen",
}) {
  const cards = [
    {
      title: "Food Walk",
      image: trail,
      alt: "Three stops along a neighbourhood food trail",
      caption: "Illustrative food trail",
      text: "Discover cafés, local favourites and hidden food spots along your journey.",
      to: foodWalkTo,
      action: "Explore Food Walk",
    },
    {
      title: "AI Kitchen",
      image: paneer,
      alt: "Palak paneer served in a copper bowl with naan",
      caption: "Example recipe · Palak Paneer",
      text: "Wondering what to cook? Turn the ingredients you already have into delicious meals.",
      to: aiKitchenTo,
      action: "Try AI Kitchen",
    },
  ];

  return (
    <section id="ai-kitchen-preview" className="fkduo" aria-labelledby="fkg-explore-heading">
      <div className="fkduo-intro">
        <strong>Explore without signing up</strong>
        <h2 id="fkg-explore-heading">Adventure starts here.</h2>
        <p>Find something delicious on your route, or turn what you already have into something new.</p>
      </div>
      <div className="fkduo-panel">
        {cards.map(({ title, image, alt, caption, text, to, action }) => (
          <article key={title}>
            <div className="fkduo-title">
              <h3>{title}</h3>
              <span>Guest access</span>
            </div>
            <p>{text}</p>
            <figure>
              <img src={image} alt={alt} width="810" height="720" loading="lazy" decoding="async" />
              <figcaption>{caption}</figcaption>
            </figure>
            <Link to={to}>{action} <span aria-hidden="true">→</span></Link>
          </article>
        ))}
      </div>
    </section>
  );
}
