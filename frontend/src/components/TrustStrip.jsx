import {
  MapPin,
  BadgeCheck,
  ShieldCheck,
  HeartHandshake,
  ArrowRight,
} from "lucide-react";

import { Link } from "react-router-dom";

import "../styles/TrustStrip.css";

const trustItems = [
  {
    icon: MapPin,
    title: "Public venues first",
    description:
      "Choose a public café or restaurant for your first meetup.",
  },
  {
    icon: BadgeCheck,
    title: "Profile verification",
    description:
      "Explore our verification process before meeting someone.",
  },
  {
    icon: ShieldCheck,
    title: "SOS & emergency support",
    description:
      "Explore location sharing and emergency contact features.",
  },
  {
    icon: HeartHandshake,
    title: "Not a dating app",
    description:
      "Built for food, friendship and genuine community connections.",
  },
];

export default function TrustStrip() {
  return (
    <section
      className="fk-trust"
      aria-labelledby="fk-trust-title"
    >
      <div className="fk-trust-container">

        <div className="fk-trust-heading">

          <span className="fk-trust-eyebrow">
            TRUST & SAFETY
          </span>

          <h2 id="fk-trust-title">
            Meet with confidence.
          </h2>

        </div>

        <div className="fk-trust-grid">

          {trustItems.map((item) => {
            const Icon = item.icon;

            return (
              <div
                className="fk-trust-item"
                key={item.title}
              >
                <div className="fk-trust-icon">
                  <Icon
                    size={24}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </div>

                <div className="fk-trust-content">
                  <h3>{item.title}</h3>

                  <p>{item.description}</p>
                </div>
              </div>
            );
          })}

        </div>

        <div className="fk-trust-links">

          <Link to="/safety">
            Safety Centre
            <ArrowRight size={15} />
          </Link>

          <span aria-hidden="true">•</span>

          <Link to="/community-guidelines">
            Community Guidelines
            <ArrowRight size={15} />
          </Link>

        </div>

      </div>
    </section>
  );
}