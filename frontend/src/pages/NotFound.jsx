import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "85vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#140c08",
        color: "#fff4e5",
        textAlign: "center",
        padding: "30px",
      }}
    >
      <div>
        <h1
          style={{
            fontSize: "90px",
            color: "#ff7900",
            margin: 0,
          }}
        >
          404
        </h1>

        <h2>Looks like this page is off the menu.</h2>

        <p>
          The page you're looking for doesn't exist
          or has been moved.
        </p>

        <Link
          to="/"
          style={{
            display: "inline-block",
            marginTop: "20px",
            padding: "14px 28px",
            borderRadius: "12px",
            background: "#ff7900",
            color: "#170b04",
            textDecoration: "none",
            fontWeight: 700,
          }}
        >
          Back to FoodKindl
        </Link>
      </div>
    </main>
  );
}