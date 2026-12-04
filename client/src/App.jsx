import { useEffect, useState } from "react";
import { NavLink, Outlet, Route, Routes } from "react-router-dom";
import ReviewQueue from "./pages/ReviewQueue.jsx";
import Projects from "./pages/Projects.jsx";
import Cv from "./pages/Cv.jsx";
import Posts from "./pages/Posts.jsx";
import Settings from "./pages/Settings.jsx";
import Admin from "./pages/Admin.jsx";
import NotFound from "./pages/NotFound.jsx";

const links = [
  ["/", "Queue"],
  ["/projects", "Projects"],
  ["/cv", "CV"],
  ["/posts", "Posts"],
  ["/settings", "Settings"],
  ["/admin", "Admin"]
];

function Layout() {
  const [theme, setTheme] = useState(() =>
    localStorage.getItem("career-theme") === "dark" ? "dark" : "light"
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem("career-theme", theme);
  }, [theme]);

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="topbar">
        <NavLink className="brand" to="/" aria-label="Career Assistant home">
          <span className="brand-mark" aria-hidden="true">P</span>
          <span>career-assistant</span>
        </NavLink>
        <nav aria-label="Primary navigation">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === "/"} className="nav-link">
              {label}
            </NavLink>
          ))}
        </nav>
        <button
          className="btn"
          type="button"
          onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
        >
          {theme === "light" ? "Dark mode" : "Light mode"}
        </button>
      </header>
      <main id="main-content">
        <Outlet context={{ theme, setTheme }} />
      </main>
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<ReviewQueue />} />
        <Route path="projects" element={<Projects />} />
        <Route path="cv" element={<Cv />} />
        <Route path="posts" element={<Posts />} />
        <Route path="settings" element={<Settings />} />
        <Route path="admin" element={<Admin />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
