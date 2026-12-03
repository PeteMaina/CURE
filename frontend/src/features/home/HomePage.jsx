import { useQuery } from "@tanstack/react-query";
import {
  AddOutlined,
  ArrowForwardOutlined,
  AssignmentOutlined,
  BusinessOutlined,
  ErrorOutline,
  InsightsOutlined,
  RefreshOutlined,
  ScheduleOutlined,
  SupportAgentOutlined,
} from "@mui/icons-material";
import { Link, useNavigate } from "react-router-dom";
import { workspaceApi } from "../../services/api";
import { isValidDashboardModel } from "./dashboardModel.mjs";

export default function HomePage() {
  const navigate = useNavigate();
  const dashboard = useQuery({
    queryKey: ["home-dashboard"],
    queryFn: workspaceApi.dashboard,
  });
  const model = dashboard.data?.data;

  if (dashboard.isLoading) {
    return (
      <div className="page">
        <div className="table-skeleton">
          {[1, 2, 3].map((row) => (
            <div className="skeleton-row" key={row}>
              <span />
              <span />
              <span />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (dashboard.isError || !isValidDashboardModel(model)) {
    return (
      <div className="page">
        <div className="state-panel error-state" role="alert">
          <ErrorOutline />
          <h1>We couldn't load the overview</h1>
          <p>Check your connection, then try again.</p>
          <button
            className="button button-secondary"
            onClick={() => dashboard.refetch()}
            disabled={dashboard.isFetching}
          >
            <RefreshOutlined /> {dashboard.isFetching ? "Trying again..." : "Try again"}
          </button>
        </div>
      </div>
    );
  }

  const counts = model.counts;
  const greeting = getGreeting();
  const userName = typeof model.userName === "string" ? model.userName.trim() : "";

  return (
    <div className="page page-home">
      <div className="page-heading home-heading">
        <div>
          <h1>
            {greeting}{userName ? `, ${userName}` : ""}.
          </h1>
          <p className="page-subtitle">
            Your customers, deals, and work due soon.
          </p>
        </div>
        <button
          className="button button-primary"
          onClick={() => navigate("/activities?create=1")}
        >
          <AddOutlined /> Add activity
        </button>
      </div>

      <section className="workspace-metrics" aria-label="Workspace records">
        <MetricCard label="Customers" value={counts.customers} to="/customers" icon={BusinessOutlined} />
        <MetricCard label="Leads" value={counts.leads} to="/leads" icon={BusinessOutlined} />
        <MetricCard label="Opportunities" value={counts.opportunities} to="/opportunities" icon={InsightsOutlined} />
        <MetricCard label="Open cases" value={counts.openCases} to="/cases" icon={SupportAgentOutlined} />
        <MetricCard label="Activities due" value={counts.dueActivities} to="/inbox?category=activity" icon={ScheduleOutlined} />
      </section>

      <div className="section-heading">
        <div>
          <h2>Needs your attention</h2>
        </div>
        <Link className="text-link" to="/inbox">
          Open inbox <ArrowForwardOutlined />
        </Link>
      </div>
      {model.attentionItems.length ? (
        <section className="attention-list" aria-label="Attention items">
          {model.attentionItems.map((item) => (
            <AttentionItem key={`${item.entityType}:${item.entityId}`} item={item} />
          ))}
        </section>
      ) : (
        <section className="panel empty-panel">
          <ScheduleOutlined />
          <h3>Nothing needs your attention right now</h3>
          <p>
            This list shows only tasks and cases saved in CURE.
          </p>
        </section>
      )}

      <div className="home-columns">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Customers</h2>
            </div>
            <BusinessOutlined className="panel-heading-icon" />
          </div>
          {model.recentCustomers.length ? (
            <div className="workspace-record-list">
              {model.recentCustomers.map((customer) => (
                <Link
                  className="workspace-record"
                  key={customer.id}
                  to={`/customers/${customer.id}`}
                >
                  <span className="workspace-record-icon">
                    <BusinessOutlined />
                  </span>
                  <span>
                    <strong>{customer.name}</strong>
                    <small>
                      {customer.industry || customer.type} · Updated{" "}
                      {formatDate(customer.updatedAt)}
                    </small>
                  </span>
                  <ArrowForwardOutlined />
                </Link>
              ))}
            </div>
          ) : (
            <p className="panel-intro">
              No customer records yet.{" "}
              <Link to="/customers?create=1">Create the first customer.</Link>
            </p>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Recent activity</h2>
            </div>
            <AssignmentOutlined className="panel-heading-icon" />
          </div>
          {model.recentActivities.length ? (
            <div className="workspace-record-list">
              {model.recentActivities.map((activity) => (
                <Link
                  className="workspace-record"
                  key={activity.id}
                  to={`/activities?search=${encodeURIComponent(activity.subject)}`}
                >
                  <span className="workspace-record-icon">
                    <AssignmentOutlined />
                  </span>
                  <span>
                    <strong>{activity.subject}</strong>
                    <small>
                      {activity.customerName || "No customer linked"} ·{" "}
                      {activity.status} · {formatDate(activity.scheduledAt)}
                    </small>
                  </span>
                  <ArrowForwardOutlined />
                </Link>
              ))}
            </div>
          ) : (
            <p className="panel-intro">
              No activity records yet.{" "}
              <button
                className="inline-link"
                onClick={() => navigate("/activities?create=1")}
              >
                Add an activity.
              </button>
            </p>
          )}
        </section>
      </div>

      <section className="panel intelligence-note">
        <ErrorOutline />
        <div>
          <h2>More insights aren't ready yet</h2>
          <p>
            Health scores and forecasts will appear when CURE has enough data
            to calculate them. It won't guess.
          </p>
        </div>
      </section>
    </div>
  );
}

function MetricCard({ label, value, to, icon: Icon }) {
  return (
    <Link className="workspace-metric" to={to}>
      <span className="workspace-metric-icon">
        <Icon />
      </span>
      <span className="workspace-metric-value">{value.toLocaleString()}</span>
      <span className="workspace-metric-label">{label}</span>
    </Link>
  );
}

function AttentionItem({ item }) {
  const resource = item.entityType === "case" ? "cases" : "activities";
  const label = item.entityType === "case" ? "Case" : "Activity";
  const customerLink = item.customerId
    ? `/customers/${item.customerId}`
    : null;

  return (
    <article className={`attention-item ${item.entityType}`}>
      <span className={`attention-item-icon ${item.entityType}`}>
        {item.entityType === "case" ? (
          <SupportAgentOutlined />
        ) : (
          <ScheduleOutlined />
        )}
      </span>
      <div className="attention-item-copy">
        <h3>{item.title}</h3>
        <p className="record-meta">
          {item.category}
          {item.priority ? ` · ${item.priority}` : ""}
          {item.dueAt && new Date(item.dueAt) < new Date() ? " · Overdue" : ""}
        </p>
        <p>
          {item.description || `${label} status: ${item.status}`}
          {item.customerName && customerLink ? (
            <>
              {" · "}
              <Link to={customerLink}>{item.customerName}</Link>
            </>
          ) : null}
        </p>
      </div>
      <Link
        className="button button-secondary"
        to={`/${resource}?search=${encodeURIComponent(item.title)}`}
      >
        Review
      </Link>
    </article>
  );
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function formatDate(value) {
  if (!value) return "date not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "date not recorded";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}
