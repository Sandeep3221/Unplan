"use client";

import { useEffect, useState } from "react";
import { AdminShell, useAdminContext } from "@/components/admin/admin-shell";
import { Button } from "@/components/ui/button";
import {
  createAdminCategory,
  createAdminLocation,
  listAdminAuditLogs,
  listAdminCategories,
  listAdminLocations,
  updateAdminCategory,
  updateAdminLocation,
} from "@/services/admin";
import type {
  AdminAuditLogItem,
  AdminCategoryItem,
  AdminLocationItem,
  PaginationMeta,
} from "@/types/admin";

export function AdminCategoriesPage() {
  const [items, setItems] = useState<AdminCategoryItem[]>([]);
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [displayOrder, setDisplayOrder] = useState("10");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    listAdminCategories()
      .then((res) => {
        if (!active) return;
        setItems(res);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load categories.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [tick]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await createAdminCategory({
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        description: description.trim() || null,
        displayOrder: Number(displayOrder) || 0,
        isActive: true,
      });
      setName("");
      setSlug("");
      setDescription("");
      setTick((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create category.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(cat: AdminCategoryItem) {
    setError("");
    try {
      await updateAdminCategory(cat.id, { isActive: !cat.isActive });
      setTick((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update category.");
    }
  }

  return (
    <AdminShell title="Category Management">
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="grid gap-3">
          {error && (
            <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {error}
            </p>
          )}
          {state === "loading" ? (
            <div className="h-48 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
          ) : (
            <div role="region" aria-label="Categories table" tabIndex={0}
            className="max-w-full overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--canvas)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Usage</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {items.map((cat) => (
                    <tr key={cat.id}>
                      <td className="px-4 py-3 font-mono text-[var(--ink-muted)]">{cat.displayOrder}</td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-[var(--ink)]">{cat.name}</p>
                        <p className="font-mono text-[11px] text-[var(--ink-muted)]">{cat.slug}</p>
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-secondary)]">
                        {cat._count.experiences} exp · {cat._count.communities} clubs
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] font-bold">
                        {cat.isActive ? "ACTIVE" : "INACTIVE"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button type="button" variant="secondary" size="sm" onClick={() => void handleToggle(cat)}>
                          {cat.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <form
          onSubmit={handleCreate}
          className="grid gap-3 self-start rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs"
        >
          <h2 className="font-bold uppercase tracking-wider text-[var(--ink-muted)]">Add category</h2>
          <input
            required
            placeholder="Display name (e.g. Trail Running)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)]"
          />
          <input
            required
            placeholder="Slug (e.g. trail-running)"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-3 font-mono text-xs text-[var(--ink)]"
          />
          <input
            type="number"
            min={0}
            placeholder="Display order"
            value={displayOrder}
            onChange={(e) => setDisplayOrder(e.target.value)}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)]"
          />
          <textarea
            rows={2}
            placeholder="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-2.5 text-xs text-[var(--ink)]"
          />
          <Button type="submit" variant="primary" size="sm" busy={busy}>
            Create category
          </Button>
        </form>
      </div>
    </AdminShell>
  );
}

export function AdminLocationsPage() {
  const [items, setItems] = useState<AdminLocationItem[]>([]);
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  const [name, setName] = useState("");
  const [district, setDistrict] = useState("");
  const [locState, setLocState] = useState("West Bengal");
  const [country, setCountry] = useState("India");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    listAdminLocations()
      .then((res) => {
        if (!active) return;
        setItems(res);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load locations.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [tick]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await createAdminLocation({
        name: name.trim(),
        district: district.trim(),
        state: locState.trim(),
        country: country.trim(),
        isActive: true,
      });
      setName("");
      setDistrict("");
      setTick((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add location.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(loc: AdminLocationItem) {
    setError("");
    try {
      await updateAdminLocation(loc.id, { isActive: !loc.isActive });
      setTick((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update location.");
    }
  }

  return (
    <AdminShell title="Supported Locations">
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="grid gap-3">
          {error && (
            <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {error}
            </p>
          )}
          {state === "loading" ? (
            <div className="h-48 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
          ) : (
            <div role="region" aria-label="Locations table" tabIndex={0}
            className="max-w-full overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--canvas)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  <tr>
                    <th className="px-4 py-3">Town</th>
                    <th className="px-4 py-3">Region</th>
                    <th className="px-4 py-3">Usage</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {items.map((loc) => (
                    <tr key={loc.id}>
                      <td className="px-4 py-3 font-bold text-[var(--ink)]">{loc.name}</td>
                      <td className="px-4 py-3 text-[var(--ink-secondary)]">
                        {loc.district}, {loc.state}
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-secondary)]">
                        {loc._count.users} users · {loc._count.experiences} exp
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] font-bold">
                        {loc.isActive ? "ACTIVE" : "INACTIVE"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button type="button" variant="secondary" size="sm" onClick={() => void handleToggle(loc)}>
                          {loc.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <form
          onSubmit={handleCreate}
          className="grid gap-3 self-start rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs"
        >
          <h2 className="font-bold uppercase tracking-wider text-[var(--ink-muted)]">Add supported location</h2>
          <input
            required
            placeholder="Town or city name (e.g. Mirik)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)]"
          />
          <input
            required
            placeholder="District"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)]"
          />
          <input
            required
            placeholder="State"
            value={locState}
            onChange={(e) => setLocState(e.target.value)}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)]"
          />
          <input
            required
            placeholder="Country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="min-h-11 max-w-full md:min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-3 text-xs text-[var(--ink)]"
          />
          <Button type="submit" variant="primary" size="sm" busy={busy}>
            Add location
          </Button>
        </form>
      </div>
    </AdminShell>
  );
}

export function AdminAuditLogsPage() {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [error, setError] = useState("");
  const [items, setItems] = useState<AdminAuditLogItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);

  useEffect(() => {
    let active = true;
    listAdminAuditLogs({ page, limit: 25, action: actionFilter || undefined })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPagination(res.pagination);
        setError("");
        setState("success");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load audit records.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [page, actionFilter]);

  return (
    <AdminShell title="Administrative Audit Logs">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
          <input
            type="search"
            value={actionFilter}
            onChange={(e) => {
              setState("loading");
              setPage(1);
              setActionFilter(e.target.value.trim().toUpperCase());
            }}
            placeholder="Filter exact action (e.g. REPORT_RESOLVED, ACCOUNT_SUSPENDED)..."
            className="h-9 min-w-[260px] flex-1 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-3 font-mono text-xs text-[var(--ink)]"
          />
          <span className="text-[var(--ink-muted)]">Append-only via application APIs</span>
        </div>

        {state === "loading" && <div className="h-56 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />}
        {state === "error" && (
          <div className="rounded-xl bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">{error}</div>
        )}
        {state === "success" && (
          <div role="region" aria-label="Audit logs table" tabIndex={0}
            className="max-w-full overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--canvas)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Request ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {items.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink-muted)]">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink)]">
                      @{log.actor.username ?? log.actor.id.slice(0, 8)} ({log.actor.role})
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] font-bold text-[var(--ink)]">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink-secondary)]">
                      {log.targetType}:{log.targetRef.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-[var(--ink-muted)]">
                      {log.requestId ?? "CLI"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => {
                setState("loading");
                setPage((p) => p - 1);
              }}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!pagination.hasMore}
              onClick={() => {
                setState("loading");
                setPage((p) => p + 1);
              }}
            >
              Next
            </Button>
          </div>
        )}
      </div>
    </AdminShell>
  );
}

function SettingsBody() {
  const { profile, role } = useAdminContext();
  return (
    <div className="grid gap-4 text-xs">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="font-bold uppercase tracking-wider text-[var(--ink-muted)]">Staff session</h2>
        <dl className="mt-3 grid gap-2">
          <div className="flex justify-between">
            <dt className="text-[var(--ink-muted)]">Signed-in account</dt>
            <dd className="font-mono text-[var(--ink)]">
              {profile.username ? `@${profile.username}` : profile.email}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[var(--ink-muted)]">Platform role</dt>
            <dd className="font-mono font-bold text-[var(--accent)]">{role}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[var(--ink-muted)]">Evidence retention policy</dt>
            <dd className="text-[var(--ink)]">90 days from report capture / resolution</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[var(--ink-muted)]">Staff authentication notice</dt>
            <dd className="text-[var(--ink-secondary)]">
              Enforce MFA via your auth provider before production launch
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

export function AdminSettingsPage() {
  return (
    <AdminShell title="Platform Operations & Policy">
      <SettingsBody />
    </AdminShell>
  );
}
