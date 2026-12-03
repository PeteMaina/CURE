import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AddOutlined,
  AssignmentOutlined,
  BusinessOutlined,
  ChevronLeftOutlined,
  ChevronRightOutlined,
  CircleOutlined,
  DashboardOutlined,
  GroupsOutlined,
  InboxOutlined,
  InsightsOutlined,
  MenuOutlined,
  NotificationsNoneOutlined,
  SearchOutlined,
  SettingsOutlined,
  SupportAgentOutlined,
  ViewListOutlined,
} from "@mui/icons-material";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { notificationApi, workspaceApi } from "../services/api";
import { getSessionProfile } from "../services/oidc";
import { createSessionValue, SessionContext } from "../app/SessionContext";
import useDialogFocus from "../hooks/useDialogFocus";

const navigationGroups = [
  {
    label: "Workspace",
    items: [
      { label: "Home", to: "/", icon: DashboardOutlined, exact: true },
      { label: "Inbox", to: "/inbox", icon: InboxOutlined },
      { label: "Customers", to: "/customers", icon: BusinessOutlined },
    ],
  },
  {
    label: "Relationships",
    items: [
      { label: "Organizations", to: "/organizations", icon: BusinessOutlined },
      { label: "Contacts", to: "/contacts", icon: GroupsOutlined },
      { label: "Activities", to: "/activities", icon: AssignmentOutlined },
      { label: "Cases", to: "/cases", icon: SupportAgentOutlined },
    ],
  },
  {
    label: "Revenue",
    items: [
      { label: "Leads", to: "/leads", icon: GroupsOutlined },
      { label: "Opportunities", to: "/opportunities", icon: InsightsOutlined },
      { label: "Pipeline", to: "/pipeline", icon: InsightsOutlined },
    ],
  },
  {
    label: "Manage",
    items: [
      { label: "Saved views", to: "/saved-views", icon: ViewListOutlined },
      { label: "Intelligence", icon: InsightsOutlined, unavailable: true },
      { label: "Administration", icon: SettingsOutlined, unavailable: true },
    ],
  },
];

const allNavigation = navigationGroups.flatMap((group) => group.items);

const createOptions = [
  { label: "Customer", path: "/customers", policy: "CustomerWrite" },
  { label: "Contact", path: "/contacts", policy: "ContactWrite" },
  { label: "Lead", path: "/leads", policy: "SalesWrite" },
  { label: "Opportunity", path: "/opportunities", policy: "SalesWrite" },
  { label: "Activity", path: "/activities", policy: "ActivityWrite" },
  { label: "Case", path: "/cases", policy: "CaseWrite" },
];

export default function AppShell({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [session, setSession] = useState(() => createSessionValue(null));
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const currentLabel = allNavigation.find((item) =>
    item.exact ? location.pathname === item.to : item.to && location.pathname.startsWith(item.to),
  )?.label || "Workspace";
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const searchDialogRef = useDialogFocus(searchOpen, closeSearch);

  const notificationQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: notificationApi.list,
    enabled: location.pathname !== "/login",
    staleTime: 30_000,
  });
  const searchQuery = useQuery({
    queryKey: ["global-search", searchTerm],
    queryFn: () => workspaceApi.search(searchTerm),
    enabled:
      location.pathname !== "/login" &&
      searchOpen &&
      searchTerm.length >= 2,
  });
  const markReadMutation = useMutation({
    mutationFn: ({ item, isRead }) =>
      isRead
        ? notificationApi.markRead(item.entityType, item.entityId)
        : notificationApi.markUnread(item.entityType, item.entityId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["inbox"] });
    },
  });
  const notificationFeed = notificationQuery.data?.data;
  const unreadCount = notificationFeed?.unreadCount || 0;
  const searchResults = searchQuery.data?.data || [];
  const notifications = notificationFeed?.data || [];

  useEffect(() => {
    let active = true;
    getSessionProfile()
      .then((profile) => {
        if (active && profile) setSession(createSessionValue(profile));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    document.title = `${currentLabel} | CURE`;
  }, [currentLabel]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setSearchTerm(searchText.trim()),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    function handleKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        setCreateOpen(false);
        setNotificationsOpen(false);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setCreateOpen(false);
        setNotificationsOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setCreateOpen(false);
    setNotificationsOpen(false);
  }, [location.pathname]);

  function openSearch() {
    setSearchText("");
    setSearchTerm("");
    setSearchOpen(true);
    setCreateOpen(false);
    setNotificationsOpen(false);
  }

  function openResult(hit) {
    setSearchOpen(false);
    if (hit.entityType.toLowerCase() === "customer") {
      navigate(`/customers/${hit.id}`);
      return;
    }
    navigate(`${resourcePath(hit.entityType)}?search=${encodeURIComponent(hit.title)}`);
  }

  function openNotification(item) {
    if (!item.isRead) markReadMutation.mutate({ item, isRead: true });
    setNotificationsOpen(false);
    navigate(
      `${resourcePath(item.entityType)}?search=${encodeURIComponent(item.title)}`,
    );
  }

  return (
    <SessionContext.Provider value={session}>
    <div className={`app-shell ${collapsed ? "is-collapsed" : ""}`}>
      <a className="skip-link" href="#main-content">Skip to workspace content</a>
      <aside className={`sidebar ${mobileOpen ? "is-mobile-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">
            <CircleOutlined />
          </div>
          <div className="brand-copy">
            <strong>CURE</strong>
            <span>Relationship operations</span>
          </div>
          <button
            className="icon-button sidebar-close"
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <ChevronLeftOutlined />
          </button>
        </div>
        <div className="create-menu-wrap">
          <button
            className="create-button"
            type="button"
            title="Create a record"
            aria-expanded={createOpen}
            aria-haspopup="menu"
            onClick={() => {
              setCreateOpen((open) => !open);
              setNotificationsOpen(false);
            }}
          >
            <AddOutlined />
            <span>Create record</span>
          </button>
          {createOpen && (
            <div className="create-menu" role="menu" aria-label="Create a record">
              <p className="eyebrow">Create new</p>
              {createOptions.filter((option) => session.can(option.policy)).map((option) => (
                <button
                  key={option.path}
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    navigate(`${option.path}?create=1`);
                  }}
                >
                  <AddOutlined /> {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <nav className="primary-nav" aria-label="Primary navigation">
          {navigationGroups.map((group) => (
            <div className="nav-group" key={group.label}>
              <p className="nav-label">{group.label}</p>
              {group.items.map((item) => (
                <NavigationItem
                  key={item.label}
                  item={item}
                  collapsed={collapsed}
                  badge={item.to === "/inbox" ? unreadCount : undefined}
                />
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="workspace-switcher">
            <span className="workspace-avatar">CW</span>
            <span className="workspace-name">
              <strong>CURE workspace</strong>
              <small>current tenant</small>
            </span>
            <ChevronRightOutlined />
          </div>
          <button
            className="collapse-button"
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRightOutlined /> : <ChevronLeftOutlined />}
            <span>{collapsed ? "Expand" : "Collapse"} sidebar</span>
          </button>
        </div>
      </aside>

      <div className="shell-content">
        <header className="topbar">
          <div className="topbar-context">
            <button
              className="icon-button mobile-menu"
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <MenuOutlined />
            </button>
            <span>{currentLabel}</span>
          </div>
          <div className="topbar-actions">
            <button
              className="global-search"
              type="button"
              onClick={openSearch}
              aria-label="Search anything"
            >
              <SearchOutlined />
              <span>Search anything</span>
              <kbd>Ctrl K</kbd>
            </button>
            <div className="notification-menu-wrap">
              <button
                className="icon-button"
                type="button"
                aria-label={`View notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
                aria-expanded={notificationsOpen}
                onClick={() => {
                  setNotificationsOpen((open) => !open);
                  setCreateOpen(false);
                }}
              >
                <NotificationsNoneOutlined />
                {unreadCount > 0 && <i className="notification-dot" />}
              </button>
              {notificationsOpen && (
                <section
                  className="notification-popover"
                  aria-label="Notifications"
                >
                  <div className="popover-heading">
                    <div>
                      <h2>Notifications</h2>
                    </div>
                    <span>{unreadCount} unread</span>
                  </div>
                  {notificationQuery.isLoading ? (
                    <p className="popover-state">Loading notifications…</p>
                  ) : notificationQuery.isError ? (
                    <div className="popover-state error-state" role="alert">
                      <p>{notificationQuery.error.message}</p>
                      <button
                        className="inline-link"
                        onClick={() => notificationQuery.refetch()}
                      >
                        Try again
                      </button>
                    </div>
                  ) : notifications.length ? (
                    <div className="notification-list">
                      {notifications.map((item) => (
                        <article
                          className={`notification-item ${item.isRead ? "is-read" : ""}`}
                          key={`${item.entityType}:${item.entityId}`}
                        >
                          <button
                            className="notification-copy"
                            type="button"
                            onClick={() => openNotification(item)}
                          >
                            <strong>{item.title}</strong>
                            <span>
                              {item.category}
                              {item.customerName ? ` · ${item.customerName}` : ""}
                            </span>
                          </button>
                          <button
                            className="notification-read-toggle"
                            type="button"
                            disabled={markReadMutation.isPending}
                            onClick={() =>
                              markReadMutation.mutate({
                                item,
                                isRead: !item.isRead,
                              })
                            }
                          >
                            {item.isRead ? "Unread" : "Read"}
                          </button>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="popover-state">
                      No due activities or open cases are currently recorded.
                    </p>
                  )}
                  {markReadMutation.isError && (
                    <p className="popover-error" role="alert">
                      {markReadMutation.error.message}
                    </p>
                  )}
                  <Link
                    className="popover-footer"
                    to="/inbox"
                    onClick={() => setNotificationsOpen(false)}
                  >
                    Open attention inbox <ChevronRightOutlined />
                  </Link>
                </section>
              )}
            </div>
            <div className="user-menu" aria-label={`Signed in as ${session.name}, ${session.role || 'role not supplied'}`}>
              <span className="user-avatar">{session.initials}</span>
              <span className="user-details">
                <strong>{session.name}</strong>
                <small>{session.role || "Authenticated user"}</small>
              </span>
            </div>
          </div>
        </header>
        <main className="main-content" id="main-content" tabIndex="-1">{children}</main>
      </div>
      {mobileOpen && (
        <button
          className="mobile-scrim"
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        />
      )}
      {searchOpen && (
        <div
          className="search-layer"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSearchOpen(false);
          }}
        >
          <section
            className="search-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="global-search-title"
            ref={searchDialogRef}
          >
            <div className="search-dialog-input">
              <SearchOutlined />
              <input
                autoFocus
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Search customers, contacts, activities…"
                aria-label="Search workspace"
              />
              <kbd>ESC</kbd>
            </div>
            <div className="search-dialog-results">
              <p className="eyebrow" id="global-search-title">
                {searchText.trim().length < 2
                  ? "Search by name, email, or record"
                  : "Workspace results"}
              </p>
              {searchText.trim().length < 2 ? (
                <p className="popover-state">
                  Enter at least 2 characters to search your workspace.
                </p>
              ) : searchQuery.isLoading ? (
                <p className="popover-state">Searching workspace records…</p>
              ) : searchQuery.isError ? (
                <div className="popover-state error-state" role="alert">
                  {searchQuery.error.message}
                </div>
              ) : searchResults.length ? (
                <div className="global-search-results">
                  {searchResults.map((hit) => (
                    <button
                      className="global-search-result"
                      type="button"
                      key={`${hit.entityType}:${hit.id}`}
                      onClick={() => openResult(hit)}
                    >
                      <span>
                        <strong>{hit.title}</strong>
                        <small>
                          {hit.entityType}
                          {hit.detail ? ` · ${hit.detail}` : ""}
                        </small>
                      </span>
                      <ChevronRightOutlined />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="popover-state">
                  No matching records found. Check the spelling or try another
                  identifier.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
    </SessionContext.Provider>
  );
}

function NavigationItem({ item, badge, collapsed }) {
  const Icon = item.icon;
  if (item.unavailable) {
    return (
      <span
        className="nav-item is-unavailable"
        aria-disabled="true"
        title={`${item.label} is not available yet`}
      >
        <Icon />
        <span>{item.label}</span>
        {!collapsed && <small>Not available</small>}
      </span>
    );
  }
  return (
    <NavLink
      className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
      to={item.to}
      end={item.exact}
      title={collapsed ? item.label : undefined}
    >
      <Icon />
      <span>{item.label}</span>
      {badge > 0 && <b>{badge > 99 ? "99+" : badge}</b>}
    </NavLink>
  );
}

function resourcePath(entityType) {
  const value = entityType.toLowerCase();
  if (value === "customer") return "/customers";
  if (value === "organization") return "/organizations";
  if (value === "contact") return "/contacts";
  if (value === "lead") return "/leads";
  if (value === "opportunity") return "/opportunities";
  if (value === "case") return "/cases";
  return "/activities";
}
