import { Link } from "react-router-dom";
import EmptyState from "../components/EmptyState.jsx";

export default function NotFound() {
  return (
    <EmptyState title="404: page not found." pip="error" pipMessage="Page missing.">
      <p>Check the address, or go back to the <Link to="/">review queue</Link>.</p>
    </EmptyState>
  );
}
