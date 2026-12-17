import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Bike, CalendarDays, CarFront,
  Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3, ExternalLink, Eye, EyeOff, FileText,
  Filter, Gauge, KeyRound, Leaf, LayoutDashboard, LogOut, Menu, MoreHorizontal, Plus,
  Recycle, Search, Settings, ShieldCheck, Truck, Upload, Wallet, X
} from "lucide-react";

const readSavedSession = () => {
  try {
    const saved = JSON.parse(localStorage.getItem("scrapx_session"));
    return saved?.token && saved?.user ? saved : null;
  } catch {
    localStorage.removeItem("scrapx_session");
    return null;
  }
};

const api = async (url, options = {}) => {
  const session = readSavedSession();
  const headers = new Headers(options.headers || {});
  if (session?.token) headers.set("Authorization", `Bearer ${session.token}`);
  const response = await fetch(`/api${url}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fallbackMessage = response.status >= 500
      ? "Cannot reach the API server or database. Make sure the backend is running."
      : "Something went wrong.";
    const error = new Error(data.message || fallbackMessage);
    error.status = response.status;
    if (response.status === 401 && session?.token) {
      localStorage.removeItem("scrapx_session");
      window.dispatchEvent(new Event("scrapx:session-expired"));
    }
    throw error;
  }
  return data;
};

const currency = (amount = 0) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 0
}).format(amount);

const dateLabel = (date) => date ? new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
const statuses = ["Submitted", "Under review", "Inspection scheduled", "Pickup scheduled", "Picked up", "Recycling", "Completed", "Cancelled"];
const initials = (name = "ScrapX Admin") => name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase();

function App() {
  const [session, setSession] = useState(readSavedSession);
  const [authChecking, setAuthChecking] = useState(() => Boolean(readSavedSession()?.token));
  const [page, setPage] = useState("Overview");
  const [dashboard, setDashboard] = useState(null);
  const [requests, setRequests] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [report, setReport] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All requests");
  const [showForm, setShowForm] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [selected, setSelected] = useState(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    const handleExpiredSession = () => {
      localStorage.removeItem("scrapx_session");
      setSession(null);
      setAuthChecking(false);
    };
    window.addEventListener("scrapx:session-expired", handleExpiredSession);
    return () => window.removeEventListener("scrapx:session-expired", handleExpiredSession);
  }, []);

  useEffect(() => {
    if (!session?.token) {
      setAuthChecking(false);
      return undefined;
    }
    let active = true;
    api("/auth/me")
      .then(({ user }) => {
        if (!active) return;
        const validSession = { ...session, user };
        localStorage.setItem("scrapx_session", JSON.stringify(validSession));
        setSession(validSession);
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401) {
          localStorage.removeItem("scrapx_session");
          setSession(null);
        } else {
          setError(err.message);
        }
      })
      .finally(() => { if (active) setAuthChecking(false); });
    return () => { active = false; };
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [overview, allRequests, allVehicles, allNotifications] = await Promise.all([
        api("/dashboard"), api("/requests"), api("/vehicles"), api("/notifications")
      ]);
      setDashboard(overview);
      setRequests(allRequests);
      setVehicles(allVehicles);
      setNotifications(allNotifications);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (session) refresh(); }, [refresh, session]);

  useEffect(() => {
    if (!session) return;
    if (page === "Reports") api("/reports").then(setReport).catch((err) => setError(err.message));
    if (page === "Notifications") api("/notifications").then(setNotifications).catch((err) => setError(err.message));
  }, [page, session]);

  const notify = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  };

  const filteredRequests = useMemo(() => requests.filter((request) => {
    const vehicle = request.vehicle || {};
    const owner = request.owner || {};
    const searchable = `${request.requestNumber} ${vehicle.make} ${vehicle.model} ${vehicle.registrationNumber} ${owner.name}`.toLowerCase();
    return searchable.includes(search.toLowerCase()) && (filter === "All requests" || request.status === filter);
  }), [requests, search, filter]);

  const openRequest = (request) => setSelected(request);
  const closeModal = () => { setShowForm(false); setShowHelp(false); setSelected(null); };
  const handleAuthenticated = (result) => {
    localStorage.setItem("scrapx_session", JSON.stringify(result));
    setSession(result);
    setAuthChecking(false);
    setError("");
    setPage("Overview");
  };
  const logout = () => {
    localStorage.removeItem("scrapx_session");
    setSession(null);
    setDashboard(null);
    setRequests([]);
    setVehicles([]);
    setReport(null);
    setNotifications([]);
    setError("");
    setPage("Overview");
  };
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setShowForm(false);
        setShowHelp(false);
        setSelected(null);
        setMobileNav(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = showForm || showHelp || selected ? "hidden" : "";
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [showForm, showHelp, selected]);
  const updatedRequest = async (message) => {
    await refresh();
    if (selected) {
      const current = await api("/requests");
      setSelected(current.find((request) => request._id === selected._id) || null);
    }
    notify(message);
  };

  const unreadNotifications = notifications.filter((item) => !item.read).length;
  const markAllNotificationsRead = async () => {
    try {
      await api("/notifications/read", { method: "PATCH" });
      setNotifications((current) => current.map((item) => ({ ...item, read: true })));
      notify("All notifications marked as read.");
    } catch (err) {
      setError(err.message);
    }
  };
  const openNotification = async (item) => {
    if (!item.read && item.requestId && item.notificationId) {
      api(`/notifications/${item.requestId}/${item.notificationId}/read`, { method: "PATCH" })
        .then(() => setNotifications((current) => current.map((n) => (n.id === item.id ? { ...n, read: true } : n))))
        .catch(() => {});
    }
    const match = requests.find((request) => request.requestNumber === item.requestNumber);
    if (match) setSelected(match);
  };

  const navItems = [
    { label: "Overview", icon: LayoutDashboard },
    { label: "Scrap requests", icon: Recycle, count: dashboard?.stats?.activeRequests },
    { label: "Vehicles", icon: CarFront },
    { label: "Reports", icon: Gauge },
    { label: "Notifications", icon: Bell, count: unreadNotifications || null }
  ];

  if (authChecking) return <div className="auth-loading"><div className="spinner" /><span>Checking your account…</span></div>;
  if (!session) return <AuthScreen onAuthenticated={handleAuthenticated} />;

  const accountName = session.user.username;
  const isAdminUser = session.user.role === "admin";
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark"><Recycle size={20} strokeWidth={2.5} /></div><span>scrap<span className="brand-x">X</span></span></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav">
          {navItems.map(({ label, icon: Icon, count }) => (
            <button key={label} onClick={() => { setPage(label); setMobileNav(false); }} className={`nav-link ${page === label ? "active" : ""}`} aria-current={page === label ? "page" : undefined}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{count > 0 && <span className="nav-count">{count}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="impact-card"><div className="impact-icon"><Leaf size={17} /></div><p>Making a cleaner<br />tomorrow, together.</p><span>Every vehicle counts <ArrowUpRight size={13} /></span><div className="impact-sun" /></div>
          <button className={`nav-link ${page === "Settings" ? "active" : ""}`} onClick={() => { setPage("Settings"); setMobileNav(false); }} aria-current={page === "Settings" ? "page" : undefined}><Settings size={18} strokeWidth={1.8} /><span>Settings</span></button>
          <div className="profile-row"><div className="avatar">{initials(accountName)}</div><div className="profile-copy"><strong>{accountName}</strong><span>{isAdminUser ? "Administrator" : "ScrapX member"}</span></div><button className="logout-button" onClick={logout} aria-label="Log out"><LogOut size={16} /></button></div>
        </div>
      </aside>
      {mobileNav && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}

      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileNav(!mobileNav)} aria-label="Toggle menu"><Menu size={21} /></button>
          <div className="breadcrumbs">Workspace <ChevronRight size={14} /> <strong>{page}</strong></div>
          <div className="top-actions">
            <div className="top-date"><CalendarDays size={15} />{new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</div>
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setPage("Notifications")}><Bell size={18} />{unreadNotifications > 0 && <i />}</button>
            <div className="top-avatar">{initials(accountName)}</div>
          </div>
        </header>

        <div className="page-content">
          {error && <div className="alert"><CircleHelp size={18} /><div><strong>Couldn’t load your workspace</strong><span>{error}. Check that the API and MongoDB are running.</span></div><button onClick={refresh} className="alert-retry">Try again</button></div>}
          {page === "Overview" && <Overview dashboard={dashboard} requests={requests} loading={loading} accountName={accountName} onCreate={() => setShowForm(true)} onOpen={openRequest} onNavigate={setPage} onOpenHelp={() => setShowHelp(true)} />}
          {page === "Scrap requests" && <RequestsPage requests={filteredRequests} search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} onCreate={() => setShowForm(true)} onOpen={openRequest} />}
          {page === "Vehicles" && <VehiclesPage vehicles={vehicles} onCreate={() => setShowForm(true)} />}
          {page === "Reports" && <ReportsPage report={report} />}
          {page === "Notifications" && <NotificationsPage notifications={notifications} unreadCount={unreadNotifications} onMarkAllRead={markAllNotificationsRead} onOpen={openNotification} />}
          {page === "Settings" && <SettingsPage user={session.user} onNotify={notify} />}
        </div>
      </main>
      <nav className="mobile-tabbar" aria-label="Primary navigation">
        {navItems.map(({ label, icon: Icon }) => {
          const shortLabel = label === "Scrap requests" ? "Requests" : label === "Notifications" ? "Alerts" : label;
          return <button
            key={label}
            className={`mobile-tab ${page === label ? "active" : ""}`}
            onClick={() => setPage(label)}
            aria-label={label}
            aria-current={page === label ? "page" : undefined}
          >
            <Icon size={18} strokeWidth={1.8} />
            <span>{shortLabel}</span>
          </button>;
        })}
      </nav>

      {showForm && <RequestModal onClose={closeModal} onSuccess={async () => { closeModal(); await refresh(); notify("Scrap request created successfully."); }} />}
      {showHelp && <HelpModal onClose={closeModal} isAdminUser={isAdminUser} />}
      {selected && <RequestDetail request={selected} isAdminUser={isAdminUser} onClose={closeModal} onUpdate={updatedRequest} />}
      {toast && <div className="toast"><Check size={17} />{toast}</div>}
    </div>
  );
}

function PasswordInput(props) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-wrap">
      <input {...props} type={visible ? "text" : "password"} />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [invitationCode, setInvitationCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isRegister = mode === "register" || mode === "admin-register";
  const isAdmin = mode === "admin" || mode === "admin-register";
  const isAdminRegister = mode === "admin-register";

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError("");
    setUsername("");
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setInvitationCode("");
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (isRegister && password !== confirmPassword) {
      setError("Your passwords don’t match.");
      return;
    }

    setBusy(true);
    try {
      const endpoint = isAdminRegister
        ? "/auth/admin/register"
        : isAdmin
          ? "/auth/admin/login"
          : `/auth/${mode}`;
      const result = await api(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, password, invitationCode: invitationCode.trim() })
      });
      onAuthenticated(result);
    } catch (err) {
      const hasEdgeSpace = password !== password.trim();
      setError(hasEdgeSpace ? `${err.message} (Remove the extra space at the start or end of your password.)` : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <section className="auth-story">
        <div className="auth-brand"><span className="brand-mark"><Recycle size={20} strokeWidth={2.5} /></span><span>scrap<span className="brand-x">X</span></span></div>
        <div className="auth-story-copy">
          <span className="auth-kicker"><i /> SMARTER AUTO RECYCLING</span>
          <h1>A greener next life<br />starts right here.</h1>
          <p>One place to register vehicles, coordinate pickups and follow every recycling journey through to settlement.</p>
          <div className="auth-art" aria-hidden="true">
            <div className="auth-art-sun" />
            <span className="auth-art-leaf leaf-a"><Leaf size={40} /></span>
            <span className="auth-art-leaf leaf-b"><Leaf size={28} /></span>
            <CarFront className="auth-art-car" size={124} strokeWidth={1.05} />
            <span className="auth-art-ground" />
          </div>
        </div>
        <div className="auth-story-footer"><ShieldCheck size={15} /> Built for a cleaner tomorrow</div>
      </section>
      <main className="auth-main">
        <section className="auth-card">
          <div className="auth-mobile-brand"><span className="brand-mark"><Recycle size={18} strokeWidth={2.5} /></span><span>scrap<span className="brand-x">X</span></span></div>
          <div className="auth-card-kicker">{isAdmin ? "SCRAPX ADMINISTRATION" : isRegister ? "JOIN THE RECYCLING NETWORK" : "WELCOME BACK"}</div>
          <h2>{isAdminRegister ? "Create admin account" : isRegister ? "Create your account" : isAdmin ? "Admin sign in" : "Sign in to ScrapX"}</h2>
          <p className="auth-intro">{isAdminRegister ? "Enter your details and the admin invitation code to create an administrator account." : isRegister ? "Set up an account to manage your vehicle recycling workspace." : isAdmin ? "Sign in with your administrator credentials to manage ScrapX." : "Use your username and password to continue to your workspace."}</p>
          <form className="auth-form" onSubmit={submit}>
            <label className="auth-field">
              <span>{isAdmin && !isAdminRegister ? "Username or email" : "Username"}</span>
              <input
                autoComplete="username"
                autoFocus
                minLength={3}
                maxLength={isAdmin && !isAdminRegister ? 254 : 24}
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder={isRegister ? "Choose a username" : isAdmin ? "Enter admin username or email" : "Enter your username"}
              />
              {isRegister && !isAdminRegister && <small>3–24 characters: letters, numbers, dot, underscore or hyphen.</small>}
            </label>
            {isAdminRegister && <label className="auth-field">
              <span>Email</span>
              <input
                autoComplete="email"
                maxLength={254}
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Enter your email address"
              />
            </label>}
            <label className="auth-field">
              <span>Password</span>
              <PasswordInput
                autoComplete={isRegister ? "new-password" : "current-password"}
                minLength={8}
                maxLength={64}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isRegister ? "At least 8 characters" : "Enter your password"}
              />
            </label>
            {isRegister && <label className="auth-field">
              <span>Confirm password</span>
              <PasswordInput
                autoComplete="new-password"
                minLength={8}
                maxLength={64}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Enter your password again"
              />
            </label>}
            {isAdminRegister && <label className="auth-field">
              <span>Admin invitation code</span>
              <PasswordInput
                autoComplete="off"
                required
                value={invitationCode}
                onChange={(event) => setInvitationCode(event.target.value)}
                placeholder="Enter your invitation code"
              />
            </label>}
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button type="submit" className="button button-primary auth-submit" disabled={busy}>
              {busy ? "Please wait…" : isAdminRegister ? "Create admin account" : isRegister ? "Create account" : "Sign in"} <ArrowRight size={16} />
            </button>
          </form>
          <div className="auth-toggle">
            {isAdminRegister ? "Already an admin?" : isAdmin ? "Not an admin?" : isRegister ? "Already have an account?" : "New to ScrapX?"}
            <button type="button" onClick={() => switchMode(isAdminRegister ? "admin" : isAdmin || isRegister ? "login" : "register")}>
              {isAdminRegister ? "Admin sign in" : isAdmin || isRegister ? "User sign in" : "Create account"}
            </button>
          </div>
          {!isAdmin && mode === "login" && <div className="auth-toggle">
            ScrapX administrator?
            <button type="button" onClick={() => switchMode("admin")}>
              Admin sign in
            </button>
          </div>}
          {mode === "admin" && <div className="auth-toggle">
            New to ScrapX administration?
            <button type="button" onClick={() => switchMode("admin-register")}>
              Create admin account
            </button>
          </div>}
          <div className="auth-note"><ShieldCheck size={14} /> {isAdminRegister ? "Admin registration requires a private invitation code." : isAdmin ? "Admin credentials are checked securely on the server." : "Your password is hashed before it is stored."}</div>
        </section>
      </main>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function Overview({ dashboard, requests, loading, accountName, onCreate, onOpen, onNavigate, onOpenHelp }) {
  const stats = dashboard?.stats || {};
  const now = new Date();
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";
  const weekday = now.toLocaleDateString("en-IN", { weekday: "long" }).toUpperCase();
  const cards = [
    { label: "Total vehicles", value: stats.totalVehicles ?? "—", change: "Across all registered owners", icon: CarFront, color: "mint", trend: "up" },
    { label: "Active requests", value: stats.activeRequests ?? "—", change: "Currently in progress", icon: Recycle, color: "lavender", trend: "up" },
    { label: "Requests received", value: stats.totalRequests ?? "—", change: "All-time submissions", icon: FileText, color: "peach", trend: "down" },
    { label: "Settlements paid", value: currency(stats.totalSettlements), change: "Total paid to vehicle owners", icon: Wallet, color: "blue", trend: "up" }
  ];
  return <>
    <PageHeading eyebrow={`${weekday}, LET’S MAKE A DIFFERENCE`} title={`${greeting}, ${accountName}`} description="Here’s what’s happening across your recycling network today." action={<button className="button button-primary" onClick={onCreate}><Plus size={17} /> New scrap request</button>} />
    <section className="welcome-banner">
      <div className="banner-copy"><span className="banner-kicker"><span className="live-dot" /> YOUR RECYCLING NETWORK</span><h2>Give every vehicle<br />a <em>greener next life.</em></h2><p>Keep track of pickups, inspections and payouts — all in one place.</p><button className="banner-link" onClick={() => onNavigate("Scrap requests")}>View all requests <ArrowRight size={16} /></button></div>
      <div className="banner-art" aria-hidden="true"><div className="art-sun" /><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-leaf leaf-one"><Leaf size={48} /></div><div className="art-leaf leaf-two"><Leaf size={32} /></div><div className="art-car"><CarFront size={100} strokeWidth={1.1} /></div><div className="art-ground" /><div className="art-plant"><span /><span /><span /></div></div>
      <div className="banner-side-note"><span>01</span><div /><span>RECYCLE<br />REPEAT</span></div>
    </section>
    <section className="stats-grid">
      {cards.map(({ label, value, change, icon: Icon, color, trend }) => <article className="stat-card" key={label}><div className="stat-top"><span>{label}</span><div className={`stat-icon ${color}`}><Icon size={18} /></div></div><strong className="stat-value">{value}</strong><div className="stat-foot"><span className={`trend ${trend}`}><ArrowUpRight size={13} />{change}</span></div></article>)}
    </section>
    <section className="content-grid">
      <div className="panel requests-panel">
        <div className="panel-header"><div><h3>Recent requests</h3><p>Your latest vehicle submissions</p></div><button className="text-button" onClick={() => onNavigate("Scrap requests")}>See all <ArrowRight size={15} /></button></div>
        <RequestTable requests={dashboard?.recentRequests || []} loading={loading} onOpen={onOpen} compact />
      </div>
      <aside className="panel activity-panel">
        <div className="panel-header"><div><h3>At a glance</h3><p>Today in your network</p></div><span className="tiny-date">TODAY</span></div>
        <div className="activity-graphic"><div className="activity-ring"><span><Recycle size={22} /></span></div><div className="activity-graphic-copy"><b>{stats.activeRequests ?? "—"}</b><span>active journeys<br />to a second life</span></div><div className="graphic-dot dot-a" /><div className="graphic-dot dot-b" /><div className="graphic-dot dot-c" /></div>
        <div className="activity-metrics"><div><span className="metric-dot green" />Vehicles registered<span>{stats.totalVehicles ?? "—"}</span></div><div><span className="metric-dot amber" />Requests completed<span>{requests.filter((request) => request.status === "Completed").length}</span></div></div>
        <button className="help-link" onClick={onOpenHelp}><CircleHelp size={16} /> Need a hand? Visit help center <ArrowRight size={14} /></button>
      </aside>
    </section>
    <div className="footer-note"><Recycle size={15} /> Track every request from submission through settlement. <span>SCRAPX · BUILT FOR A BETTER TOMORROW</span></div>
  </>;
}

function StatusBadge({ status = "Submitted" }) {
  const cls = status.toLowerCase().replaceAll(" ", "-");
  return <span className={`status-badge status-${cls}`}><i />{status}</span>;
}

function RequestTable({ requests, loading, onOpen, compact = false }) {
  if (loading) return <div className="table-state"><div className="spinner" />Loading requests…</div>;
  if (!requests.length) return <div className="table-state"><div className="empty-icon"><Recycle size={22} /></div><strong>No requests just yet</strong><span>Your latest scrap requests will show up here.</span></div>;
  return <div className="table-scroll"><table className={compact ? "compact-table" : ""}><thead><tr><th>REQUEST</th><th>VEHICLE</th><th>OWNER</th><th>EST. VALUE</th><th>STATUS</th>{!compact && <th>DATE</th>}</tr></thead><tbody>
    {requests.map((request) => {
      const vehicle = request.vehicle || {};
      return <tr key={request._id} onClick={() => onOpen(request)} className="clickable-row"><td><span className="request-number">{request.requestNumber}</span></td><td><div className="vehicle-cell"><div className="vehicle-thumb"><CarFront size={17} /></div><span><strong>{vehicle.make} {vehicle.model}</strong><small>{vehicle.registrationNumber}</small></span></div></td><td><div className="owner-cell"><span className="mini-avatar">{initials(request.owner?.name)}</span><span>{request.owner?.name || "—"}</span></div></td><td className="value-cell">{currency(request.estimatedValue)}</td><td><StatusBadge status={request.status} /></td>{!compact && <td className="date-cell">{dateLabel(request.createdAt)}</td>}</tr>;
    })}
  </tbody></table></div>;
}

function RequestsPage({ requests, search, setSearch, filter, setFilter, onCreate, onOpen }) {
  return <>
    <PageHeading eyebrow="WORKFLOW MANAGEMENT" title="Scrap requests" description="Manage every vehicle’s journey from submission to settlement." action={<button className="button button-primary" onClick={onCreate}><Plus size={17} /> New request</button>} />
    <div className="panel full-panel"><div className="toolbar"><div className="search-box"><Search size={16} /><input placeholder="Search request, vehicle or owner…" value={search} onChange={(event) => setSearch(event.target.value)} /></div><label className="filter-select"><Filter size={15} /><select value={filter} onChange={(event) => setFilter(event.target.value)}><option>All requests</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select><ChevronDown size={14} /></label><span className="result-count">{requests.length} {requests.length === 1 ? "request" : "requests"}</span></div><RequestTable requests={requests} onOpen={onOpen} /></div>
  </>;
}

function VehiclesPage({ vehicles, onCreate }) {
  return <>
    <PageHeading eyebrow="VEHICLE DIRECTORY" title="Registered vehicles" description="Vehicles added to your end-of-life recycling network." action={<button className="button button-primary" onClick={onCreate}><Plus size={17} /> Register vehicle</button>} />
    <div className="vehicle-cards">{vehicles.length ? vehicles.map((vehicle) => <article className="vehicle-card" key={vehicle._id}><div className="vehicle-card-top"><div className="vehicle-card-icon"><CarFront size={22} /></div><span className="vehicle-type">{vehicle.vehicleType}</span></div><h3>{vehicle.make} {vehicle.model}</h3><div className="plate-number">{vehicle.registrationNumber}</div><div className="vehicle-specs"><span>{vehicle.year}</span><span>{vehicle.fuelType}</span><span>{vehicle.condition} condition</span></div><div className="vehicle-owner"><div className="mini-avatar">{initials(vehicle.owner?.name)}</div><span>{vehicle.owner?.name}</span></div></article>) : <div className="panel empty-vehicles"><div className="empty-icon"><CarFront size={23} /></div><h3>No vehicles registered</h3><p>Register a vehicle by creating your first scrap request.</p><button className="button button-primary" onClick={onCreate}><Plus size={16} /> Register vehicle</button></div>}</div>
  </>;
}

function ReportsPage({ report }) {
  const max = Math.max(1, ...(report?.byMonth || []).map((item) => item.requests));
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return <>
    <PageHeading eyebrow="NETWORK PERFORMANCE" title="Reports & insights" description="A clear picture of your vehicle recycling impact." action={<span className="report-period"><CalendarDays size={15} /> This year <ChevronDown size={14} /></span>} />
    <div className="report-stats"><div className="panel report-stat"><span>Total scrap value estimated</span><strong>{currency(report?.totals?.estimatedValue || 0)}</strong><small><ArrowUpRight size={14} /> Across all submitted requests</small></div><div className="panel report-stat"><span>Vehicles recycled</span><strong>{report?.totals?.completed || 0}</strong><small><Recycle size={14} /> Completed recycling journeys</small></div><div className="panel report-stat"><span>Total requests</span><strong>{(report?.byStatus || []).reduce((sum, item) => sum + item.count, 0)}</strong><small><FileText size={14} /> All-time submissions</small></div></div>
    <div className="report-grid"><div className="panel chart-panel"><div className="panel-header"><div><h3>Request activity</h3><p>Monthly submissions this year</p></div><span className="chart-legend"><i /> Requests</span></div><div className="bar-chart">{months.map((month, index) => { const monthData = report?.byMonth?.find((item) => item._id === index + 1); const count = monthData?.requests || 0; return <div className="bar-column" key={month}><div className="bar-track"><div className={`bar-fill ${count ? "" : "bar-zero"}`} style={{ height: `${count ? Math.max(8, count / max * 100) : 3}%` }} title={`${count} requests`} /></div><span>{month}</span></div>; })}</div></div><div className="panel status-panel"><div className="panel-header"><div><h3>Request pipeline</h3><p>Requests by current status</p></div></div>{report?.byStatus?.length ? <div className="status-list">{report.byStatus.map((item) => <div key={item._id}><StatusBadge status={item._id} /><strong>{item.count}</strong></div>)}</div> : <div className="report-empty">Your request breakdown will appear here.</div>}</div></div>
  </>;
}

function NotificationsPage({ notifications, unreadCount, onMarkAllRead, onOpen }) {
  return <>
    <PageHeading
      eyebrow="STAY IN THE LOOP"
      title="Notifications"
      description="Updates and activity from your recycling network."
      action={unreadCount > 0 && <button className="button button-quiet" onClick={onMarkAllRead}><Check size={15} /> Mark all as read</button>}
    />
    <div className="panel notifications-list">{notifications.length ? notifications.map((item) => <button className={`notification-item ${item.read ? "" : "unread"}`} key={item.id} onClick={() => onOpen(item)}><span className="notification-icon"><Bell size={17} /></span><span className="notification-copy"><strong>{item.message}</strong><small>{item.vehicle} · {item.requestNumber}</small></span>{!item.read && <span className="notification-unread-dot" aria-label="Unread" />}<span className="notification-time">{dateLabel(item.createdAt)}</span></button>) : <div className="table-state"><div className="empty-icon"><Bell size={21} /></div><strong>All caught up</strong><span>New request activity will appear here.</span></div>}</div>
  </>;
}

function SettingsPage({ user, onNotify }) {
  const [health, setHealth] = useState(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/health").then(setHealth).catch(() => setHealth({ status: "error", database: "disconnected" }));
  }, []);

  const changePassword = async (event) => {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("Your new passwords don’t match.");
      return;
    }
    setBusy(true);
    try {
      const result = await api("/auth/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      onNotify(result.message || "Password updated.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return <>
    <PageHeading eyebrow="ACCOUNT & WORKSPACE" title="Settings" description="Manage your profile details, password, and system status." />
    <div className="settings-grid">
      <section className="panel settings-card">
        <h3><ShieldCheck size={17} /> Account profile</h3>
        <p>Your active session details and workspace permissions.</p>
        <div className="detail-list">
          <div><span>Username</span><strong>{user.username}</strong></div>
          {user.email && <div><span>Email</span><strong>{user.email}</strong></div>}
          <div><span>Role</span><strong>{user.role === "admin" ? "Administrator" : "ScrapX member"}</strong></div>
          <div><span>API status</span><strong>{health?.status === "ok" ? "Online" : "Checking…"}</strong></div>
          <div><span>Database</span><strong>{health?.database === "connected" ? "Connected (MongoDB)" : health?.database || "Checking…"}</strong></div>
        </div>
      </section>
      <section className="panel settings-card">
        <h3><KeyRound size={17} /> Password & security</h3>
        {user.id === "admin" ? (
          <div className="settings-note">
            You are signed in with the environment administrator account configured in <code>backend/.env</code> (<code>ADMIN_USERNAME</code> / <code>ADMIN_PASSWORD</code>). Update your password in that file and restart the backend to change it.
          </div>
        ) : (
          <form className="settings-form" onSubmit={changePassword}>
            <label className="field">
              <span>Current password</span>
              <PasswordInput required minLength={8} maxLength={64} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Enter current password" />
            </label>
            <label className="field">
              <span>New password</span>
              <PasswordInput required minLength={8} maxLength={64} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 8 characters" />
            </label>
            <label className="field">
              <span>Confirm new password</span>
              <PasswordInput required minLength={8} maxLength={64} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter new password" />
            </label>
            {error && <div className="form-error">{error}</div>}
            <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
          </form>
        )}
      </section>
    </div>
  </>;
}

function HelpModal({ onClose, isAdminUser }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal">
      <div className="modal-header">
        <div><div className="eyebrow">HELP CENTER</div><h2>How ScrapX works</h2><p>Quick guide to submissions, documents, and settlements.</p></div>
        <button className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button>
      </div>
      <div className="help-body">
        <div className="help-item"><strong>1. Submit a scrap request</strong><span>Click “New scrap request”, enter owner contact details and vehicle specifications, and review your indicative INR scrap estimate.</span></div>
        <div className="help-item"><strong>2. Upload supporting documents</strong><span>Open any request and upload RC, ID, or ownership proofs in PDF, JPG, or PNG format (up to 10 MB per file).</span></div>
        <div className="help-item"><strong>3. Track pickup, inspection & payout</strong><span>{isAdminUser ? "As an administrator, open any request to schedule pickup, record inspection notes, update status, and mark settlement as paid." : "Administrators review your submission, schedule pickup, record inspection results, and finalize payout settlement."}</span></div>
      </div>
      <div className="modal-footer" style={{ padding: "14px 24px 20px", marginTop: 0 }}><span className="required-note">Need account changes? Check Settings.</span><button className="button button-primary" onClick={onClose}>Got it</button></div>
    </section>
  </div>;
}

function RequestModal({ onClose, onSuccess }) {
  const [form, setForm] = useState({
    ownerName: "", email: "", phone: "", address: "", registrationNumber: "", make: "", model: "",
    year: String(new Date().getFullYear() - 10), vehicleType: "Car", fuelType: "Petrol", condition: "Fair"
  });
  const [estimate, setEstimate] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(1);
  const [busyEstimate, setBusyEstimate] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      if (!form.year || Number(form.year) < 1900) return;
      setBusyEstimate(true);
      try {
        const result = await api("/estimates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
        setEstimate(result.estimatedValue);
      } catch (err) { setError(err.message); }
      finally { setBusyEstimate(false); }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [form.year, form.vehicleType, form.fuelType, form.condition]);

  const setField = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await api("/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: { name: form.ownerName, email: form.email, phone: form.phone, address: form.address },
          vehicle: {
            registrationNumber: form.registrationNumber, make: form.make, model: form.model,
            year: Number(form.year), vehicleType: form.vehicleType, fuelType: form.fuelType, condition: form.condition
          },
          pickupAddress: form.address
        })
      });
      await onSuccess();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };
  const next = (event) => {
    event.preventDefault();
    setError("");
    if (step === 1 && (!form.ownerName || !form.email || !form.phone)) { setError("Please complete the owner’s name, email and phone."); return; }
    if (step === 2 && (!form.registrationNumber || !form.make || !form.model || !form.year)) { setError("Please complete the vehicle registration, make, model and year."); return; }
    setStep(2);
  };

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal request-modal"><div className="modal-header"><div><div className="eyebrow">NEW SUBMISSION</div><h2>Create scrap request</h2><p>Register the owner and vehicle to get started.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button></div>
    <div className="step-indicator"><span className={step >= 1 ? "current" : ""}><i>1</i>Owner details</span><div /><span className={step >= 2 ? "current" : ""}><i>2</i>Vehicle details</span></div>
    <form onSubmit={step === 1 ? next : submit}>
      {step === 1 ? <div className="form-grid"><label className="field full"><span>Owner’s full name *</span><input autoFocus value={form.ownerName} onChange={setField("ownerName")} placeholder="e.g. Arjun Kumar" required /></label><label className="field"><span>Email address *</span><input type="email" value={form.email} onChange={setField("email")} placeholder="arjun@email.com" required /></label><label className="field"><span>Phone number *</span><input type="tel" value={form.phone} onChange={setField("phone")} placeholder="+91 98765 43210" required /></label><label className="field full"><span>Pickup address</span><textarea rows="2" value={form.address} onChange={setField("address")} placeholder="Street address, city, PIN code" /></label></div> : <div className="form-grid"><label className="field"><span>Registration number *</span><input value={form.registrationNumber} onChange={setField("registrationNumber")} placeholder="e.g. MH 02 AB 1234" required /></label><label className="field"><span>Vehicle type</span><select value={form.vehicleType} onChange={setField("vehicleType")}>{["Car", "SUV", "Van", "Truck", "Motorcycle", "Other"].map((item) => <option key={item}>{item}</option>)}</select></label><label className="field"><span>Make *</span><input value={form.make} onChange={setField("make")} placeholder="e.g. Maruti Suzuki" required /></label><label className="field"><span>Model *</span><input value={form.model} onChange={setField("model")} placeholder="e.g. Swift" required /></label><label className="field"><span>Year *</span><input type="number" min="1900" max={new Date().getFullYear() + 1} value={form.year} onChange={setField("year")} required /></label><label className="field"><span>Fuel type</span><select value={form.fuelType} onChange={setField("fuelType")}>{["Petrol", "Diesel", "Electric", "Hybrid", "Other"].map((item) => <option key={item}>{item}</option>)}</select></label><label className="field"><span>Vehicle condition</span><select value={form.condition} onChange={setField("condition")}>{["Excellent", "Good", "Fair", "Poor"].map((item) => <option key={item}>{item}</option>)}</select></label><div className="estimate-preview"><div><span>INDICATIVE SCRAP VALUE</span><small>{busyEstimate ? "Updating estimate…" : "Final amount confirmed after inspection"}</small></div><strong>{estimate == null ? "—" : currency(estimate)}</strong></div></div>}
      {error && <div className="form-error">{error}</div>}
      <div className="modal-footer">{step === 2 ? <button type="button" className="button button-quiet" onClick={() => setStep(1)}><ChevronLeft size={16} /> Back</button> : <span className="required-note">* Required fields</span>}<button type="submit" className="button button-primary" disabled={saving}>{saving ? "Submitting…" : step === 1 ? <>Continue <ArrowRight size={16} /></> : <>Submit request <ArrowRight size={16} /></>}</button></div>
    </form>
  </section></div>;
}

function RequestDetail({ request, isAdminUser, onClose, onUpdate }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pickupDate, setPickupDate] = useState(request.pickupDate ? new Date(request.pickupDate).toISOString().slice(0, 10) : "");
  const [inspectionCondition, setInspectionCondition] = useState(request.vehicle?.condition || "Fair");
  const [inspectionNotes, setInspectionNotes] = useState("");
  const [settlementAmount, setSettlementAmount] = useState(request.settlement?.amount || request.estimatedValue);
  const [paymentMethod, setPaymentMethod] = useState("Bank transfer");
  const [document, setDocument] = useState(null);
  const vehicle = request.vehicle || {};
  const action = async (path, body, method = "POST") => {
    setError("");
    setBusy(true);
    try {
      const result = await api(path, { method, headers: body instanceof FormData ? undefined : { "Content-Type": "application/json" }, body: body instanceof FormData ? body : JSON.stringify(body) });
      await onUpdate(result.message || "Request updated.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const uploadDocument = async () => {
    if (!document) { setError("Choose a PDF, JPG or PNG first."); return; }
    const data = new FormData();
    data.append("document", document);
    await action(`/requests/${request._id}/documents`, data);
    setDocument(null);
  };

  return <div className="modal-backdrop detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal detail-modal"><div className="modal-header"><div><div className="eyebrow">REQUEST DETAILS</div><h2>{request.requestNumber}</h2><p>Submitted {dateLabel(request.createdAt)}</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button></div>
    <div className="detail-status"><StatusBadge status={request.status} /><strong>{currency(request.estimatedValue)}</strong><span>indicative value</span></div>
    <div className="journey"><div className="journey-label">RECYCLING JOURNEY</div><div className="journey-steps">{["Submitted", "Under review", "Pickup scheduled", "Recycling", "Completed"].map((stage, index) => { const current = ["Submitted", "Under review", "Inspection scheduled", "Pickup scheduled", "Picked up", "Recycling", "Completed"].indexOf(request.status); const done = index < current; const active = index === current || (stage === "Pickup scheduled" && request.status === "Inspection scheduled"); return <div className={`journey-step ${done ? "done" : ""} ${active ? "step-active" : ""}`} key={stage}><span>{done ? <Check size={12} /> : index + 1}</span><small>{stage}</small></div>; })}</div></div>
    <div className="detail-columns"><div className="detail-section"><h3><CarFront size={17} /> Vehicle details</h3><div className="detail-list"><div><span>Vehicle</span><strong>{vehicle.make} {vehicle.model}</strong></div><div><span>Registration</span><strong>{vehicle.registrationNumber}</strong></div><div><span>Year / fuel</span><strong>{vehicle.year} · {vehicle.fuelType}</strong></div><div><span>Condition</span><strong>{vehicle.condition}</strong></div></div></div><div className="detail-section"><h3><ShieldCheck size={17} /> Owner profile</h3><div className="detail-list"><div><span>Full name</span><strong>{request.owner?.name}</strong></div><div><span>Email</span><strong>{request.owner?.email}</strong></div><div><span>Phone</span><strong>{request.owner?.phone}</strong></div><div><span>Pickup address</span><strong>{request.pickupAddress || request.owner?.address || "Not provided"}</strong></div></div></div></div>
    <div className="detail-section detail-actions">
      <h3><FileText size={17} /> Documents</h3>
      <div className="action-grid" style={{ gridTemplateColumns: "1fr 1.4fr" }}>
        <div className="action-card">
          <strong><Upload size={15} /> Upload document</strong>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setDocument(event.target.files?.[0] || null)} />
          <button className="button button-small" disabled={busy} onClick={uploadDocument}>Upload file</button>
          <small>PDF, JPG, or PNG up to 10 MB.</small>
        </div>
        <div className="action-card">
          <strong><FileText size={15} /> Files on record ({request.documents?.length || 0})</strong>
          {request.documents?.length ? (
            <div className="doc-list">
              {request.documents.map((doc) => (
                <a className="doc-link" key={doc._id || doc.path} href={doc.path} target="_blank" rel="noreferrer">
                  <ExternalLink size={12} />
                  <span>{doc.name}</span>
                  <small>{dateLabel(doc.uploadedAt)}</small>
                </a>
              ))}
            </div>
          ) : (
            <small>No documents uploaded yet.</small>
          )}
        </div>
      </div>
    </div>
    {isAdminUser && <div className="detail-section detail-actions"><h3><Settings size={17} /> Admin actions</h3><div className="action-grid"><div className="action-card"><strong><CalendarDays size={15} /> Schedule pickup</strong><input type="date" min={new Date().toISOString().slice(0, 10)} value={pickupDate} onChange={(event) => setPickupDate(event.target.value)} /><button className="button button-small" disabled={busy || !pickupDate} onClick={() => action(`/requests/${request._id}/schedule`, { pickupDate, pickupAddress: request.pickupAddress })}>Save pickup date</button></div><div className="action-card"><strong><ShieldCheck size={15} /> Record inspection</strong><select value={inspectionCondition} onChange={(event) => setInspectionCondition(event.target.value)}>{["Excellent", "Good", "Fair", "Poor"].map((item) => <option key={item}>{item}</option>)}</select><input placeholder="Inspection notes (optional)" value={inspectionNotes} onChange={(event) => setInspectionNotes(event.target.value)} /><button className="button button-small" disabled={busy} onClick={() => action(`/requests/${request._id}/inspection`, { condition: inspectionCondition, notes: inspectionNotes })}>Save inspection</button></div><div className="action-card"><strong><Wallet size={15} /> Record settlement</strong><input type="number" min="0" value={settlementAmount} onChange={(event) => setSettlementAmount(event.target.value)} placeholder="Settlement amount" /><select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>{["Bank transfer", "Cash", "UPI"].map((item) => <option key={item}>{item}</option>)}</select><button className="button button-small" disabled={busy} onClick={() => action(`/requests/${request._id}/settlement`, { amount: Number(settlementAmount), method: paymentMethod })}>Mark as paid</button></div><div className="action-card"><strong><MoreHorizontal size={15} /> Update status</strong><select value={request.status} onChange={(event) => action(`/requests/${request._id}/status`, { status: event.target.value }, "PATCH")}>{statuses.map((item) => <option key={item}>{item}</option>)}</select><small>Status updates notify the owner.</small></div></div></div>}
    {error && <div className="form-error detail-error">{error}</div>}
    <div className="modal-footer detail-footer">{request.settlement?.settledAt && <span className="settled-note"><Check size={15} /> Paid {currency(request.settlement.amount)} via {request.settlement.method}</span>}<button className="button button-quiet" onClick={onClose}>Close</button></div>
  </section></div>;
}

export default App;
